import crypto from 'node:crypto';
import { db } from './db.mjs';

export function normalizeE164(phone) {
  if (!phone) return '';
  const cleaned = String(phone).replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

export function isValidE164(phone) {
  return /^\+[1-9]\d{6,14}$/.test(phone);
}

export function getWhatsAppConfig() {
  const row = db.prepare("SELECT value FROM system_settings WHERE key = 'whatsapp_config'").get();
  const stored = row ? JSON.parse(row.value) : {};
  return {
    enabled: stored.enabled ?? true,
    provider: 'meta_cloud',
    graph_version: stored.graph_version || process.env.WHATSAPP_GRAPH_VERSION || 'v21.0',
    phone_number_id: stored.phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    access_token: stored.access_token || process.env.WHATSAPP_ACCESS_TOKEN || '',
    language_code: stored.language_code || process.env.WHATSAPP_LANGUAGE_CODE || 'en_US',
    template_assigned: stored.template_assigned || process.env.WHATSAPP_TEMPLATE_ASSIGNED || 'fsms_visit_assigned',
    template_rescheduled: stored.template_rescheduled || process.env.WHATSAPP_TEMPLATE_RESCHEDULED || 'fsms_visit_rescheduled',
    template_cancelled: stored.template_cancelled || process.env.WHATSAPP_TEMPLATE_CANCELLED || 'fsms_visit_cancelled',
    notify_on_assigned: stored.notify_on_assigned ?? true,
    notify_on_rescheduled: stored.notify_on_rescheduled ?? true,
    notify_on_cancelled: stored.notify_on_cancelled ?? true,
  };
}

function buildMessageDetails(eventType, visit, engineer, config) {
  const serviceLabel = visit.service_type === 'Both' ? 'SW and HW' : visit.service_type;
  const schedule = `${visit.visit_date} (${visit.scheduled_start_time} - ${visit.scheduled_end_time})`;
  const location = `${visit.client_name} - ${visit.site_name}`;

  if (eventType === 'rescheduled') {
    return {
      templateName: config.template_rescheduled,
      body: `Hi ${engineer.full_name}, visit ${visit.reference_number} at ${location} has been RESCHEDULED to ${schedule}. Purpose: ${visit.purpose} [${serviceLabel} | ${visit.priority}].`,
      parameters: [
        { type: 'text', text: engineer.full_name },
        { type: 'text', text: visit.reference_number },
        { type: 'text', text: location },
        { type: 'text', text: schedule },
        { type: 'text', text: serviceLabel },
      ],
    };
  }

  if (eventType === 'cancelled') {
    return {
      templateName: config.template_cancelled,
      body: `Hi ${engineer.full_name}, visit ${visit.reference_number} at ${location} scheduled for ${schedule} has been CANCELLED.`,
      parameters: [
        { type: 'text', text: engineer.full_name },
        { type: 'text', text: visit.reference_number },
        { type: 'text', text: location },
        { type: 'text', text: schedule },
      ],
    };
  }

  return {
    templateName: config.template_assigned,
    body: `Hi ${engineer.full_name}, you have been ASSIGNED to visit ${visit.reference_number} at ${location} (${visit.site_address}) on ${schedule}. Service: ${serviceLabel} | Priority: ${visit.priority} | Purpose: ${visit.purpose}.`,
    parameters: [
      { type: 'text', text: engineer.full_name },
      { type: 'text', text: visit.reference_number },
      { type: 'text', text: location },
      { type: 'text', text: schedule },
      { type: 'text', text: serviceLabel },
      { type: 'text', text: visit.priority },
    ],
  };
}

async function sendViaMetaCloud({ toPhone, templateName, languageCode, parameters, messageBody, config }) {
  const endpoint = `https://graph.facebook.com/${config.graph_version}/${config.phone_number_id}/messages`;
  const recipientDigits = toPhone.replace(/^\+/, '');

  const payload = templateName
    ? {
        messaging_product: 'whatsapp',
        to: recipientDigits,
        type: 'template',
        template: {
          name: templateName,
          language: { code: languageCode || 'en_US' },
          components: [
            {
              type: 'body',
              parameters,
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        to: recipientDigits,
        type: 'text',
        text: { body: messageBody },
      };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || `Meta Graph API returned ${response.status}`;
    throw new Error(errMsg);
  }
  return data?.messages?.[0]?.id || null;
}

function insertLog(entry) {
  const id = `wa-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO whatsapp_logs (
      id, visit_id, recipient_user_id, recipient_name, recipient_phone,
      event_type, template_name, message_body, provider, status, provider_message_id, error_message
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    entry.visit_id || null,
    entry.recipient_user_id || null,
    entry.recipient_name,
    entry.recipient_phone,
    entry.event_type,
    entry.template_name,
    entry.message_body,
    'meta_cloud',
    entry.status,
    entry.provider_message_id || null,
    entry.error_message || null
  );
  return db.prepare('SELECT * FROM whatsapp_logs WHERE id = ?').get(id);
}

export async function dispatchWhatsAppEvent({ eventType, visitId }) {
  const config = getWhatsAppConfig();
  if (!config.enabled) return null;

  if (eventType === 'assigned' && !config.notify_on_assigned) return null;
  if (eventType === 'rescheduled' && !config.notify_on_rescheduled) return null;
  if (eventType === 'cancelled' && !config.notify_on_cancelled) return null;

  const visit = db.prepare(`
    SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address
    FROM visits v
    JOIN clients c ON v.client_id = c.id
    JOIN sites s ON v.site_id = s.id
    WHERE v.id = ?
  `).get(visitId);
  if (!visit) return null;

  const engineer = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in FROM users WHERE id = ?').get(visit.assigned_engineer_id);
  if (!engineer) return null;

  const { templateName, body, parameters } = buildMessageDetails(eventType, visit, engineer, config);
  const normalizedPhone = normalizeE164(engineer.phone);

  if (!engineer.whatsapp_opt_in) {
    return insertLog({
      visit_id: visit.id,
      recipient_user_id: engineer.id,
      recipient_name: engineer.full_name,
      recipient_phone: normalizedPhone || 'Not set',
      event_type: eventType,
      template_name: templateName,
      message_body: body,
      status: 'skipped',
      error_message: 'Employee opted out of WhatsApp notifications in profile.',
    });
  }

  if (!isValidE164(normalizedPhone)) {
    return insertLog({
      visit_id: visit.id,
      recipient_user_id: engineer.id,
      recipient_name: engineer.full_name,
      recipient_phone: engineer.phone || 'Missing',
      event_type: eventType,
      template_name: templateName,
      message_body: body,
      status: 'failed',
      error_message: 'Missing or invalid E.164 WhatsApp phone number (expected e.g. +15550101).',
    });
  }

  if (!config.phone_number_id || !config.access_token) {
    return insertLog({
      visit_id: visit.id,
      recipient_user_id: engineer.id,
      recipient_name: engineer.full_name,
      recipient_phone: normalizedPhone,
      event_type: eventType,
      template_name: templateName,
      message_body: body,
      status: 'simulated',
      error_message: 'Meta Phone Number ID / Access Token not configured yet — logged locally for preview.',
    });
  }

  try {
    const providerMessageId = await sendViaMetaCloud({
      toPhone: normalizedPhone,
      templateName,
      languageCode: config.language_code,
      parameters,
      messageBody: body,
      config,
    });
    return insertLog({
      visit_id: visit.id,
      recipient_user_id: engineer.id,
      recipient_name: engineer.full_name,
      recipient_phone: normalizedPhone,
      event_type: eventType,
      template_name: templateName,
      message_body: body,
      status: 'sent',
      provider_message_id: providerMessageId,
    });
  } catch (err) {
    return insertLog({
      visit_id: visit.id,
      recipient_user_id: engineer.id,
      recipient_name: engineer.full_name,
      recipient_phone: normalizedPhone,
      event_type: eventType,
      template_name: templateName,
      message_body: body,
      status: 'failed',
      error_message: err.message || 'Meta Cloud API call failed',
    });
  }
}

export async function sendTestWhatsAppMessage({ toPhone, recipientName, actor }) {
  const config = getWhatsAppConfig();
  const normalizedPhone = normalizeE164(toPhone);
  if (!isValidE164(normalizedPhone)) {
    throw new Error('Phone number must be valid E.164 format (e.g. +15550201).');
  }
  const body = `SmartField FSMS Test Alert sent by ${actor.full_name}. Your WhatsApp Cloud API integration is active.`;

  if (!config.phone_number_id || !config.access_token) {
    return insertLog({
      recipient_user_id: actor.id,
      recipient_name: recipientName || actor.full_name,
      recipient_phone: normalizedPhone,
      event_type: 'test',
      template_name: config.template_assigned,
      message_body: body,
      status: 'simulated',
      error_message: 'Meta credentials not set — simulated local test message.',
    });
  }

  try {
    const providerMessageId = await sendViaMetaCloud({
      toPhone: normalizedPhone,
      templateName: config.template_assigned,
      languageCode: config.language_code,
      parameters: [
        { type: 'text', text: recipientName || actor.full_name },
        { type: 'text', text: 'TEST-0001' },
        { type: 'text', text: 'SmartField Verification' },
        { type: 'text', text: new Date().toISOString().slice(0, 10) },
        { type: 'text', text: 'SW and HW' },
        { type: 'text', text: 'Medium' },
      ],
      messageBody: body,
      config,
    });
    return insertLog({
      recipient_user_id: actor.id,
      recipient_name: recipientName || actor.full_name,
      recipient_phone: normalizedPhone,
      event_type: 'test',
      template_name: config.template_assigned,
      message_body: body,
      status: 'sent',
      provider_message_id: providerMessageId,
    });
  } catch (err) {
    return insertLog({
      recipient_user_id: actor.id,
      recipient_name: recipientName || actor.full_name,
      recipient_phone: normalizedPhone,
      event_type: 'test',
      template_name: config.template_assigned,
      message_body: body,
      status: 'failed',
      error_message: err.message,
    });
  }
}

export async function resendWhatsAppLog(logId) {
  const existing = db.prepare('SELECT * FROM whatsapp_logs WHERE id = ?').get(logId);
  if (!existing) throw new Error('Log entry not found');
  if (existing.visit_id && ['assigned', 'rescheduled', 'cancelled'].includes(existing.event_type)) {
    return dispatchWhatsAppEvent({ eventType: existing.event_type, visitId: existing.visit_id });
  }
  const config = getWhatsAppConfig();
  const normalizedPhone = normalizeE164(existing.recipient_phone);
  if (!config.phone_number_id || !config.access_token) {
    return insertLog({
      ...existing,
      recipient_phone: normalizedPhone,
      status: 'simulated',
      error_message: 'Meta credentials not set — simulated resend.',
    });
  }
  const providerMessageId = await sendViaMetaCloud({
    toPhone: normalizedPhone,
    templateName: '',
    languageCode: config.language_code,
    parameters: [],
    messageBody: existing.message_body,
    config,
  });
  return insertLog({
    ...existing,
    recipient_phone: normalizedPhone,
    status: 'sent',
    provider_message_id: providerMessageId,
    error_message: null,
  });
}

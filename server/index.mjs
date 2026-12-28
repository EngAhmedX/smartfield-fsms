import express from 'express';
import cors from 'cors';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, initSchema, seedDemoData, seedTicketDemoData, seedMasterOpsDemoData, hashPassword, verifyPassword, uploadsDir } from './db.mjs';
import { dispatchWhatsAppEvent, sendTestWhatsAppMessage, resendWhatsAppLog, normalizeE164, isValidE164 } from './whatsapp.mjs';
import { computeEngineerAvailability, addHoursToTime } from './scheduler.mjs';
import {
  getModuleDef,
  canUserImportModule,
  canUserExportModule,
  getPublicModuleMetadata,
  buildTemplateWorkbookBuffer,
  parseUploadedSpreadsheet,
  autoMapColumns,
  getCachedUpload,
  validateImportRows,
  startImportJob,
  formatJobRow,
  buildFailedRowsWorkbookBuffer,
  buildExportFile,
} from './bulkImport.mjs';

initSchema();
seedDemoData();
seedTicketDemoData();
seedMasterOpsDemoData();

const app = express();
const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET || 'fsms-dev-secret-change-in-production';

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// JWT helpers using Node crypto
function signToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 7 * 24 * 3600 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
  try {
    const [header, body, sig] = token.split('.');
    if (!header || !body || !sig) return null;
    const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
    if (sig !== expected) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (parsed.exp && parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  const payload = verifyToken(token);
  if (!payload) return res.status(401).json({ error: 'Invalid or expired token' });
  const user = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, avatar_url, preferred_language, role, specialization, is_active FROM users WHERE id = ?').get(payload.sub);
  if (!user || !user.is_active) return res.status(401).json({ error: 'User inactive or not found' });
  req.user = { ...user, whatsapp_opt_in: Boolean(user.whatsapp_opt_in), preferred_language: user.preferred_language === 'ar' ? 'ar' : 'en' };
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    next();
  };
}

function logAudit(actor, action, entityType, entityId, details = {}) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `aud-${crypto.randomUUID().slice(0, 8)}`,
    actor?.id || null,
    actor?.full_name || 'System',
    actor?.role || 'system',
    action,
    entityType,
    entityId,
    JSON.stringify(details)
  );
}

function notifyUsers(userIds, visitId, type, title, message) {
  const stmt = db.prepare(`
    INSERT INTO notifications (id, user_id, visit_id, type, title, message, is_read)
    VALUES (?, ?, ?, ?, ?, ?, 0)
  `);
  const unique = [...new Set(userIds.filter(Boolean))];
  for (const uid of unique) {
    stmt.run(`ntf-${crypto.randomUUID().slice(0, 8)}`, uid, visitId || null, type, title, message);
  }
}

function getManagersAndAdmins() {
  return db.prepare("SELECT id FROM users WHERE role IN ('admin', 'manager') AND is_active = 1").all().map((u) => u.id);
}

function getCallCenterUsers() {
  return db.prepare("SELECT id FROM users WHERE role = 'call_center' AND is_active = 1").all().map((u) => u.id);
}

function nextReferenceNumber(tableName, prefix, startAt = 1001) {
  const year = new Date().getFullYear();
  const likePattern = `${prefix}-${year}-%`;
  const rows = db.prepare(`SELECT reference_number FROM ${tableName} WHERE reference_number LIKE ?`).all(likePattern);
  let maxSeq = startAt - 1;
  for (const r of rows) {
    const parts = String(r.reference_number).split('-');
    const num = Number(parts[parts.length - 1]);
    if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
  }
  let seq = maxSeq + 1;
  while (db.prepare(`SELECT 1 FROM ${tableName} WHERE reference_number = ?`).get(`${prefix}-${year}-${String(seq).padStart(4, '0')}`)) {
    seq += 1;
  }
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

function syncLinkedTicketFromVisit(visitId, nextVisitStatus) {
  const ticket = db.prepare('SELECT * FROM tickets WHERE linked_visit_id = ?').get(visitId);
  if (!ticket) return;

  const statusMap = {
    Scheduled: 'Scheduled',
    Assigned: 'Assigned',
    'On the Way': 'On the Way',
    'In Progress': 'In Progress',
    Completed: 'Resolved',
    Pending: 'Pending',
    Cancelled: 'Cancelled',
  };
  const nextTicketStatus = statusMap[nextVisitStatus];
  if (!nextTicketStatus || nextTicketStatus === ticket.status) return;

  db.prepare("UPDATE tickets SET status = ?, updated_at = datetime('now') WHERE id = ?").run(nextTicketStatus, ticket.id);

  if (nextTicketStatus === 'Resolved' || nextTicketStatus === 'Pending') {
    const ccUsers = [...new Set([ticket.created_by, ...getCallCenterUsers()].filter(Boolean))];
    notifyUsers(
      ccUsers,
      visitId,
      nextTicketStatus === 'Resolved' ? 'ticket_resolved' : 'ticket_pending',
      `Ticket ${nextTicketStatus}: ${ticket.reference_number}`,
      `${ticket.reference_number} is now ${nextTicketStatus} following field visit update.`
    );
  }
}

// Multer setup for attachments
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeName}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
});
const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

app.use('/api/uploads', express.static(uploadsDir));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: 'local-sqlite', timestamp: new Date().toISOString() });
});

// ================= BRANDING & THEME (Public read for Login Page) =================
const DEFAULT_BRAND = {
  company_name: 'Smart Scientific Solutions 3S',
  platform_name: 'SmartField',
  tagline: 'Smart Scientific Solutions (3S) • Field Service Operations',
  logo_url: '/3s-logo.jpg',
  primary_color: '#0F94A4',
  secondary_color: '#0E2430',
  accent_color: '#EC5A29',
};

app.get('/api/brand', (_req, res) => {
  const row = db.prepare("SELECT value FROM system_settings WHERE key = 'brand_config'").get();
  res.json(row ? { ...DEFAULT_BRAND, ...JSON.parse(row.value) } : DEFAULT_BRAND);
});

app.put('/api/brand', requireAuth, requireRole('admin'), (req, res) => {
  const existingRow = db.prepare("SELECT value FROM system_settings WHERE key = 'brand_config'").get();
  const current = existingRow ? { ...DEFAULT_BRAND, ...JSON.parse(existingRow.value) } : DEFAULT_BRAND;
  const next = {
    ...current,
    company_name: req.body?.company_name?.trim() || current.company_name,
    platform_name: req.body?.platform_name?.trim() || current.platform_name,
    tagline: req.body?.tagline?.trim() ?? current.tagline,
    logo_url: req.body?.logo_url !== undefined ? req.body.logo_url : current.logo_url,
    primary_color: req.body?.primary_color || current.primary_color,
    secondary_color: req.body?.secondary_color || current.secondary_color,
    accent_color: req.body?.accent_color || current.accent_color,
  };
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_by, updated_at)
    VALUES ('brand_config', ?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=datetime('now')
  `).run(JSON.stringify(next), req.user.id);
  logAudit(req.user, 'BRAND_UPDATED', 'settings', 'brand_config', next);
  res.json(next);
});

app.post('/api/brand/logo', requireAuth, requireRole('admin'), upload.single('logo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Logo file is required' });
  const logoUrl = `/api/uploads/${req.file.filename}`;
  const existingRow = db.prepare("SELECT value FROM system_settings WHERE key = 'brand_config'").get();
  const current = existingRow ? { ...DEFAULT_BRAND, ...JSON.parse(existingRow.value) } : DEFAULT_BRAND;
  const next = { ...current, logo_url: logoUrl };
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_by, updated_at)
    VALUES ('brand_config', ?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=datetime('now')
  `).run(JSON.stringify(next), req.user.id);
  logAudit(req.user, 'BRAND_LOGO_UPLOADED', 'settings', 'brand_config', { logo_url: logoUrl });
  res.json(next);
});

// ================= AUTH =================
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  if (!user.is_active) return res.status(403).json({ error: 'Account is disabled' });
  const token = signToken({ sub: user.id, role: user.role });
  logAudit(user, 'USER_LOGIN', 'user', user.id, { email: user.email });
  const { password_hash: _, ...safeUser } = user;
  res.json({
    token,
    user: {
      ...safeUser,
      whatsapp_opt_in: Boolean(safeUser.whatsapp_opt_in),
      preferred_language: safeUser.preferred_language === 'ar' ? 'ar' : 'en',
    },
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// ================= EMPLOYEE SELF-SERVICE PROFILE =================
app.get('/api/profile', requireAuth, (req, res) => {
  const row = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, avatar_url, preferred_language, role, specialization, is_active, created_at FROM users WHERE id = ?').get(req.user.id);
  res.json({ ...row, whatsapp_opt_in: Boolean(row.whatsapp_opt_in), preferred_language: row.preferred_language === 'ar' ? 'ar' : 'en' });
});

app.patch('/api/profile/language', requireAuth, (req, res) => {
  const lang = req.body?.language === 'ar' ? 'ar' : req.body?.language === 'en' ? 'en' : null;
  if (!lang) return res.status(400).json({ error: 'Language must be "en" or "ar".' });
  db.prepare("UPDATE users SET preferred_language = ?, updated_at = datetime('now') WHERE id = ?").run(lang, req.user.id);
  logAudit(req.user, 'PROFILE_LANGUAGE_UPDATED', 'user', req.user.id, { preferred_language: lang });
  res.json({ ok: true, preferred_language: lang });
});

app.post('/api/profile/avatar', requireAuth, upload.single('avatar'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Profile photo file is required.' });
  if (!req.file.mimetype.startsWith('image/')) {
    if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Only image files (PNG, JPG, WebP, GIF) are allowed.' });
  }
  const existing = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(req.user.id);
  if (existing?.avatar_url && existing.avatar_url.startsWith('/api/uploads/')) {
    const oldFile = path.join(uploadsDir, path.basename(existing.avatar_url));
    if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
  }
  const avatarUrl = `/api/uploads/${req.file.filename}`;
  db.prepare("UPDATE users SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?").run(avatarUrl, req.user.id);
  logAudit(req.user, 'PROFILE_AVATAR_UPDATED', 'user', req.user.id, { avatar_url: avatarUrl });
  const updated = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, avatar_url, preferred_language, role, specialization, is_active, created_at FROM users WHERE id = ?').get(req.user.id);
  res.json({ ...updated, whatsapp_opt_in: Boolean(updated.whatsapp_opt_in), preferred_language: updated.preferred_language === 'ar' ? 'ar' : 'en' });
});

app.delete('/api/profile/avatar', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(req.user.id);
  if (existing?.avatar_url && existing.avatar_url.startsWith('/api/uploads/')) {
    const oldFile = path.join(uploadsDir, path.basename(existing.avatar_url));
    if (fs.existsSync(oldFile)) fs.unlinkSync(oldFile);
  }
  db.prepare("UPDATE users SET avatar_url = '', updated_at = datetime('now') WHERE id = ?").run(req.user.id);
  logAudit(req.user, 'PROFILE_AVATAR_REMOVED', 'user', req.user.id, {});
  const updated = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, avatar_url, preferred_language, role, specialization, is_active, created_at FROM users WHERE id = ?').get(req.user.id);
  res.json({ ...updated, whatsapp_opt_in: Boolean(updated.whatsapp_opt_in), preferred_language: updated.preferred_language === 'ar' ? 'ar' : 'en' });
});

app.patch('/api/profile', requireAuth, (req, res) => {
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!existing) return res.status(404).json({ error: 'Profile not found' });

  const { full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, specialization, preferred_language, password } = req.body || {};
  const nextEmail = (email ?? existing.email).trim();
  if (!nextEmail) return res.status(400).json({ error: 'Email is required' });

  const emailOwner = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id <> ?').get(nextEmail, req.user.id);
  if (emailOwner) return res.status(409).json({ error: 'Email is already in use by another employee' });

  let nextPhone = existing.phone || '';
  if (phone !== undefined) {
    const trimmed = String(phone).trim();
    if (trimmed) {
      const normalized = normalizeE164(trimmed);
      if (!isValidE164(normalized)) {
        return res.status(400).json({ error: 'Phone number must be valid international E.164 format (e.g. +15550201 or +201012345678).' });
      }
      nextPhone = normalized;
    } else {
      nextPhone = '';
    }
  }

  const nextOptIn = typeof whatsapp_opt_in === 'boolean' ? (whatsapp_opt_in ? 1 : 0) : existing.whatsapp_opt_in;
  const newHash = password && String(password).trim() ? hashPassword(String(password).trim()) : existing.password_hash;

  const nextLang = preferred_language === 'ar' ? 'ar' : preferred_language === 'en' ? 'en' : (existing.preferred_language || 'en');

  db.prepare(`
    UPDATE users SET
      full_name = ?, email = ?, phone = ?, whatsapp_opt_in = ?, job_title = ?, department = ?,
      engineer_level = ?, specialization = ?, preferred_language = ?, password_hash = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    (full_name ?? existing.full_name).trim(),
    nextEmail,
    nextPhone,
    nextOptIn,
    job_title !== undefined ? String(job_title).trim() : (existing.job_title || ''),
    department !== undefined ? String(department).trim() : (existing.department || 'Field Operations'),
    engineer_level !== undefined ? String(engineer_level).trim() : (existing.engineer_level || 'Field Service Engineer'),
    specialization ?? existing.specialization,
    nextLang,
    newHash,
    req.user.id
  );

  logAudit(req.user, 'PROFILE_UPDATED', 'user', req.user.id, { email: nextEmail, phone: nextPhone, whatsapp_opt_in: Boolean(nextOptIn), preferred_language: nextLang });
  const updated = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, avatar_url, preferred_language, role, specialization, is_active, created_at FROM users WHERE id = ?').get(req.user.id);
  res.json({ ...updated, whatsapp_opt_in: Boolean(updated.whatsapp_opt_in), preferred_language: updated.preferred_language === 'ar' ? 'ar' : 'en' });
});

// ================= USERS =================
app.get('/api/users', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, avatar_url, preferred_language, role, specialization, is_active, is_demo, created_at FROM users ORDER BY full_name').all();
  res.json(rows.map((u) => ({ ...u, whatsapp_opt_in: Boolean(u.whatsapp_opt_in), preferred_language: u.preferred_language === 'ar' ? 'ar' : 'en' })));
});

app.post('/api/users', requireAuth, requireRole('admin'), (req, res) => {
  const { full_name, email, password, phone, whatsapp_opt_in, job_title, department, engineer_level, role, specialization } = req.body || {};
  if (!full_name || !email || !password || !role) {
    return res.status(400).json({ error: 'full_name, email, password, and role are required' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email.trim());
  if (existing) return res.status(409).json({ error: 'Email already exists' });

  let normalizedPhone = '';
  if (phone && String(phone).trim()) {
    normalizedPhone = normalizeE164(String(phone).trim());
    if (!isValidE164(normalizedPhone)) {
      return res.status(400).json({ error: 'Phone number must be valid E.164 format (e.g. +15550201).' });
    }
  }

  const id = `u-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO users (id, full_name, email, password_hash, phone, whatsapp_opt_in, job_title, department, engineer_level, role, specialization, is_active, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)
  `).run(
    id, full_name.trim(), email.trim(), hashPassword(password),
    normalizedPhone, whatsapp_opt_in === false ? 0 : 1,
    job_title || '', department || 'Field Operations', engineer_level || 'Field Service Engineer',
    role, specialization || 'SW and HW'
  );
  logAudit(req.user, 'USER_CREATED', 'user', id, { full_name, role, phone: normalizedPhone });
  const created = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, avatar_url, role, specialization, is_active, is_demo, created_at FROM users WHERE id = ?').get(id);
  res.status(201).json({ ...created, whatsapp_opt_in: Boolean(created.whatsapp_opt_in) });
});

app.patch('/api/users/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'User not found' });
  const { full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, role, specialization, is_active, password } = req.body || {};

  const nextEmail = (email ?? existing.email).trim();
  const emailOwner = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id <> ?').get(nextEmail, id);
  if (emailOwner) return res.status(409).json({ error: 'Email already in use by another user' });

  let nextPhone = existing.phone || '';
  if (phone !== undefined) {
    const trimmed = String(phone).trim();
    if (trimmed) {
      const normalized = normalizeE164(trimmed);
      if (!isValidE164(normalized)) {
        return res.status(400).json({ error: 'Phone number must be valid E.164 format (e.g. +15550201).' });
      }
      nextPhone = normalized;
    } else {
      nextPhone = '';
    }
  }

  const newHash = password ? hashPassword(password) : existing.password_hash;
  db.prepare(`
    UPDATE users SET
      full_name = ?, email = ?, phone = ?, whatsapp_opt_in = ?, job_title = ?, department = ?, engineer_level = ?,
      role = ?, specialization = ?, is_active = ?, password_hash = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    full_name ?? existing.full_name,
    nextEmail,
    nextPhone,
    typeof whatsapp_opt_in === 'boolean' ? (whatsapp_opt_in ? 1 : 0) : existing.whatsapp_opt_in,
    job_title !== undefined ? job_title : (existing.job_title || ''),
    department !== undefined ? department : (existing.department || 'Field Operations'),
    engineer_level !== undefined ? engineer_level : (existing.engineer_level || 'Field Service Engineer'),
    role ?? existing.role,
    specialization ?? existing.specialization,
    typeof is_active === 'boolean' ? (is_active ? 1 : 0) : existing.is_active,
    newHash,
    id
  );
  logAudit(req.user, 'USER_UPDATED', 'user', id, { full_name, email: nextEmail, phone: nextPhone, role, is_active });
  const updated = db.prepare('SELECT id, full_name, email, phone, whatsapp_opt_in, job_title, department, engineer_level, avatar_url, role, specialization, is_active, is_demo, created_at FROM users WHERE id = ?').get(id);
  res.json({ ...updated, whatsapp_opt_in: Boolean(updated.whatsapp_opt_in) });
});

app.delete('/api/users/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  if (id === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own currently logged-in administrator account.' });
  }
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'User not found' });

  const { reassign_to_engineer_id, force_delete_visits = false } = req.body || {};
  const assignedVisitsCount = db.prepare('SELECT COUNT(*) as c FROM visits WHERE assigned_engineer_id = ?').get(id).c;

  if (assignedVisitsCount > 0 && !reassign_to_engineer_id && !force_delete_visits) {
    return res.status(409).json({
      error: `${existing.full_name} has ${assignedVisitsCount} assigned visit(s). Choose another engineer to reassign them to, or confirm deleting their assigned visits.`,
      requires_resolution: true,
      assigned_visits_count: assignedVisitsCount,
    });
  }

  if (reassign_to_engineer_id) {
    if (reassign_to_engineer_id === id) {
      return res.status(400).json({ error: 'Cannot reassign visits to the user being deleted.' });
    }
    const targetEng = db.prepare('SELECT id FROM users WHERE id = ?').get(reassign_to_engineer_id);
    if (!targetEng) return res.status(404).json({ error: 'Replacement engineer not found.' });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (assignedVisitsCount > 0) {
      if (reassign_to_engineer_id) {
        db.prepare('UPDATE visits SET assigned_engineer_id = ?, updated_at = datetime(\'now\') WHERE assigned_engineer_id = ?')
          .run(reassign_to_engineer_id, id);
      } else if (force_delete_visits) {
        const visitsToDelete = db.prepare('SELECT id FROM visits WHERE assigned_engineer_id = ?').all(id);
        for (const v of visitsToDelete) {
          const atts = db.prepare('SELECT storage_path FROM visit_attachments WHERE visit_id = ?').all(v.id);
          for (const a of atts) {
            const p = path.join(uploadsDir, path.basename(a.storage_path));
            if (fs.existsSync(p)) fs.unlinkSync(p);
          }
          const recs = db.prepare('SELECT receipt_storage_path FROM visit_expenses WHERE visit_id = ? AND receipt_storage_path IS NOT NULL').all(v.id);
          for (const r of recs) {
            const p = path.join(uploadsDir, path.basename(r.receipt_storage_path));
            if (fs.existsSync(p)) fs.unlinkSync(p);
          }
          db.prepare('UPDATE tickets SET linked_visit_id = NULL WHERE linked_visit_id = ?').run(v.id);
        }
        db.prepare('DELETE FROM visits WHERE assigned_engineer_id = ?').run(id);
      }
    }

    db.prepare('UPDATE visits SET created_by = NULL WHERE created_by = ?').run(id);
    db.prepare('UPDATE visits SET approved_by = NULL WHERE approved_by = ?').run(id);
    db.prepare('UPDATE visit_reports SET submitted_by = NULL WHERE submitted_by = ?').run(id);
    db.prepare('UPDATE visit_attachments SET uploaded_by = NULL WHERE uploaded_by = ?').run(id);
    db.prepare('UPDATE visit_cash_custody SET submitted_by = NULL WHERE submitted_by = ?').run(id);
    db.prepare('UPDATE visit_cash_custody SET reviewed_by = NULL WHERE reviewed_by = ?').run(id);
    db.prepare('UPDATE visit_cash_custody SET reopened_by = NULL WHERE reopened_by = ?').run(id);
    db.prepare('UPDATE visit_cash_custody SET settled_by = NULL WHERE settled_by = ?').run(id);
    db.prepare('UPDATE visit_expenses SET created_by = NULL WHERE created_by = ?').run(id);
    db.prepare('UPDATE visit_expense_history SET actor_id = NULL WHERE actor_id = ?').run(id);
    db.prepare('UPDATE tickets SET created_by = NULL WHERE created_by = ?').run(id);
    db.prepare('UPDATE tickets SET assigned_by = NULL WHERE assigned_by = ?').run(id);
    db.prepare('UPDATE ticket_attachments SET uploaded_by = NULL WHERE uploaded_by = ?').run(id);
    db.prepare('UPDATE ticket_assignment_history SET assigned_by = NULL WHERE assigned_by = ?').run(id);
    db.prepare('UPDATE audit_logs SET actor_id = NULL WHERE actor_id = ?').run(id);
    db.prepare('UPDATE config_categories SET created_by = NULL WHERE created_by = ?').run(id);
    db.prepare('UPDATE config_options SET created_by = NULL WHERE created_by = ?').run(id);
    db.prepare('UPDATE projects SET project_manager_id = NULL WHERE project_manager_id = ?').run(id);
    db.prepare('UPDATE import_jobs SET created_by = NULL WHERE created_by = ?').run(id);

    if (existing.avatar_url && existing.avatar_url.startsWith('/api/uploads/')) {
      const avPath = path.join(uploadsDir, path.basename(existing.avatar_url));
      if (fs.existsSync(avPath)) fs.unlinkSync(avPath);
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    db.exec('COMMIT;');

    logAudit(req.user, 'USER_DELETED', 'user', id, {
      full_name: existing.full_name,
      email: existing.email,
      role: existing.role,
      reassigned_to: reassign_to_engineer_id || null,
      deleted_assigned_visits: force_delete_visits ? assignedVisitsCount : 0,
    });
    res.json({ ok: true, id });
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    res.status(500).json({ error: err.message || 'Failed to delete user' });
  }
});

// ================= CLIENTS & SITES =================
app.get('/api/clients', requireAuth, (_req, res) => {
  const clients = db.prepare('SELECT * FROM clients ORDER BY name').all();
  const sites = db.prepare('SELECT * FROM sites ORDER BY name').all().map((s) => ({
    ...s,
    installed_software: JSON.parse(s.installed_software || '[]'),
    installed_hardware: JSON.parse(s.installed_hardware || '[]'),
  }));
  const visitCounts = db.prepare('SELECT client_id, COUNT(*) as count FROM visits GROUP BY client_id').all();
  const countMap = Object.fromEntries(visitCounts.map((v) => [v.client_id, v.count]));
  res.json(clients.map((c) => ({
    ...c,
    sites: sites.filter((s) => s.client_id === c.id),
    visit_count: countMap[c.id] || 0,
  })));
});

app.post('/api/clients', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { name, industry, contact_person, phone, email, address, account_status } = req.body || {};
  if (!name || !industry || !contact_person || !phone || !email || !address) {
    return res.status(400).json({ error: 'All client fields are required' });
  }
  const id = `c-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO clients (id, name, industry, contact_person, phone, email, address, account_status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(id, name, industry, contact_person, phone, email, address, account_status || 'Active');
  logAudit(req.user, 'CLIENT_CREATED', 'client', id, { name });
  res.status(201).json(db.prepare('SELECT * FROM clients WHERE id = ?').get(id));
});

app.patch('/api/clients/:id', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Client not found' });
  const { name, industry, contact_person, phone, email, address, account_status } = req.body || {};
  db.prepare(`
    UPDATE clients SET name=?, industry=?, contact_person=?, phone=?, email=?, address=?, account_status=?, updated_at=datetime('now')
    WHERE id=?
  `).run(
    name ?? existing.name,
    industry ?? existing.industry,
    contact_person ?? existing.contact_person,
    phone ?? existing.phone,
    email ?? existing.email,
    address ?? existing.address,
    account_status ?? existing.account_status,
    id
  );
  logAudit(req.user, 'CLIENT_UPDATED', 'client', id, { name });
  res.json(db.prepare('SELECT * FROM clients WHERE id = ?').get(id));
});

app.post('/api/sites', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { client_id, name, address, gps_lat, gps_lng, contact_person, contact_phone, supported_services, site_type, site_category, installed_software, installed_hardware, notes } = req.body || {};
  if (!client_id || !name || !address || !contact_person || !contact_phone || !supported_services) {
    return res.status(400).json({ error: 'Missing required site fields' });
  }
  const id = `s-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO sites (id, client_id, name, address, gps_lat, gps_lng, contact_person, contact_phone, supported_services, site_type, site_category, installed_software, installed_hardware, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    id, client_id, name, address,
    gps_lat ?? null, gps_lng ?? null,
    contact_person, contact_phone, supported_services,
    site_type || 'Branch Office', site_category || 'Tier 1 — Mission Critical',
    JSON.stringify(installed_software || []),
    JSON.stringify(installed_hardware || []),
    notes || ''
  );
  logAudit(req.user, 'SITE_CREATED', 'site', id, { name, client_id });
  const created = db.prepare('SELECT * FROM sites WHERE id = ?').get(id);
  res.status(201).json({
    ...created,
    installed_software: JSON.parse(created.installed_software),
    installed_hardware: JSON.parse(created.installed_hardware),
  });
});

app.patch('/api/sites/:id', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM sites WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Site not found' });
  const { name, address, gps_lat, gps_lng, contact_person, contact_phone, supported_services, installed_software, installed_hardware, notes } = req.body || {};
  db.prepare(`
    UPDATE sites SET name=?, address=?, gps_lat=?, gps_lng=?, contact_person=?, contact_phone=?, supported_services=?, installed_software=?, installed_hardware=?, notes=?, updated_at=datetime('now')
    WHERE id=?
  `).run(
    name ?? existing.name,
    address ?? existing.address,
    gps_lat !== undefined ? gps_lat : existing.gps_lat,
    gps_lng !== undefined ? gps_lng : existing.gps_lng,
    contact_person ?? existing.contact_person,
    contact_phone ?? existing.contact_phone,
    supported_services ?? existing.supported_services,
    installed_software ? JSON.stringify(installed_software) : existing.installed_software,
    installed_hardware ? JSON.stringify(installed_hardware) : existing.installed_hardware,
    notes ?? existing.notes,
    id
  );
  logAudit(req.user, 'SITE_UPDATED', 'site', id, { name });
  const updated = db.prepare('SELECT * FROM sites WHERE id = ?').get(id);
  res.json({
    ...updated,
    installed_software: JSON.parse(updated.installed_software),
    installed_hardware: JSON.parse(updated.installed_hardware),
  });
});

app.delete('/api/sites/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM sites WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Site not found' });

  const visitCount = db.prepare('SELECT COUNT(*) as c FROM visits WHERE site_id = ?').get(id).c;
  const ticketCount = db.prepare('SELECT COUNT(*) as c FROM tickets WHERE site_id = ?').get(id).c;
  const force = req.query.force === 'true';

  if ((visitCount > 0 || ticketCount > 0) && !force) {
    return res.status(409).json({
      error: `Site "${existing.name}" has ${visitCount} visit(s) and ${ticketCount} ticket(s). Force-delete to remove them too.`,
      requires_force: true,
      visit_count: visitCount,
      ticket_count: ticketCount,
    });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE visits SET ticket_id = NULL WHERE site_id = ?').run(id);
    db.prepare('DELETE FROM tickets WHERE site_id = ?').run(id);
    db.prepare('DELETE FROM visits WHERE site_id = ?').run(id);
    db.prepare('UPDATE projects SET site_id = NULL WHERE site_id = ?').run(id);
    db.prepare('DELETE FROM sites WHERE id = ?').run(id);
    db.exec('COMMIT;');
    logAudit(req.user, 'SITE_DELETED', 'site', id, { name: existing.name, force });
    res.json({ ok: true, id });
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    res.status(500).json({ error: err.message || 'Failed to delete site' });
  }
});

app.delete('/api/clients/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM clients WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Client not found' });

  const visitCount = db.prepare('SELECT COUNT(*) as c FROM visits WHERE client_id = ?').get(id).c;
  const ticketCount = db.prepare('SELECT COUNT(*) as c FROM tickets WHERE client_id = ?').get(id).c;
  const projectCount = db.prepare('SELECT COUNT(*) as c FROM projects WHERE client_id = ?').get(id).c;
  const siteCount = db.prepare('SELECT COUNT(*) as c FROM sites WHERE client_id = ?').get(id).c;
  const force = req.query.force === 'true';

  if ((visitCount > 0 || ticketCount > 0 || projectCount > 0 || siteCount > 0) && !force) {
    return res.status(409).json({
      error: `Client "${existing.name}" has ${siteCount} site(s), ${projectCount} project(s), ${visitCount} visit(s), and ${ticketCount} ticket(s). Confirm force-delete to remove all linked records.`,
      requires_force: true,
      site_count: siteCount,
      project_count: projectCount,
      visit_count: visitCount,
      ticket_count: ticketCount,
    });
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('UPDATE visits SET ticket_id = NULL WHERE client_id = ?').run(id);
    db.prepare('DELETE FROM tickets WHERE client_id = ?').run(id);
    db.prepare('DELETE FROM visits WHERE client_id = ?').run(id);
    db.prepare('DELETE FROM projects WHERE client_id = ?').run(id);
    db.prepare('DELETE FROM sites WHERE client_id = ?').run(id);
    db.prepare('DELETE FROM clients WHERE id = ?').run(id);
    db.exec('COMMIT;');
    logAudit(req.user, 'CLIENT_DELETED', 'client', id, { name: existing.name, force });
    res.json({ ok: true, id });
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    res.status(500).json({ error: err.message || 'Failed to delete client' });
  }
});

// ================= VISITS =================
function roundCurrency(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function defaultCashCustody(visitId) {
  return {
    id: null,
    visit_id: visitId,
    cash_received: 0,
    total_expenses: 0,
    remaining_balance: 0,
    additional_spent: 0,
    settlement_status: 'Not Submitted',
    submitted_by: null,
    submitted_at: null,
    reviewed_by: null,
    reviewed_by_name: null,
    reviewed_at: null,
    manager_comment: '',
    doc_request_note: '',
    reopened_by: null,
    reopened_at: null,
    reopen_reason: '',
    settled_by: null,
    settled_at: null,
  };
}

function hydrateVisits(rows) {
  const reports = db.prepare('SELECT * FROM visit_reports').all();
  const reportMap = Object.fromEntries(reports.map((r) => [r.visit_id, r]));
  const attachments = db.prepare('SELECT * FROM visit_attachments ORDER BY created_at DESC').all();
  const attMap = {};
  for (const a of attachments) {
    if (!attMap[a.visit_id]) attMap[a.visit_id] = [];
    attMap[a.visit_id].push(a);
  }
  const custodies = db.prepare('SELECT * FROM visit_cash_custody').all();
  const custodyMap = Object.fromEntries(custodies.map((c) => [c.visit_id, c]));
  const expenses = db.prepare('SELECT * FROM visit_expenses ORDER BY expense_date ASC, created_at ASC').all();
  const expenseMap = {};
  for (const e of expenses) {
    if (!expenseMap[e.visit_id]) expenseMap[e.visit_id] = [];
    expenseMap[e.visit_id].push(e);
  }
  const expenseHist = db.prepare('SELECT * FROM visit_expense_history ORDER BY created_at DESC').all();
  const expenseHistMap = {};
  for (const h of expenseHist) {
    if (!expenseHistMap[h.visit_id]) expenseHistMap[h.visit_id] = [];
    expenseHistMap[h.visit_id].push({
      ...h,
      details: h.details ? JSON.parse(h.details) : {},
    });
  }
  const today = new Date().toISOString().slice(0, 10);
  return rows.map((v) => ({
    ...v,
    manager_approved: Boolean(v.manager_approved),
    is_demo: Boolean(v.is_demo),
    is_overdue: v.visit_date < today && !['Completed', 'Cancelled'].includes(v.status),
    report: reportMap[v.id] || null,
    attachments: attMap[v.id] || [],
    cash_custody: custodyMap[v.id] || defaultCashCustody(v.id),
    expenses: expenseMap[v.id] || [],
    expense_history: expenseHistMap[v.id] || [],
  }));
}

function getHydratedVisitById(visitId) {
  const row = db.prepare(`
    SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address,
           s.contact_person, s.contact_phone, u.full_name as engineer_name, u.specialization as engineer_specialization,
           p.reference_number as project_reference, p.name as project_name
    FROM visits v JOIN clients c ON v.client_id = c.id JOIN sites s ON v.site_id = s.id JOIN users u ON v.assigned_engineer_id = u.id
    LEFT JOIN projects p ON v.project_id = p.id
    WHERE v.id = ?
  `).get(visitId);
  return row ? hydrateVisits([row])[0] : null;
}

app.get('/api/visits', requireAuth, (req, res) => {
  let query = `
    SELECT v.*,
      c.name as client_name,
      s.name as site_name, s.address as site_address, s.contact_person, s.contact_phone,
      u.full_name as engineer_name, u.specialization as engineer_specialization,
      p.reference_number as project_reference, p.name as project_name
    FROM visits v
    JOIN clients c ON v.client_id = c.id
    JOIN sites s ON v.site_id = s.id
    JOIN users u ON v.assigned_engineer_id = u.id
    LEFT JOIN projects p ON v.project_id = p.id
  `;
  const params = [];
  if (req.user.role === 'engineer') {
    query += ' WHERE v.assigned_engineer_id = ?';
    params.push(req.user.id);
  }
  query += ' ORDER BY v.visit_date DESC, v.scheduled_start_time ASC';
  const rows = db.prepare(query).all(...params);
  res.json(hydrateVisits(rows));
});

app.post('/api/visits', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const {
    client_id, site_id, assigned_engineer_id, visit_date,
    scheduled_start_time, scheduled_end_time, service_type,
    visit_category, visit_type, visit_reason,
    purpose, description, priority, status
  } = req.body || {};

  if (!client_id || !site_id || !assigned_engineer_id || !visit_date || !scheduled_start_time || !scheduled_end_time || !service_type || !purpose) {
    return res.status(400).json({ error: 'Client, site, engineer, date, schedule times, service type, and purpose are required.' });
  }

  const ref = nextReferenceNumber('visits', 'VIS', 1001);
  const id = `v-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(`
    INSERT INTO visits (
      id, reference_number, client_id, site_id, assigned_engineer_id, created_by,
      visit_date, scheduled_start_time, scheduled_end_time, service_type,
      visit_category, visit_type, visit_reason,
      purpose, description, priority, status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    id, ref, client_id, site_id, assigned_engineer_id, req.user.id,
    visit_date, scheduled_start_time, scheduled_end_time, service_type,
    visit_category || 'Technical Issue', visit_type || 'On-Site Visit', visit_reason || 'Customer Support Request',
    purpose, description || '', priority || 'Medium', status || 'Assigned'
  );

  const site = db.prepare('SELECT name FROM sites WHERE id = ?').get(site_id);
  notifyUsers(
    [assigned_engineer_id],
    id,
    'assigned',
    'New Visit Assigned',
    `You have been assigned to ${ref} at ${site?.name || 'client site'} on ${visit_date} (${scheduled_start_time}).`
  );
  await dispatchWhatsAppEvent({ eventType: 'assigned', visitId: id });
  logAudit(req.user, 'VISIT_CREATED', 'visit', id, { reference_number: ref, service_type, assigned_engineer_id });

  const created = db.prepare(`
    SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address,
           s.contact_person, s.contact_phone, u.full_name as engineer_name, u.specialization as engineer_specialization
    FROM visits v
    JOIN clients c ON v.client_id = c.id
    JOIN sites s ON v.site_id = s.id
    JOIN users u ON v.assigned_engineer_id = u.id
    WHERE v.id = ?
  `).get(id);
  res.status(201).json(hydrateVisits([created])[0]);
});

app.patch('/api/visits/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Visit not found' });

  if (req.user.role === 'engineer' && existing.assigned_engineer_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only update your own assigned visits' });
  }

  const body = req.body || {};
  const nextStatus = body.status ?? existing.status;

  // Business Rule 5: Cannot complete without a visit report
  if (nextStatus === 'Completed' && existing.status !== 'Completed') {
    const report = db.prepare('SELECT id FROM visit_reports WHERE visit_id = ?').get(id);
    if (!report) {
      return res.status(400).json({ error: 'Cannot complete a visit without submitting a visit report first.' });
    }
  }

  // Business Rule 7: Pending visits must include reason & follow-up
  const nextPendingReason = body.pending_reason ?? existing.pending_reason;
  const nextFollowUp = body.follow_up_required ?? existing.follow_up_required;
  if (nextStatus === 'Pending' && (!nextPendingReason || !nextPendingReason.trim())) {
    return res.status(400).json({ error: 'Pending visits must include a pending reason.' });
  }

  db.prepare(`
    UPDATE visits SET
      client_id = ?, site_id = ?, assigned_engineer_id = ?,
      visit_date = ?, scheduled_start_time = ?, scheduled_end_time = ?,
      service_type = ?, visit_category = ?, visit_type = ?, visit_outcome = ?,
      visit_reason = ?, cancellation_reason = ?, feedback_category = ?,
      purpose = ?, description = ?, priority = ?, status = ?,
      pending_reason = ?, follow_up_required = ?, csat_rating = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    body.client_id ?? existing.client_id,
    body.site_id ?? existing.site_id,
    body.assigned_engineer_id ?? existing.assigned_engineer_id,
    body.visit_date ?? existing.visit_date,
    body.scheduled_start_time ?? existing.scheduled_start_time,
    body.scheduled_end_time ?? existing.scheduled_end_time,
    body.service_type ?? existing.service_type,
    body.visit_category ?? existing.visit_category ?? 'Technical Issue',
    body.visit_type ?? existing.visit_type ?? 'On-Site Visit',
    body.visit_outcome ?? existing.visit_outcome ?? '',
    body.visit_reason ?? existing.visit_reason ?? 'Customer Support Request',
    body.cancellation_reason ?? existing.cancellation_reason ?? '',
    body.feedback_category ?? existing.feedback_category ?? 'Overall Service Quality',
    body.purpose ?? existing.purpose,
    body.description ?? existing.description,
    body.priority ?? existing.priority,
    nextStatus,
    nextPendingReason,
    nextFollowUp,
    body.csat_rating !== undefined ? body.csat_rating : existing.csat_rating,
    id
  );

  // Notifications & Automated WhatsApp Triggers for lifecycle events
  const managers = getManagersAndAdmins();
  if (body.assigned_engineer_id && body.assigned_engineer_id !== existing.assigned_engineer_id) {
    notifyUsers([body.assigned_engineer_id], id, 'assigned', 'Visit Assigned', `${existing.reference_number} has been assigned to you.`);
    await dispatchWhatsAppEvent({ eventType: 'assigned', visitId: id });
  }
  const scheduleChanged =
    (body.visit_date && body.visit_date !== existing.visit_date) ||
    (body.scheduled_start_time && body.scheduled_start_time !== existing.scheduled_start_time) ||
    (body.scheduled_end_time && body.scheduled_end_time !== existing.scheduled_end_time);
  if (scheduleChanged) {
    notifyUsers([body.assigned_engineer_id ?? existing.assigned_engineer_id, ...managers], id, 'rescheduled', 'Visit Rescheduled', `${existing.reference_number} was rescheduled to ${body.visit_date ?? existing.visit_date}.`);
    await dispatchWhatsAppEvent({ eventType: 'rescheduled', visitId: id });
  }
  if (nextStatus === 'Cancelled' && existing.status !== 'Cancelled') {
    notifyUsers([body.assigned_engineer_id ?? existing.assigned_engineer_id, ...managers], id, 'cancelled', 'Visit Cancelled', `${existing.reference_number} has been cancelled.`);
    await dispatchWhatsAppEvent({ eventType: 'cancelled', visitId: id });
  }
  if (nextStatus === 'Completed' && existing.status !== 'Completed') {
    notifyUsers(managers, id, 'approval_required', 'Visit Completed - Approval Needed', `${existing.reference_number} was completed by ${req.user.full_name} and awaits review.`);
  }

  syncLinkedTicketFromVisit(id, nextStatus);
  logAudit(req.user, 'VISIT_UPDATED', 'visit', id, { status: nextStatus, reference_number: existing.reference_number });

  const updated = db.prepare(`
    SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address,
           s.contact_person, s.contact_phone, u.full_name as engineer_name, u.specialization as engineer_specialization
    FROM visits v
    JOIN clients c ON v.client_id = c.id
    JOIN sites s ON v.site_id = s.id
    JOIN users u ON v.assigned_engineer_id = u.id
    WHERE v.id = ?
  `).get(id);
  res.json(hydrateVisits([updated])[0]);
});

app.delete('/api/visits/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Visit not found' });

  db.exec('BEGIN IMMEDIATE;');
  try {
    const atts = db.prepare('SELECT storage_path FROM visit_attachments WHERE visit_id = ?').all(id);
    for (const a of atts) {
      const p = path.join(uploadsDir, path.basename(a.storage_path));
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    const recs = db.prepare('SELECT receipt_storage_path FROM visit_expenses WHERE visit_id = ? AND receipt_storage_path IS NOT NULL').all(id);
    for (const r of recs) {
      const p = path.join(uploadsDir, path.basename(r.receipt_storage_path));
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }

    const linkedTickets = db.prepare('SELECT id, status FROM tickets WHERE linked_visit_id = ?').all(id);
    for (const t of linkedTickets) {
      const resetStatus = ['Assigned', 'Scheduled', 'On the Way', 'In Progress'].includes(t.status)
        ? 'Waiting for Assignment'
        : t.status;
      db.prepare("UPDATE tickets SET linked_visit_id = NULL, status = ?, updated_at = datetime('now') WHERE id = ?").run(resetStatus, t.id);
    }

    db.prepare('DELETE FROM visits WHERE id = ?').run(id);
    db.exec('COMMIT;');

    logAudit(req.user, 'VISIT_DELETED', 'visit', id, {
      reference_number: existing.reference_number,
      purpose: existing.purpose,
    });
    res.json({ ok: true, id });
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    res.status(500).json({ error: err.message || 'Failed to delete visit' });
  }
});

app.post('/api/visits/:id/check-in', requireAuth, (req, res) => {
  const { id } = req.params;
  const { lat, lng } = req.body || {};
  const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Visit not found' });
  if (req.user.role === 'engineer' && existing.assigned_engineer_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized' });
  }
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE visits SET check_in_at = ?, check_in_lat = ?, check_in_lng = ?, status = 'In Progress', updated_at = datetime('now')
    WHERE id = ?
  `).run(now, lat ?? null, lng ?? null, id);

  notifyUsers(getManagersAndAdmins(), id, 'check_in', 'Engineer Checked In', `${req.user.full_name} checked in for ${existing.reference_number}.`);
  syncLinkedTicketFromVisit(id, 'In Progress');
  logAudit(req.user, 'VISIT_CHECK_IN', 'visit', id, { check_in_at: now, lat, lng });

  const updated = db.prepare(`
    SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address,
           s.contact_person, s.contact_phone, u.full_name as engineer_name, u.specialization as engineer_specialization
    FROM visits v JOIN clients c ON v.client_id = c.id JOIN sites s ON v.site_id = s.id JOIN users u ON v.assigned_engineer_id = u.id
    WHERE v.id = ?
  `).get(id);
  res.json(hydrateVisits([updated])[0]);
});

app.post('/api/visits/:id/check-out', requireAuth, (req, res) => {
  const { id } = req.params;
  const { lat, lng, complete } = req.body || {};
  const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Visit not found' });
  if (req.user.role === 'engineer' && existing.assigned_engineer_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized' });
  }
  if (complete) {
    const report = db.prepare('SELECT id FROM visit_reports WHERE visit_id = ?').get(id);
    if (!report) {
      return res.status(400).json({ error: 'Cannot complete visit without submitting a visit report.' });
    }
  }
  const now = new Date().toISOString();
  let durationMins = existing.actual_duration_minutes;
  if (existing.check_in_at) {
    durationMins = Math.max(1, Math.round((new Date(now).getTime() - new Date(existing.check_in_at).getTime()) / 60000));
  }
  const nextStatus = complete ? 'Completed' : existing.status;

  db.prepare(`
    UPDATE visits SET check_out_at = ?, check_out_lat = ?, check_out_lng = ?, actual_duration_minutes = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(now, lat ?? null, lng ?? null, durationMins, nextStatus, id);

  if (complete) {
    notifyUsers(getManagersAndAdmins(), id, 'completed', 'Visit Completed', `${existing.reference_number} completed in ${durationMins || 0} mins. Ready for approval.`);
  }
  syncLinkedTicketFromVisit(id, nextStatus);
  logAudit(req.user, 'VISIT_CHECK_OUT', 'visit', id, { check_out_at: now, durationMins, complete: Boolean(complete) });

  const updated = db.prepare(`
    SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address,
           s.contact_person, s.contact_phone, u.full_name as engineer_name, u.specialization as engineer_specialization
    FROM visits v JOIN clients c ON v.client_id = c.id JOIN sites s ON v.site_id = s.id JOIN users u ON v.assigned_engineer_id = u.id
    WHERE v.id = ?
  `).get(id);
  res.json(hydrateVisits([updated])[0]);
});

app.post('/api/visits/:id/report', requireAuth, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Visit not found' });
  if (req.user.role === 'engineer' && existing.assigned_engineer_id !== req.user.id) {
    return res.status(403).json({ error: 'Not authorized' });
  }

  const {
    work_performed, software_activities, hardware_activities,
    issues_identified, actions_taken, pending_requirements,
    recommendations, additional_notes, issues_resolved_count,
    follow_up_needed, is_critical_issue, csat_rating
  } = req.body || {};

  if (!work_performed || !actions_taken) {
    return res.status(400).json({ error: 'Work performed and actions taken are required.' });
  }
  if ((existing.service_type === 'SW and HW' || existing.service_type === 'Both') && (!software_activities?.trim() || !hardware_activities?.trim())) {
    return res.status(400).json({ error: 'Combined (SW and HW) visits require both Software and Hardware activity records.' });
  }

  const repExisting = db.prepare('SELECT id FROM visit_reports WHERE visit_id = ?').get(id);
  if (repExisting) {
    db.prepare(`
      UPDATE visit_reports SET
        work_performed=?, software_activities=?, hardware_activities=?,
        issues_identified=?, actions_taken=?, pending_requirements=?,
        recommendations=?, additional_notes=?, issues_resolved_count=?,
        follow_up_needed=?, updated_at=datetime('now')
      WHERE visit_id=?
    `).run(
      work_performed, software_activities || '', hardware_activities || '',
      issues_identified || '', actions_taken, pending_requirements || '',
      recommendations || '', additional_notes || '', Number(issues_resolved_count || 0),
      follow_up_needed ? 1 : 0, id
    );
  } else {
    db.prepare(`
      INSERT INTO visit_reports (
        id, visit_id, work_performed, software_activities, hardware_activities,
        issues_identified, actions_taken, pending_requirements, recommendations,
        additional_notes, issues_resolved_count, follow_up_needed, submitted_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `rep-${crypto.randomUUID().slice(0, 8)}`, id,
      work_performed, software_activities || '', hardware_activities || '',
      issues_identified || '', actions_taken, pending_requirements || '',
      recommendations || '', additional_notes || '', Number(issues_resolved_count || 0),
      follow_up_needed ? 1 : 0, req.user.id
    );
  }

  if (csat_rating) {
    db.prepare('UPDATE visits SET csat_rating = ? WHERE id = ?').run(Number(csat_rating), id);
  }

  if (is_critical_issue || existing.priority === 'Critical') {
    notifyUsers(getManagersAndAdmins(), id, 'critical_issue', 'Critical Issue Reported', `Critical issue logged on ${existing.reference_number}: ${issues_identified || work_performed}`);
  }

  logAudit(req.user, 'VISIT_REPORT_SUBMITTED', 'visit', id, { reference_number: existing.reference_number });

  const updated = db.prepare(`
    SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address,
           s.contact_person, s.contact_phone, u.full_name as engineer_name, u.specialization as engineer_specialization
    FROM visits v JOIN clients c ON v.client_id = c.id JOIN sites s ON v.site_id = s.id JOIN users u ON v.assigned_engineer_id = u.id
    WHERE v.id = ?
  `).get(id);
  res.json(hydrateVisits([updated])[0]);
});

app.post('/api/visits/:id/approve', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Visit not found' });
  const now = new Date().toISOString();
  db.prepare('UPDATE visits SET manager_approved = 1, approved_by = ?, approved_at = ?, updated_at = datetime(\'now\') WHERE id = ?').run(req.user.id, now, id);
  notifyUsers([existing.assigned_engineer_id], id, 'approved', 'Visit Report Approved', `${existing.reference_number} has been reviewed and approved by ${req.user.full_name}.`);
  logAudit(req.user, 'VISIT_APPROVED', 'visit', id, { reference_number: existing.reference_number });

  const updated = db.prepare(`
    SELECT v.*, c.name as client_name, s.name as site_name, s.address as site_address,
           s.contact_person, s.contact_phone, u.full_name as engineer_name, u.specialization as engineer_specialization
    FROM visits v JOIN clients c ON v.client_id = c.id JOIN sites s ON v.site_id = s.id JOIN users u ON v.assigned_engineer_id = u.id
    WHERE v.id = ?
  `).get(id);
  res.json(hydrateVisits([updated])[0]);
});

// ================= ATTACHMENTS =================
app.post('/api/visits/:id/attachments', requireAuth, upload.array('files', 10), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Visit not found' });
  const files = req.files || [];
  const stmt = db.prepare(`
    INSERT INTO visit_attachments (id, visit_id, file_name, file_type, file_size, storage_path, uploaded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const inserted = [];
  for (const f of files) {
    const attId = `att-${crypto.randomUUID().slice(0, 8)}`;
    const storagePath = `/api/uploads/${f.filename}`;
    stmt.run(attId, id, f.originalname, f.mimetype, f.size, storagePath, req.user.id);
    inserted.push({ id: attId, visit_id: id, file_name: f.originalname, file_type: f.mimetype, file_size: f.size, storage_path: storagePath });
  }
  logAudit(req.user, 'ATTACHMENT_UPLOADED', 'visit', id, { count: files.length });
  res.status(201).json(inserted);
});

app.delete('/api/attachments/:attId', requireAuth, (req, res) => {
  const { attId } = req.params;
  const att = db.prepare('SELECT * FROM visit_attachments WHERE id = ?').get(attId);
  if (!att) return res.status(404).json({ error: 'Attachment not found' });
  const filePath = path.join(uploadsDir, path.basename(att.storage_path));
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  db.prepare('DELETE FROM visit_attachments WHERE id = ?').run(attId);
  res.json({ ok: true });
});

// ================= CASH CUSTODY & VISIT EXPENSES =================
function ensureAndRecalculateCustody(visitId) {
  let custody = db.prepare('SELECT * FROM visit_cash_custody WHERE visit_id = ?').get(visitId);
  if (!custody) {
    const id = `cust-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO visit_cash_custody (id, visit_id, cash_received, total_expenses, remaining_balance, additional_spent, settlement_status, is_demo)
      VALUES (?, ?, 0, 0, 0, 0, 'Not Submitted', 0)
    `).run(id, visitId);
    custody = db.prepare('SELECT * FROM visit_cash_custody WHERE visit_id = ?').get(visitId);
  }
  const sumRow = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM visit_expenses WHERE visit_id = ?').get(visitId);
  const cashReceived = roundCurrency(custody.cash_received);
  const totalExpenses = roundCurrency(sumRow.total);
  const remainingBalance = roundCurrency(Math.max(0, cashReceived - totalExpenses));
  const additionalSpent = roundCurrency(Math.max(0, totalExpenses - cashReceived));
  db.prepare(`
    UPDATE visit_cash_custody
    SET cash_received = ?, total_expenses = ?, remaining_balance = ?, additional_spent = ?, updated_at = datetime('now')
    WHERE visit_id = ?
  `).run(cashReceived, totalExpenses, remainingBalance, additionalSpent, visitId);
  return db.prepare('SELECT * FROM visit_cash_custody WHERE visit_id = ?').get(visitId);
}

function logExpenseHistory(visitId, actor, action, prevStatus, custody, comment = '', details = {}) {
  db.prepare(`
    INSERT INTO visit_expense_history (
      id, visit_id, actor_id, actor_name, actor_role, action, previous_status, new_status,
      cash_received, total_expenses, remaining_balance, additional_spent, comment, details
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `exph-${crypto.randomUUID().slice(0, 8)}`,
    visitId,
    actor?.id || null,
    actor?.full_name || 'System',
    actor?.role || 'system',
    action,
    prevStatus || custody?.settlement_status || 'Not Submitted',
    custody?.settlement_status || 'Not Submitted',
    roundCurrency(custody?.cash_received),
    roundCurrency(custody?.total_expenses),
    roundCurrency(custody?.remaining_balance),
    roundCurrency(custody?.additional_spent),
    comment || '',
    JSON.stringify(details || {})
  );
}

function canAccessVisitExpense(user, visit) {
  return user.role === 'admin' || user.role === 'manager' || visit.assigned_engineer_id === user.id;
}

function isExpenseLocked(custody) {
  return custody && (custody.settlement_status === 'Approved' || custody.settlement_status === 'Settled');
}

app.put('/api/visits/:id/cash-custody', requireAuth, (req, res) => {
  const { id } = req.params;
  const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!visit) return res.status(404).json({ error: 'Visit not found' });
  if (!canAccessVisitExpense(req.user, visit)) return res.status(403).json({ error: 'Access denied' });

  const currentCustody = ensureAndRecalculateCustody(id);
  if (isExpenseLocked(currentCustody)) {
    return res.status(403).json({
      error: 'Approved or settled expense reports are locked. An authorized manager must reopen this report before modifying cash custody.',
    });
  }

  const rawCash = Number(req.body?.cash_received);
  if (!Number.isFinite(rawCash) || rawCash < 0) {
    return res.status(400).json({ error: 'Cash Received must be a valid non-negative number (0 or greater).' });
  }
  const cashReceived = roundCurrency(rawCash);
  const prevCash = roundCurrency(currentCustody.cash_received);

  db.prepare("UPDATE visit_cash_custody SET cash_received = ?, updated_at = datetime('now') WHERE visit_id = ?").run(cashReceived, id);
  const updatedCustody = ensureAndRecalculateCustody(id);

  logExpenseHistory(
    id,
    req.user,
    'CUSTODY_UPDATED',
    currentCustody.settlement_status,
    updatedCustody,
    `Cash Received updated from $${prevCash.toFixed(2)} to $${cashReceived.toFixed(2)}.`,
    { previous_cash_received: prevCash, cash_received: cashReceived }
  );
  logAudit(req.user, 'CASH_CUSTODY_UPDATED', 'visit', id, {
    reference_number: visit.reference_number,
    cash_received: cashReceived,
    total_expenses: updatedCustody.total_expenses,
  });

  res.json(getHydratedVisitById(id));
});

app.post('/api/visits/:id/expenses', requireAuth, (req, res) => {
  const { id } = req.params;
  const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!visit) return res.status(404).json({ error: 'Visit not found' });
  if (!canAccessVisitExpense(req.user, visit)) return res.status(403).json({ error: 'Access denied' });

  const currentCustody = ensureAndRecalculateCustody(id);
  if (isExpenseLocked(currentCustody)) {
    return res.status(403).json({
      error: 'Approved or settled expense reports cannot be modified without an authorized reopening process.',
    });
  }

  const { category, description, amount, expense_date } = req.body || {};
  const cleanDesc = String(description || '').trim();
  const parsedAmount = Number(amount);
  if (!cleanDesc) {
    return res.status(400).json({ error: 'Expense description is required.' });
  }
  if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
    return res.status(400).json({ error: 'Expense amount must be a valid non-negative number.' });
  }
  const cleanCat = String(category || '').trim() || 'Other';
  const cleanDate = String(expense_date || '').trim() || visit.visit_date || new Date().toISOString().slice(0, 10);
  const roundedAmount = roundCurrency(parsedAmount);
  const expId = `exp-${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(`
    INSERT INTO visit_expenses (id, visit_id, category, description, amount, expense_date, created_by, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0)
  `).run(expId, id, cleanCat, cleanDesc, roundedAmount, cleanDate, req.user.id);

  const updatedCustody = ensureAndRecalculateCustody(id);
  logExpenseHistory(
    id,
    req.user,
    'EXPENSE_ADDED',
    currentCustody.settlement_status,
    updatedCustody,
    `Added ${cleanCat} expense: "${cleanDesc}" ($${roundedAmount.toFixed(2)}).`,
    { expense_id: expId, category: cleanCat, description: cleanDesc, amount: roundedAmount, expense_date: cleanDate }
  );
  logAudit(req.user, 'VISIT_EXPENSE_ADDED', 'visit', id, {
    reference_number: visit.reference_number,
    expense_id: expId,
    category: cleanCat,
    amount: roundedAmount,
  });

  res.status(201).json({ expense_id: expId, visit: getHydratedVisitById(id) });
});

app.patch('/api/visits/:id/expenses/:expenseId', requireAuth, (req, res) => {
  const { id, expenseId } = req.params;
  const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!visit) return res.status(404).json({ error: 'Visit not found' });
  if (!canAccessVisitExpense(req.user, visit)) return res.status(403).json({ error: 'Access denied' });

  const existing = db.prepare('SELECT * FROM visit_expenses WHERE id = ? AND visit_id = ?').get(expenseId, id);
  if (!existing) return res.status(404).json({ error: 'Expense entry not found' });

  const currentCustody = ensureAndRecalculateCustody(id);
  if (isExpenseLocked(currentCustody)) {
    return res.status(403).json({
      error: 'Approved or settled expense reports cannot be modified without an authorized reopening process.',
    });
  }

  const nextCategory = req.body?.category !== undefined ? String(req.body.category).trim() : existing.category;
  const nextDesc = req.body?.description !== undefined ? String(req.body.description).trim() : existing.description;
  const nextAmountRaw = req.body?.amount !== undefined ? Number(req.body.amount) : existing.amount;
  const nextDate = req.body?.expense_date !== undefined ? String(req.body.expense_date).trim() : existing.expense_date;

  if (!nextDesc) return res.status(400).json({ error: 'Expense description is required.' });
  if (!Number.isFinite(nextAmountRaw) || nextAmountRaw < 0) {
    return res.status(400).json({ error: 'Expense amount must be a valid non-negative number.' });
  }
  const nextAmount = roundCurrency(nextAmountRaw);

  db.prepare(`
    UPDATE visit_expenses
    SET category = ?, description = ?, amount = ?, expense_date = ?, updated_at = datetime('now')
    WHERE id = ? AND visit_id = ?
  `).run(nextCategory || 'Other', nextDesc, nextAmount, nextDate || existing.expense_date, expenseId, id);

  const updatedCustody = ensureAndRecalculateCustody(id);
  logExpenseHistory(
    id,
    req.user,
    'EXPENSE_UPDATED',
    currentCustody.settlement_status,
    updatedCustody,
    `Updated ${nextCategory} expense: "${nextDesc}" ($${nextAmount.toFixed(2)}).`,
    { expense_id: expenseId, previous_amount: existing.amount, amount: nextAmount, category: nextCategory }
  );
  logAudit(req.user, 'VISIT_EXPENSE_UPDATED', 'visit', id, { reference_number: visit.reference_number, expense_id: expenseId, amount: nextAmount });

  res.json(getHydratedVisitById(id));
});

app.delete('/api/visits/:id/expenses/:expenseId', requireAuth, (req, res) => {
  const { id, expenseId } = req.params;
  const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!visit) return res.status(404).json({ error: 'Visit not found' });
  if (!canAccessVisitExpense(req.user, visit)) return res.status(403).json({ error: 'Access denied' });

  const existing = db.prepare('SELECT * FROM visit_expenses WHERE id = ? AND visit_id = ?').get(expenseId, id);
  if (!existing) return res.status(404).json({ error: 'Expense entry not found' });

  const currentCustody = ensureAndRecalculateCustody(id);
  if (isExpenseLocked(currentCustody)) {
    return res.status(403).json({
      error: 'Approved or settled expense reports cannot be modified without an authorized reopening process.',
    });
  }

  if (existing.receipt_storage_path) {
    const filePath = path.join(uploadsDir, path.basename(existing.receipt_storage_path));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  db.prepare('DELETE FROM visit_expenses WHERE id = ? AND visit_id = ?').run(expenseId, id);

  const updatedCustody = ensureAndRecalculateCustody(id);
  logExpenseHistory(
    id,
    req.user,
    'EXPENSE_DELETED',
    currentCustody.settlement_status,
    updatedCustody,
    `Removed ${existing.category} expense: "${existing.description}" ($${Number(existing.amount).toFixed(2)}).`,
    { expense_id: expenseId, removed_amount: existing.amount, category: existing.category }
  );
  logAudit(req.user, 'VISIT_EXPENSE_DELETED', 'visit', id, { reference_number: visit.reference_number, expense_id: expenseId });

  res.json(getHydratedVisitById(id));
});

app.post('/api/visits/:id/expenses/:expenseId/receipt', requireAuth, upload.single('receipt'), (req, res) => {
  const { id, expenseId } = req.params;
  const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!visit) return res.status(404).json({ error: 'Visit not found' });
  if (!canAccessVisitExpense(req.user, visit)) return res.status(403).json({ error: 'Access denied' });

  const existing = db.prepare('SELECT * FROM visit_expenses WHERE id = ? AND visit_id = ?').get(expenseId, id);
  if (!existing) return res.status(404).json({ error: 'Expense entry not found' });

  const currentCustody = ensureAndRecalculateCustody(id);
  if (isExpenseLocked(currentCustody)) {
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(403).json({
      error: 'Approved or settled expense reports cannot be modified without an authorized reopening process.',
    });
  }
  if (!req.file) return res.status(400).json({ error: 'No receipt file uploaded' });

  const isAllowed =
    req.file.mimetype.startsWith('image/') ||
    req.file.mimetype === 'application/pdf' ||
    /\.(png|jpe?g|webp|gif|pdf)$/i.test(req.file.originalname);
  if (!isAllowed) {
    if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Receipt must be an image or PDF file.' });
  }

  if (existing.receipt_storage_path) {
    const oldPath = path.join(uploadsDir, path.basename(existing.receipt_storage_path));
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }

  const storagePath = `/api/uploads/${req.file.filename}`;
  db.prepare(`
    UPDATE visit_expenses
    SET receipt_file_name = ?, receipt_file_type = ?, receipt_file_size = ?, receipt_storage_path = ?, updated_at = datetime('now')
    WHERE id = ? AND visit_id = ?
  `).run(req.file.originalname, req.file.mimetype, req.file.size, storagePath, expenseId, id);

  logExpenseHistory(
    id,
    req.user,
    'RECEIPT_UPLOADED',
    currentCustody.settlement_status,
    currentCustody,
    `Uploaded receipt "${req.file.originalname}" for "${existing.description}".`,
    { expense_id: expenseId, file_name: req.file.originalname }
  );
  logAudit(req.user, 'EXPENSE_RECEIPT_UPLOADED', 'visit', id, { reference_number: visit.reference_number, expense_id: expenseId, file_name: req.file.originalname });

  res.json(getHydratedVisitById(id));
});

app.delete('/api/visits/:id/expenses/:expenseId/receipt', requireAuth, (req, res) => {
  const { id, expenseId } = req.params;
  const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!visit) return res.status(404).json({ error: 'Visit not found' });
  if (!canAccessVisitExpense(req.user, visit)) return res.status(403).json({ error: 'Access denied' });

  const existing = db.prepare('SELECT * FROM visit_expenses WHERE id = ? AND visit_id = ?').get(expenseId, id);
  if (!existing) return res.status(404).json({ error: 'Expense entry not found' });

  const currentCustody = ensureAndRecalculateCustody(id);
  if (isExpenseLocked(currentCustody)) {
    return res.status(403).json({
      error: 'Approved or settled expense reports cannot be modified without an authorized reopening process.',
    });
  }

  if (existing.receipt_storage_path) {
    const oldPath = path.join(uploadsDir, path.basename(existing.receipt_storage_path));
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }

  db.prepare(`
    UPDATE visit_expenses
    SET receipt_file_name = NULL, receipt_file_type = NULL, receipt_file_size = NULL, receipt_storage_path = NULL, updated_at = datetime('now')
    WHERE id = ? AND visit_id = ?
  `).run(expenseId, id);

  logExpenseHistory(
    id,
    req.user,
    'RECEIPT_REMOVED',
    currentCustody.settlement_status,
    currentCustody,
    `Removed receipt attachment from "${existing.description}".`,
    { expense_id: expenseId }
  );

  res.json(getHydratedVisitById(id));
});

app.post('/api/visits/:id/cash-custody/submit', requireAuth, (req, res) => {
  const { id } = req.params;
  const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!visit) return res.status(404).json({ error: 'Visit not found' });
  if (!canAccessVisitExpense(req.user, visit)) return res.status(403).json({ error: 'Access denied' });

  const currentCustody = ensureAndRecalculateCustody(id);
  if (isExpenseLocked(currentCustody)) {
    return res.status(403).json({
      error: 'Approved or settled expense reports cannot be resubmitted unless reopened by an authorized manager.',
    });
  }

  const now = new Date().toISOString();
  const note = String(req.body?.comment || '').trim();
  db.prepare(`
    UPDATE visit_cash_custody
    SET settlement_status = 'Submitted', submitted_by = ?, submitted_at = ?, doc_request_note = '', updated_at = datetime('now')
    WHERE visit_id = ?
  `).run(req.user.id, now, id);

  const updatedCustody = ensureAndRecalculateCustody(id);
  logExpenseHistory(
    id,
    req.user,
    'EXPENSE_SUBMITTED',
    currentCustody.settlement_status,
    updatedCustody,
    note || `Submitted expense report (Cash: $${updatedCustody.cash_received.toFixed(2)}, Spent: $${updatedCustody.total_expenses.toFixed(2)}).`
  );
  notifyUsers(
    getManagersAndAdmins(),
    id,
    'expense_submitted',
    'Expense Report Submitted',
    `${req.user.full_name} submitted cash custody & expenses ($${updatedCustody.total_expenses.toFixed(2)}) for ${visit.reference_number}.`
  );
  logAudit(req.user, 'EXPENSE_REPORT_SUBMITTED', 'visit', id, {
    reference_number: visit.reference_number,
    cash_received: updatedCustody.cash_received,
    total_expenses: updatedCustody.total_expenses,
  });

  res.json(getHydratedVisitById(id));
});

app.post('/api/visits/:id/cash-custody/review', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  if (!visit) return res.status(404).json({ error: 'Visit not found' });

  const { action, comment } = req.body || {};
  const cleanComment = String(comment || '').trim();
  const currentCustody = ensureAndRecalculateCustody(id);
  const prevStatus = currentCustody.settlement_status;
  const now = new Date().toISOString();

  if (action === 'under_review') {
    db.prepare(`
      UPDATE visit_cash_custody
      SET settlement_status = 'Under Review', reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?,
          manager_comment = COALESCE(NULLIF(?, ''), manager_comment), updated_at = datetime('now')
      WHERE visit_id = ?
    `).run(req.user.id, req.user.full_name, now, cleanComment, id);
  } else if (action === 'request_docs') {
    if (!cleanComment) return res.status(400).json({ error: 'Please specify what additional documentation is required.' });
    db.prepare(`
      UPDATE visit_cash_custody
      SET settlement_status = 'Under Review', reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?,
          doc_request_note = ?, manager_comment = ?, updated_at = datetime('now')
      WHERE visit_id = ?
    `).run(req.user.id, req.user.full_name, now, cleanComment, cleanComment, id);
    notifyUsers(
      [visit.assigned_engineer_id],
      id,
      'expense_docs_requested',
      'Additional Receipt Documentation Requested',
      `${req.user.full_name} requested additional documentation for ${visit.reference_number}: ${cleanComment}`
    );
  } else if (action === 'approve') {
    db.prepare(`
      UPDATE visit_cash_custody
      SET settlement_status = 'Approved', reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?,
          manager_comment = ?, doc_request_note = '', updated_at = datetime('now')
      WHERE visit_id = ?
    `).run(req.user.id, req.user.full_name, now, cleanComment || currentCustody.manager_comment || 'Approved', id);
    notifyUsers(
      [visit.assigned_engineer_id],
      id,
      'expense_approved',
      'Visit Expenses Approved',
      `Your cash custody & expense report for ${visit.reference_number} was approved by ${req.user.full_name}.`
    );
  } else if (action === 'reject') {
    if (!cleanComment) return res.status(400).json({ error: 'Please provide a reason for rejecting the expense report.' });
    db.prepare(`
      UPDATE visit_cash_custody
      SET settlement_status = 'Rejected', reviewed_by = ?, reviewed_by_name = ?, reviewed_at = ?,
          manager_comment = ?, updated_at = datetime('now')
      WHERE visit_id = ?
    `).run(req.user.id, req.user.full_name, now, cleanComment, id);
    notifyUsers(
      [visit.assigned_engineer_id],
      id,
      'expense_rejected',
      'Visit Expenses Rejected',
      `Your expense report for ${visit.reference_number} was rejected by ${req.user.full_name}: ${cleanComment}`
    );
  } else if (action === 'settle') {
    db.prepare(`
      UPDATE visit_cash_custody
      SET settlement_status = 'Settled', settled_by = ?, settled_at = ?,
          reviewed_by = COALESCE(reviewed_by, ?), reviewed_by_name = COALESCE(reviewed_by_name, ?), reviewed_at = COALESCE(reviewed_at, ?),
          manager_comment = CASE WHEN ? <> '' THEN ? ELSE manager_comment END,
          updated_at = datetime('now')
      WHERE visit_id = ?
    `).run(req.user.id, now, req.user.id, req.user.full_name, now, cleanComment, cleanComment, id);
    notifyUsers(
      [visit.assigned_engineer_id],
      id,
      'expense_settled',
      'Visit Expenses Settled',
      `Cash custody for ${visit.reference_number} has been marked Settled by ${req.user.full_name}.`
    );
  } else if (action === 'reopen') {
    if (!cleanComment) return res.status(400).json({ error: 'Please provide an authorized reopening reason.' });
    db.prepare(`
      UPDATE visit_cash_custody
      SET settlement_status = 'Not Submitted', reopened_by = ?, reopened_at = ?, reopen_reason = ?,
          manager_comment = ?, updated_at = datetime('now')
      WHERE visit_id = ?
    `).run(req.user.id, now, cleanComment, `Reopened: ${cleanComment}`, id);
    notifyUsers(
      [visit.assigned_engineer_id],
      id,
      'expense_reopened',
      'Expense Report Reopened for Revision',
      `Your approved/settled expense report for ${visit.reference_number} was reopened by ${req.user.full_name}: ${cleanComment}`
    );
  } else {
    return res.status(400).json({ error: 'Invalid review action' });
  }

  const actionNames = {
    under_review: 'EXPENSE_UNDER_REVIEW',
    request_docs: 'DOCS_REQUESTED',
    approve: 'EXPENSE_APPROVED',
    reject: 'EXPENSE_REJECTED',
    settle: 'EXPENSE_SETTLED',
    reopen: 'EXPENSE_REOPENED',
  };

  const updatedCustody = ensureAndRecalculateCustody(id);
  logExpenseHistory(
    id,
    req.user,
    actionNames[action],
    prevStatus,
    updatedCustody,
    cleanComment || `Status updated to ${updatedCustody.settlement_status}.`
  );
  logAudit(req.user, actionNames[action], 'visit', id, {
    reference_number: visit.reference_number,
    previous_status: prevStatus,
    settlement_status: updatedCustody.settlement_status,
    comment: cleanComment,
  });

  res.json(getHydratedVisitById(id));
});

// ================= NOTIFICATIONS =================
app.get('/api/notifications', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user.id);
  res.json(rows.map((n) => ({ ...n, is_read: Boolean(n.is_read) })));
});

app.patch('/api/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

// ================= AUDIT LOGS & SETTINGS =================
app.get('/api/audit-logs', requireAuth, requireRole('admin', 'manager'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150').all();
  res.json(rows.map((r) => ({ ...r, details: JSON.parse(r.details || '{}') })));
});

app.get('/api/settings', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT key, value FROM system_settings').all();
  const obj = {};
  for (const r of rows) {
    const parsed = JSON.parse(r.value);
    if (r.key === 'whatsapp_config') {
      obj[r.key] = {
        ...parsed,
        has_access_token: Boolean(parsed.access_token || process.env.WHATSAPP_ACCESS_TOKEN),
        access_token: parsed.access_token ? '••••••••••••' : '',
      };
    } else {
      obj[r.key] = parsed;
    }
  }
  res.json(obj);
});

app.put('/api/settings/:key', requireAuth, requireRole('admin'), (req, res) => {
  const { key } = req.params;
  let valueToStore = req.body;
  if (key === 'whatsapp_config') {
    const existingRow = db.prepare("SELECT value FROM system_settings WHERE key = 'whatsapp_config'").get();
    const existingCfg = existingRow ? JSON.parse(existingRow.value) : {};
    const incomingToken = req.body?.access_token;
    const preservedToken =
      !incomingToken || incomingToken.startsWith('••••')
        ? (existingCfg.access_token || '')
        : incomingToken.trim();
    valueToStore = { ...existingCfg, ...req.body, access_token: preservedToken };
    delete valueToStore.has_access_token;
  }
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_by, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=datetime('now')
  `).run(key, JSON.stringify(valueToStore), req.user.id);

  const auditPayload = key === 'whatsapp_config' ? { ...valueToStore, access_token: valueToStore.access_token ? '***' : '' } : valueToStore;
  logAudit(req.user, 'SETTINGS_UPDATED', 'settings', key, auditPayload);
  res.json({ key, value: auditPayload });
});

// ================= WHATSAPP CLOUD API LOGS & TESTING =================
app.get('/api/whatsapp/logs', requireAuth, requireRole('admin', 'manager'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM whatsapp_logs ORDER BY created_at DESC LIMIT 100').all();
  res.json(rows);
});

app.post('/api/whatsapp/test', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const { phone, recipient_name } = req.body || {};
    const log = await sendTestWhatsAppMessage({ toPhone: phone, recipientName: recipient_name, actor: req.user });
    logAudit(req.user, 'WHATSAPP_TEST_SENT', 'whatsapp', log.id, { phone: log.recipient_phone, status: log.status });
    res.json(log);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to send test WhatsApp message' });
  }
});

app.post('/api/whatsapp/logs/:id/resend', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  try {
    const log = await resendWhatsAppLog(req.params.id);
    logAudit(req.user, 'WHATSAPP_RESENT', 'whatsapp', log.id, { phone: log.recipient_phone, status: log.status });
    res.json(log);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to resend message' });
  }
});

// ================= TICKETS & SMART SCHEDULING =================
function hydrateTickets(rows) {
  const attachments = db.prepare('SELECT * FROM ticket_attachments ORDER BY created_at DESC').all();
  const attMap = {};
  for (const a of attachments) {
    if (!attMap[a.ticket_id]) attMap[a.ticket_id] = [];
    attMap[a.ticket_id].push(a);
  }
  const historyRows = db.prepare('SELECT * FROM ticket_assignment_history ORDER BY created_at DESC').all();
  const histMap = {};
  for (const h of historyRows) {
    if (!histMap[h.ticket_id]) histMap[h.ticket_id] = [];
    histMap[h.ticket_id].push({ ...h, had_conflict: Boolean(h.had_conflict) });
  }
  const linkedVisits = db.prepare(`
    SELECT v.id, v.reference_number, v.assigned_engineer_id, v.visit_date, v.scheduled_start_time, v.scheduled_end_time, v.status, u.full_name as engineer_name
    FROM visits v JOIN users u ON v.assigned_engineer_id = u.id
  `).all();
  const visitMap = Object.fromEntries(linkedVisits.map((v) => [v.id, v]));

  return rows.map((t) => ({
    ...t,
    is_demo: Boolean(t.is_demo),
    linked_visit: t.linked_visit_id ? visitMap[t.linked_visit_id] || null : null,
    attachments: attMap[t.id] || [],
    assignment_history: histMap[t.id] || [],
  }));
}

app.get('/api/tickets', requireAuth, (req, res) => {
  let query = `
    SELECT t.*,
      c.name as client_name,
      s.name as site_name, s.address as site_address, s.gps_lat, s.gps_lng,
      cu.full_name as created_by_name,
      au.full_name as assigned_by_name
    FROM tickets t
    JOIN clients c ON t.client_id = c.id
    JOIN sites s ON t.site_id = s.id
    LEFT JOIN users cu ON t.created_by = cu.id
    LEFT JOIN users au ON t.assigned_by = au.id
  `;
  const params = [];
  if (req.user.role === 'engineer') {
    query += ' JOIN visits lv ON t.linked_visit_id = lv.id WHERE lv.assigned_engineer_id = ?';
    params.push(req.user.id);
  }
  query += ' ORDER BY CASE WHEN t.status = \'Waiting for Assignment\' THEN 0 ELSE 1 END, t.created_at DESC';
  const rows = db.prepare(query).all(...params);
  res.json(hydrateTickets(rows));
});

app.post('/api/tickets', requireAuth, requireRole('admin', 'manager', 'call_center'), (req, res) => {
  const {
    client_id, site_id, contact_person, contact_phone,
    service_type, issue_category, issue_type, issue_source, issue_description, priority,
    requested_visit_date, preferred_visit_time, preferred_end_time, additional_notes
  } = req.body || {};

  if (!client_id || !site_id || !contact_person || !contact_phone || !service_type || !issue_category || !issue_description || !requested_visit_date || !preferred_visit_time) {
    return res.status(400).json({ error: 'All required ticket fields must be provided.' });
  }

  const ref = nextReferenceNumber('tickets', 'TKT', 2001);
  const id = `t-${crypto.randomUUID().slice(0, 8)}`;
  const endTime = preferred_end_time || addHoursToTime(preferred_visit_time, 2);

  db.prepare(`
    INSERT INTO tickets (
      id, reference_number, client_id, site_id, contact_person, contact_phone,
      service_type, issue_category, issue_type, issue_source, issue_description, priority,
      requested_visit_date, preferred_visit_time, preferred_end_time,
      additional_notes, status, created_by, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Waiting for Assignment', ?, 0)
  `).run(
    id, ref, client_id, site_id, contact_person.trim(), contact_phone.trim(),
    service_type, issue_category.trim(), issue_type || 'Incident', issue_source || 'Phone Call',
    issue_description.trim(), priority || 'Medium',
    requested_visit_date, preferred_visit_time, endTime,
    additional_notes || '', req.user.id
  );

  const site = db.prepare('SELECT name FROM sites WHERE id = ?').get(site_id);
  notifyUsers(
    getManagersAndAdmins(),
    null,
    'ticket_submitted',
    'New Support Ticket Waiting for Assignment',
    `${ref} (${priority || 'Medium'}) submitted by ${req.user.full_name} for ${site?.name || 'client site'} on ${requested_visit_date} at ${preferred_visit_time}.`
  );
  logAudit(req.user, 'TICKET_CREATED', 'ticket', id, { reference_number: ref, service_type, requested_visit_date, preferred_visit_time });

  const created = db.prepare(`
    SELECT t.*, c.name as client_name, s.name as site_name, s.address as site_address, s.gps_lat, s.gps_lng,
           cu.full_name as created_by_name, au.full_name as assigned_by_name
    FROM tickets t
    JOIN clients c ON t.client_id = c.id
    JOIN sites s ON t.site_id = s.id
    LEFT JOIN users cu ON t.created_by = cu.id
    LEFT JOIN users au ON t.assigned_by = au.id
    WHERE t.id = ?
  `).get(id);
  res.status(201).json(hydrateTickets([created])[0]);
});

app.post('/api/tickets/:id/attachments', requireAuth, requireRole('admin', 'manager', 'call_center'), upload.array('files', 10), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Ticket not found' });
  const files = req.files || [];
  const stmt = db.prepare(`
    INSERT INTO ticket_attachments (id, ticket_id, file_name, file_type, file_size, storage_path, uploaded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const inserted = [];
  for (const f of files) {
    const attId = `tatt-${crypto.randomUUID().slice(0, 8)}`;
    const storagePath = `/api/uploads/${f.filename}`;
    stmt.run(attId, id, f.originalname, f.mimetype, f.size, storagePath, req.user.id);
    inserted.push({ id: attId, ticket_id: id, file_name: f.originalname, file_type: f.mimetype, file_size: f.size, storage_path: storagePath });
  }
  logAudit(req.user, 'TICKET_ATTACHMENT_UPLOADED', 'ticket', id, { count: files.length });
  res.status(201).json(inserted);
});

app.patch('/api/tickets/:id', requireAuth, requireRole('admin', 'manager', 'call_center'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Ticket not found' });
  const body = req.body || {};
  const nextStatus = body.status ?? existing.status;

  db.prepare(`
    UPDATE tickets SET
      status = ?, priority = ?, requested_visit_date = ?, preferred_visit_time = ?,
      preferred_end_time = ?, additional_notes = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nextStatus,
    body.priority ?? existing.priority,
    body.requested_visit_date ?? existing.requested_visit_date,
    body.preferred_visit_time ?? existing.preferred_visit_time,
    body.preferred_end_time ?? existing.preferred_end_time,
    body.additional_notes ?? existing.additional_notes,
    id
  );
  logAudit(req.user, 'TICKET_UPDATED', 'ticket', id, { status: nextStatus, reference_number: existing.reference_number });

  const updated = db.prepare(`
    SELECT t.*, c.name as client_name, s.name as site_name, s.address as site_address, s.gps_lat, s.gps_lng,
           cu.full_name as created_by_name, au.full_name as assigned_by_name
    FROM tickets t
    JOIN clients c ON t.client_id = c.id
    JOIN sites s ON t.site_id = s.id
    LEFT JOIN users cu ON t.created_by = cu.id
    LEFT JOIN users au ON t.assigned_by = au.id
    WHERE t.id = ?
  `).get(id);
  res.json(hydrateTickets([updated])[0]);
});

app.delete('/api/tickets/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Ticket not found' });

  db.exec('BEGIN IMMEDIATE;');
  try {
    const atts = db.prepare('SELECT storage_path FROM ticket_attachments WHERE ticket_id = ?').all(id);
    for (const a of atts) {
      const p = path.join(uploadsDir, path.basename(a.storage_path));
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    db.prepare('UPDATE visits SET ticket_id = NULL WHERE ticket_id = ?').run(id);
    db.prepare('DELETE FROM tickets WHERE id = ?').run(id);
    db.exec('COMMIT;');

    logAudit(req.user, 'TICKET_DELETED', 'ticket', id, {
      reference_number: existing.reference_number,
      issue_category: existing.issue_category,
    });
    res.json({ ok: true, id });
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    res.status(500).json({ error: err.message || 'Failed to delete ticket' });
  }
});

app.get('/api/schedule/availability', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const date = String(req.query.date || new Date().toISOString().slice(0, 10));
  const startTime = String(req.query.start_time || '09:00');
  const endTime = String(req.query.end_time || addHoursToTime(startTime, 2));
  const siteId = req.query.site_id ? String(req.query.site_id) : null;
  const serviceType = String(req.query.service_type || 'SW and HW');
  const excludeVisitId = req.query.exclude_visit_id ? String(req.query.exclude_visit_id) : null;

  const availability = computeEngineerAvailability({
    date,
    startTime,
    endTime,
    siteId,
    serviceType,
    excludeVisitId,
  });
  res.json(availability);
});

app.post('/api/tickets/:id/assign', requireAuth, requireRole('admin', 'manager'), async (req, res) => {
  const { id } = req.params;
  const ticket = db.prepare(`
    SELECT t.*, s.name as site_name, c.name as client_name
    FROM tickets t
    JOIN sites s ON t.site_id = s.id
    JOIN clients c ON t.client_id = c.id
    WHERE t.id = ?
  `).get(id);
  if (!ticket) return res.status(404).json({ error: 'Ticket not found' });

  const {
    engineer_id,
    visit_date = ticket.requested_visit_date,
    start_time = ticket.preferred_visit_time,
    end_time = ticket.preferred_end_time || addHoursToTime(ticket.preferred_visit_time, 2),
    override_conflict = false,
    override_reason = '',
    notes = '',
  } = req.body || {};

  if (!engineer_id) return res.status(400).json({ error: 'Please select an engineer to assign.' });

  const availability = computeEngineerAvailability({
    date: visit_date,
    startTime: start_time,
    endTime: end_time,
    siteId: ticket.site_id,
    serviceType: ticket.service_type,
    excludeVisitId: ticket.linked_visit_id || null,
  });
  const engEval = availability.engineers.find((e) => e.engineer.id === engineer_id);
  if (!engEval) return res.status(404).json({ error: 'Selected engineer not found or inactive.' });

  if (engEval.has_overlap && !override_conflict) {
    return res.status(409).json({
      error: `Schedule conflict detected for ${engEval.engineer.full_name} during ${start_time}–${end_time}. Explicit manager override is required.`,
      conflicts: engEval.overlapping_visits,
    });
  }
  if (engEval.has_overlap && override_conflict && !String(override_reason).trim()) {
    return res.status(400).json({ error: 'Please provide an override reason when assigning an overlapping visit.' });
  }

  let visitId = ticket.linked_visit_id;
  let visitRef = null;
  let actionLabel = 'ASSIGNED';

  if (visitId) {
    const existingVisit = db.prepare('SELECT * FROM visits WHERE id = ?').get(visitId);
    if (existingVisit) {
      visitRef = existingVisit.reference_number;
      actionLabel = existingVisit.assigned_engineer_id === engineer_id ? 'RESCHEDULED' : 'REASSIGNED';
      db.prepare(`
        UPDATE visits SET
          assigned_engineer_id = ?, visit_date = ?, scheduled_start_time = ?, scheduled_end_time = ?,
          status = 'Assigned', updated_at = datetime('now')
        WHERE id = ?
      `).run(engineer_id, visit_date, start_time, end_time, visitId);
    } else {
      visitId = null;
    }
  }

  if (!visitId) {
    visitRef = nextReferenceNumber('visits', 'VIS', 1001);
    visitId = `v-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(`
      INSERT INTO visits (
        id, reference_number, client_id, site_id, assigned_engineer_id, created_by,
        visit_date, scheduled_start_time, scheduled_end_time, service_type,
        purpose, description, priority, status, ticket_id, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Assigned', ?, 0)
    `).run(
      visitId, visitRef, ticket.client_id, ticket.site_id, engineer_id, req.user.id,
      visit_date, start_time, end_time, ticket.service_type,
      `${ticket.issue_category} (${ticket.reference_number})`,
      ticket.issue_description,
      ticket.priority,
      ticket.id
    );
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE tickets SET
      status = 'Assigned', linked_visit_id = ?, assigned_by = ?, assigned_at = ?,
      requested_visit_date = ?, preferred_visit_time = ?, preferred_end_time = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(visitId, req.user.id, now, visit_date, start_time, end_time, ticket.id);

  db.prepare(`
    INSERT INTO ticket_assignment_history (
      id, ticket_id, visit_id, engineer_id, engineer_name, assigned_by, assigned_by_name,
      action, notes, had_conflict, override_reason, estimated_travel_minutes, distance_km
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `tah-${crypto.randomUUID().slice(0, 8)}`,
    ticket.id,
    visitId,
    engineer_id,
    engEval.engineer.full_name,
    req.user.id,
    req.user.full_name,
    actionLabel,
    notes || '',
    engEval.has_overlap ? 1 : 0,
    override_reason || '',
    engEval.estimated_travel_minutes ?? null,
    engEval.distance_km ?? null
  );

  // Notifications: Assigned Engineer + Call Center Manager
  notifyUsers(
    [engineer_id],
    visitId,
    'assigned',
    'New Ticket Visit Assigned',
    `You have been assigned to ${ticket.reference_number} / ${visitRef} at ${ticket.client_name} (${ticket.site_name}) on ${visit_date} (${start_time}–${end_time}).`
  );
  const ccUsers = [...new Set([ticket.created_by, ...getCallCenterUsers()].filter(Boolean))];
  notifyUsers(
    ccUsers,
    visitId,
    'ticket_assigned',
    `Ticket Assigned: ${ticket.reference_number}`,
    `${ticket.reference_number} was assigned by ${req.user.full_name} to ${engEval.engineer.full_name} for ${visit_date} (${start_time}–${end_time}).`
  );

  // Automated Meta WhatsApp Cloud API dispatch
  await dispatchWhatsAppEvent({ eventType: 'assigned', visitId });

  logAudit(req.user, 'TICKET_ASSIGNED', 'ticket', ticket.id, {
    reference_number: ticket.reference_number,
    visit_reference: visitRef,
    engineer_id,
    engineer_name: engEval.engineer.full_name,
    had_conflict: engEval.has_overlap,
    override_reason,
  });

  const updated = db.prepare(`
    SELECT t.*, c.name as client_name, s.name as site_name, s.address as site_address, s.gps_lat, s.gps_lng,
           cu.full_name as created_by_name, au.full_name as assigned_by_name
    FROM tickets t
    JOIN clients c ON t.client_id = c.id
    JOIN sites s ON t.site_id = s.id
    LEFT JOIN users cu ON t.created_by = cu.id
    LEFT JOIN users au ON t.assigned_by = au.id
    WHERE t.id = ?
  `).get(ticket.id);
  res.json(hydrateTickets([updated])[0]);
});

// ================= SYSTEM CONFIGURATION & DYNAMIC DROPDOWNS =================
function getHydratedCategories() {
  const categories = db.prepare('SELECT * FROM config_categories ORDER BY group_name, name').all();
  const options = db.prepare('SELECT * FROM config_options ORDER BY display_order ASC, name ASC').all();
  const optMap = {};
  for (const o of options) {
    if (!optMap[o.category_id]) optMap[o.category_id] = [];
    optMap[o.category_id].push({
      ...o,
      is_default: Boolean(o.is_default),
      is_active: Boolean(o.is_active),
    });
  }
  return categories.map((c) => ({
    ...c,
    is_active: Boolean(c.is_active),
    options: optMap[c.id] || [],
  }));
}

app.get('/api/config/categories', requireAuth, (_req, res) => {
  res.json(getHydratedCategories());
});

app.post('/api/config/categories', requireAuth, requireRole('admin'), (req, res) => {
  const { name, code, group_name, description } = req.body || {};
  if (!name?.trim() || !code?.trim()) {
    return res.status(400).json({ error: 'Category name and unique code are required.' });
  }
  const normalizedCode = code.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const existing = db.prepare('SELECT id FROM config_categories WHERE code = ?').get(normalizedCode);
  if (existing) return res.status(409).json({ error: 'Category code already exists.' });

  const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO config_categories (id, code, name, group_name, description, is_active, created_by)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `).run(id, normalizedCode, name.trim(), (group_name || 'Custom Configuration').trim(), (description || '').trim(), req.user.id);

  logAudit(req.user, 'CONFIG_CATEGORY_CREATED', 'config_category', id, { code: normalizedCode, name: name.trim() });
  const created = getHydratedCategories().find((c) => c.id === id);
  res.status(201).json(created);
});

app.patch('/api/config/categories/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM config_categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Category not found' });
  const { name, group_name, description, is_active } = req.body || {};
  db.prepare(`
    UPDATE config_categories SET name = ?, group_name = ?, description = ?, is_active = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    name?.trim() || existing.name,
    group_name?.trim() || existing.group_name,
    description !== undefined ? description : existing.description,
    typeof is_active === 'boolean' ? (is_active ? 1 : 0) : existing.is_active,
    id
  );
  logAudit(req.user, 'CONFIG_CATEGORY_UPDATED', 'config_category', id, { name, is_active });
  res.json(getHydratedCategories().find((c) => c.id === id));
});

app.post('/api/config/categories/:categoryId/options', requireAuth, requireRole('admin'), (req, res) => {
  const { categoryId } = req.params;
  const category = db.prepare('SELECT * FROM config_categories WHERE id = ?').get(categoryId);
  if (!category) return res.status(404).json({ error: 'Configuration category not found' });

  const { name, code, description, display_order, is_default, is_active } = req.body || {};
  if (!name?.trim() || !code?.trim()) {
    return res.status(400).json({ error: 'Option name and unique code are required.' });
  }
  const normalizedCode = code.trim();
  const dup = db.prepare('SELECT id FROM config_options WHERE category_id = ? AND LOWER(code) = LOWER(?)').get(categoryId, normalizedCode);
  if (dup) return res.status(409).json({ error: 'An option with this code already exists in this category.' });

  const maxOrder = db.prepare('SELECT COALESCE(MAX(display_order), 0) as m FROM config_options WHERE category_id = ?').get(categoryId).m;
  const orderVal = typeof display_order === 'number' ? display_order : maxOrder + 10;

  if (is_default) {
    db.prepare('UPDATE config_options SET is_default = 0 WHERE category_id = ?').run(categoryId);
  }

  const id = `opt-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO config_options (id, category_id, code, name, description, display_order, is_default, is_active, created_by, created_by_name)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, categoryId, normalizedCode, name.trim(), (description || '').trim(),
    orderVal, is_default ? 1 : 0, is_active === false ? 0 : 1,
    req.user.id, req.user.full_name
  );

  logAudit(req.user, 'CONFIG_OPTION_CREATED', 'config_option', id, { category: category.code, code: normalizedCode, name: name.trim() });
  const row = db.prepare('SELECT * FROM config_options WHERE id = ?').get(id);
  res.status(201).json({ ...row, is_default: Boolean(row.is_default), is_active: Boolean(row.is_active) });
});

app.patch('/api/config/options/:optionId', requireAuth, requireRole('admin'), (req, res) => {
  const { optionId } = req.params;
  const existing = db.prepare('SELECT * FROM config_options WHERE id = ?').get(optionId);
  if (!existing) return res.status(404).json({ error: 'Configuration option not found' });

  const { name, code, description, display_order, is_default, is_active } = req.body || {};
  const nextCode = (code ?? existing.code).trim();
  const dup = db.prepare('SELECT id FROM config_options WHERE category_id = ? AND LOWER(code) = LOWER(?) AND id <> ?').get(existing.category_id, nextCode, optionId);
  if (dup) return res.status(409).json({ error: 'Option code already exists in this category.' });

  if (is_default === true) {
    db.prepare('UPDATE config_options SET is_default = 0 WHERE category_id = ?').run(existing.category_id);
  }

  db.prepare(`
    UPDATE config_options SET
      name = ?, code = ?, description = ?, display_order = ?, is_default = ?, is_active = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    name !== undefined ? name.trim() : existing.name,
    nextCode,
    description !== undefined ? description : existing.description,
    typeof display_order === 'number' ? display_order : existing.display_order,
    typeof is_default === 'boolean' ? (is_default ? 1 : 0) : existing.is_default,
    typeof is_active === 'boolean' ? (is_active ? 1 : 0) : existing.is_active,
    optionId
  );

  logAudit(req.user, 'CONFIG_OPTION_UPDATED', 'config_option', optionId, { name, code: nextCode, is_active, is_default });
  const row = db.prepare('SELECT * FROM config_options WHERE id = ?').get(optionId);
  res.json({ ...row, is_default: Boolean(row.is_default), is_active: Boolean(row.is_active) });
});

app.post('/api/config/categories/:categoryId/reorder', requireAuth, requireRole('admin'), (req, res) => {
  const { categoryId } = req.params;
  const { option_ids } = req.body || {};
  if (!Array.isArray(option_ids)) {
    return res.status(400).json({ error: 'option_ids array is required.' });
  }
  const stmt = db.prepare("UPDATE config_options SET display_order = ?, updated_at = datetime('now') WHERE id = ? AND category_id = ?");
  option_ids.forEach((optId, idx) => {
    stmt.run((idx + 1) * 10, optId, categoryId);
  });
  logAudit(req.user, 'CONFIG_OPTIONS_REORDERED', 'config_category', categoryId, { count: option_ids.length });
  res.json(getHydratedCategories().find((c) => c.id === categoryId));
});

app.post('/api/admin/clear-demo', requireAuth, requireRole('admin'), (req, res) => {
  const { include_linked_test_records = false, include_demo_users = false } = req.body || {};

  db.exec('BEGIN;');
  try {
    // 1. Delete demo tickets & visits first
    if (include_linked_test_records) {
      db.prepare(`
        UPDATE visits SET ticket_id = NULL
        WHERE is_demo = 1
           OR site_id IN (SELECT id FROM sites WHERE is_demo = 1)
           OR client_id IN (SELECT id FROM clients WHERE is_demo = 1)
           ${include_demo_users ? 'OR assigned_engineer_id IN (SELECT id FROM users WHERE is_demo = 1 AND id <> ?)' : ''}
      `).run(...(include_demo_users ? [req.user.id] : []));

      db.prepare(`
        DELETE FROM tickets
        WHERE is_demo = 1
           OR site_id IN (SELECT id FROM sites WHERE is_demo = 1)
           OR client_id IN (SELECT id FROM clients WHERE is_demo = 1)
      `).run();

      db.prepare(`
        DELETE FROM visits
        WHERE is_demo = 1
           OR site_id IN (SELECT id FROM sites WHERE is_demo = 1)
           OR client_id IN (SELECT id FROM clients WHERE is_demo = 1)
           ${include_demo_users ? 'OR assigned_engineer_id IN (SELECT id FROM users WHERE is_demo = 1 AND id <> ?)' : ''}
      `).run(...(include_demo_users ? [req.user.id] : []));
    } else {
      db.prepare('DELETE FROM hardware_inventory WHERE is_demo = 1').run();
      db.prepare('DELETE FROM software_licenses WHERE is_demo = 1').run();
      db.prepare('DELETE FROM projects WHERE is_demo = 1').run();
      db.prepare('DELETE FROM suppliers WHERE is_demo = 1').run();
      db.prepare('DELETE FROM visit_expenses WHERE is_demo = 1').run();
      db.prepare('DELETE FROM visit_cash_custody WHERE is_demo = 1').run();
      db.prepare('UPDATE visits SET ticket_id = NULL WHERE ticket_id IN (SELECT id FROM tickets WHERE is_demo = 1)').run();
      db.prepare('UPDATE tickets SET linked_visit_id = NULL WHERE linked_visit_id IN (SELECT id FROM visits WHERE is_demo = 1)').run();
      db.prepare('DELETE FROM tickets WHERE is_demo = 1').run();
      db.prepare('DELETE FROM visits WHERE is_demo = 1').run();
    }

    // 2. Delete unreferenced demo sites & clients
    const delSites = db.prepare(`
      DELETE FROM sites
      WHERE is_demo = 1
        AND id NOT IN (SELECT DISTINCT site_id FROM visits)
        AND id NOT IN (SELECT DISTINCT site_id FROM tickets)
        AND id NOT IN (SELECT DISTINCT site_id FROM projects WHERE site_id IS NOT NULL)
    `).run();

    const delClients = db.prepare(`
      DELETE FROM clients
      WHERE is_demo = 1
        AND id NOT IN (SELECT DISTINCT client_id FROM sites)
        AND id NOT IN (SELECT DISTINCT client_id FROM visits)
        AND id NOT IN (SELECT DISTINCT client_id FROM tickets)
        AND id NOT IN (SELECT DISTINCT client_id FROM projects)
    `).run();

    let deletedUsers = 0;
    if (include_demo_users) {
      const demoUserFilter = "SELECT id FROM users WHERE is_demo = 1 AND id <> ? AND LOWER(email) LIKE '%@fsms.io'";
      db.prepare(`UPDATE visits SET created_by = NULL WHERE created_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visits SET approved_by = NULL WHERE approved_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visit_reports SET submitted_by = NULL WHERE submitted_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visit_attachments SET uploaded_by = NULL WHERE uploaded_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visit_cash_custody SET submitted_by = NULL WHERE submitted_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visit_cash_custody SET reviewed_by = NULL WHERE reviewed_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visit_cash_custody SET reopened_by = NULL WHERE reopened_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visit_cash_custody SET settled_by = NULL WHERE settled_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visit_expenses SET created_by = NULL WHERE created_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE visit_expense_history SET actor_id = NULL WHERE actor_id IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE tickets SET created_by = NULL WHERE created_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE tickets SET assigned_by = NULL WHERE assigned_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE ticket_attachments SET uploaded_by = NULL WHERE uploaded_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE ticket_assignment_history SET assigned_by = NULL WHERE assigned_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE audit_logs SET actor_id = NULL WHERE actor_id IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE config_categories SET created_by = NULL WHERE created_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE config_options SET created_by = NULL WHERE created_by IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE projects SET project_manager_id = NULL WHERE project_manager_id IN (${demoUserFilter})`).run(req.user.id);
      db.prepare(`UPDATE import_jobs SET created_by = NULL WHERE created_by IN (${demoUserFilter})`).run(req.user.id);

      deletedUsers = db.prepare(`
        DELETE FROM users
        WHERE is_demo = 1 AND id <> ? AND LOWER(email) LIKE '%@fsms.io'
          AND id NOT IN (SELECT DISTINCT assigned_engineer_id FROM visits)
      `).run(req.user.id).changes;
    }

    const remainingDemoSites = db.prepare('SELECT COUNT(*) as c FROM sites WHERE is_demo = 1').get().c;
    const remainingDemoClients = db.prepare('SELECT COUNT(*) as c FROM clients WHERE is_demo = 1').get().c;

    if (remainingDemoSites === 0 && remainingDemoClients === 0) {
      db.prepare(`
        INSERT INTO system_settings (key, value, updated_by, updated_at)
        VALUES ('demo_cleared', 'true', ?, datetime('now'))
        ON CONFLICT(key) DO UPDATE SET value = 'true', updated_by = excluded.updated_by, updated_at = datetime('now')
      `).run(req.user.full_name || 'Admin');
    }

    db.exec('COMMIT;');

    logAudit(req.user, 'DEMO_DATA_CLEARED', 'system', 'demo', {
      include_linked_test_records,
      include_demo_users,
      deleted_sites: delSites.changes,
      deleted_clients: delClients.changes,
      deleted_users: deletedUsers,
      remaining_demo_sites: remainingDemoSites,
      remaining_demo_clients: remainingDemoClients,
    });

    res.json({
      ok: true,
      deleted_sites: delSites.changes,
      deleted_clients: delClients.changes,
      deleted_users: deletedUsers,
      remaining_demo_sites: remainingDemoSites,
      remaining_demo_clients: remainingDemoClients,
      requires_force: remainingDemoSites > 0 || remainingDemoClients > 0,
    });
  } catch (err) {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: err.message || 'Failed to clear demo data' });
  }
});

// ================= PROJECTS, SUPPLIERS, HARDWARE INVENTORY & SOFTWARE LICENSES =================
app.get('/api/projects', requireAuth, (_req, res) => {
  const rows = db.prepare(`
    SELECT p.*, c.name as client_name, s.name as site_name, u.full_name as manager_name
    FROM projects p
    JOIN clients c ON p.client_id = c.id
    LEFT JOIN sites s ON p.site_id = s.id
    LEFT JOIN users u ON p.project_manager_id = u.id
    ORDER BY p.created_at DESC
  `).all();
  res.json(rows.map((r) => ({ ...r, is_demo: Boolean(r.is_demo) })));
});

app.post('/api/projects', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { reference_number, name, client_id, site_id, project_manager_id, service_type, status, start_date, end_date, budget, description } = req.body || {};
  if (!name?.trim() || !client_id) return res.status(400).json({ error: 'Project name and client are required.' });
  const ref = (reference_number || nextReferenceNumber('projects', 'PRJ', 101)).trim();
  if (db.prepare('SELECT id FROM projects WHERE LOWER(reference_number) = LOWER(?)').get(ref)) {
    return res.status(409).json({ error: 'Project reference number already exists.' });
  }
  const id = `prj-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO projects (id, reference_number, name, client_id, site_id, project_manager_id, service_type, status, start_date, end_date, budget, description, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(id, ref, name.trim(), client_id, site_id || null, project_manager_id || null, service_type || 'SW and HW', status || 'Active', start_date || '', end_date || '', Number(budget || 0), description || '');
  logAudit(req.user, 'PROJECT_CREATED', 'project', id, { reference_number: ref, name: name.trim() });
  const created = db.prepare(`
    SELECT p.*, c.name as client_name, s.name as site_name, u.full_name as manager_name
    FROM projects p JOIN clients c ON p.client_id = c.id LEFT JOIN sites s ON p.site_id = s.id LEFT JOIN users u ON p.project_manager_id = u.id
    WHERE p.id = ?
  `).get(id);
  res.status(201).json({ ...created, is_demo: Boolean(created.is_demo) });
});

app.patch('/api/projects/:id', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Project not found' });
  const { name, client_id, site_id, project_manager_id, service_type, status, start_date, end_date, budget, description } = req.body || {};
  db.prepare(`
    UPDATE projects SET name=?, client_id=?, site_id=?, project_manager_id=?, service_type=?, status=?, start_date=?, end_date=?, budget=?, description=?, updated_at=datetime('now')
    WHERE id=?
  `).run(
    name ?? ex.name, client_id ?? ex.client_id, site_id !== undefined ? (site_id || null) : ex.site_id,
    project_manager_id !== undefined ? (project_manager_id || null) : ex.project_manager_id,
    service_type ?? ex.service_type, status ?? ex.status, start_date ?? ex.start_date, end_date ?? ex.end_date,
    budget !== undefined ? Number(budget || 0) : ex.budget, description ?? ex.description, id
  );
  logAudit(req.user, 'PROJECT_UPDATED', 'project', id, { status: status ?? ex.status });
  const updated = db.prepare(`
    SELECT p.*, c.name as client_name, s.name as site_name, u.full_name as manager_name
    FROM projects p JOIN clients c ON p.client_id = c.id LEFT JOIN sites s ON p.site_id = s.id LEFT JOIN users u ON p.project_manager_id = u.id
    WHERE p.id = ?
  `).get(id);
  res.json({ ...updated, is_demo: Boolean(updated.is_demo) });
});

app.delete('/api/projects/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Project not found' });
  db.prepare('UPDATE visits SET project_id = NULL WHERE project_id = ?').run(id);
  db.prepare('UPDATE tickets SET project_id = NULL WHERE project_id = ?').run(id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  logAudit(req.user, 'PROJECT_DELETED', 'project', id, { reference_number: ex.reference_number, name: ex.name });
  res.json({ ok: true, id });
});

app.get('/api/suppliers', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM suppliers ORDER BY name ASC').all();
  res.json(rows.map((r) => ({ ...r, is_demo: Boolean(r.is_demo) })));
});

app.post('/api/suppliers', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { supplier_code, name, category, contact_person, phone, email, address, country, status, notes } = req.body || {};
  if (!name?.trim()) return res.status(400).json({ error: 'Supplier name is required.' });
  const id = `sup-${crypto.randomUUID().slice(0, 8)}`;
  const code = (supplier_code || `SUP-${id.slice(4, 8).toUpperCase()}`).trim();
  if (db.prepare('SELECT id FROM suppliers WHERE LOWER(supplier_code) = LOWER(?)').get(code)) {
    return res.status(409).json({ error: 'Supplier code already exists.' });
  }
  db.prepare(`
    INSERT INTO suppliers (id, supplier_code, name, category, contact_person, phone, email, address, country, status, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(id, code, name.trim(), category || 'Hardware & Peripherals', contact_person || '', phone || '', email || '', address || '', country || '', status || 'Active', notes || '');
  logAudit(req.user, 'SUPPLIER_CREATED', 'supplier', id, { supplier_code: code, name: name.trim() });
  const created = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  res.status(201).json({ ...created, is_demo: Boolean(created.is_demo) });
});

app.patch('/api/suppliers/:id', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Supplier not found' });
  const { name, category, contact_person, phone, email, address, country, status, notes } = req.body || {};
  db.prepare(`
    UPDATE suppliers SET name=?, category=?, contact_person=?, phone=?, email=?, address=?, country=?, status=?, notes=?, updated_at=datetime('now')
    WHERE id=?
  `).run(name ?? ex.name, category ?? ex.category, contact_person ?? ex.contact_person, phone ?? ex.phone, email ?? ex.email, address ?? ex.address, country ?? ex.country, status ?? ex.status, notes ?? ex.notes, id);
  const updated = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  res.json({ ...updated, is_demo: Boolean(updated.is_demo) });
});

app.delete('/api/suppliers/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Supplier not found' });
  db.prepare('DELETE FROM suppliers WHERE id = ?').run(id);
  logAudit(req.user, 'SUPPLIER_DELETED', 'supplier', id, { supplier_code: ex.supplier_code, name: ex.name });
  res.json({ ok: true, id });
});

app.get('/api/hardware-inventory', requireAuth, (_req, res) => {
  const rows = db.prepare(`
    SELECT h.*, sup.name as supplier_name, c.name as client_name, s.name as site_name
    FROM hardware_inventory h
    LEFT JOIN suppliers sup ON h.supplier_id = sup.id
    LEFT JOIN clients c ON h.client_id = c.id
    LEFT JOIN sites s ON h.site_id = s.id
    ORDER BY h.asset_tag ASC
  `).all();
  res.json(rows.map((r) => ({ ...r, is_demo: Boolean(r.is_demo) })));
});

app.post('/api/hardware-inventory', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { asset_tag, serial_number, name, equipment_type, manufacturer, model, supplier_id, client_id, site_id, status, purchase_date, warranty_expiry, unit_cost, notes } = req.body || {};
  if (!asset_tag?.trim() || !name?.trim()) return res.status(400).json({ error: 'Asset tag and equipment name are required.' });
  if (db.prepare('SELECT id FROM hardware_inventory WHERE LOWER(asset_tag) = LOWER(?)').get(asset_tag.trim())) {
    return res.status(409).json({ error: 'Asset tag already exists.' });
  }
  const id = `hw-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO hardware_inventory (id, asset_tag, serial_number, name, equipment_type, manufacturer, model, supplier_id, client_id, site_id, status, purchase_date, warranty_expiry, unit_cost, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(id, asset_tag.trim(), serial_number || '', name.trim(), equipment_type || 'Rack Server', manufacturer || '', model || '', supplier_id || null, client_id || null, site_id || null, status || 'In Stock', purchase_date || '', warranty_expiry || '', Number(unit_cost || 0), notes || '');
  logAudit(req.user, 'HARDWARE_ASSET_CREATED', 'hardware_inventory', id, { asset_tag: asset_tag.trim(), name: name.trim() });
  const created = db.prepare(`
    SELECT h.*, sup.name as supplier_name, c.name as client_name, s.name as site_name
    FROM hardware_inventory h LEFT JOIN suppliers sup ON h.supplier_id = sup.id LEFT JOIN clients c ON h.client_id = c.id LEFT JOIN sites s ON h.site_id = s.id WHERE h.id = ?
  `).get(id);
  res.status(201).json({ ...created, is_demo: Boolean(created.is_demo) });
});

app.patch('/api/hardware-inventory/:id', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM hardware_inventory WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Hardware item not found' });
  const { serial_number, name, equipment_type, manufacturer, model, supplier_id, client_id, site_id, status, purchase_date, warranty_expiry, unit_cost, notes } = req.body || {};
  db.prepare(`
    UPDATE hardware_inventory SET serial_number=?, name=?, equipment_type=?, manufacturer=?, model=?, supplier_id=?, client_id=?, site_id=?, status=?, purchase_date=?, warranty_expiry=?, unit_cost=?, notes=?, updated_at=datetime('now')
    WHERE id=?
  `).run(
    serial_number ?? ex.serial_number, name ?? ex.name, equipment_type ?? ex.equipment_type, manufacturer ?? ex.manufacturer, model ?? ex.model,
    supplier_id !== undefined ? (supplier_id || null) : ex.supplier_id, client_id !== undefined ? (client_id || null) : ex.client_id, site_id !== undefined ? (site_id || null) : ex.site_id,
    status ?? ex.status, purchase_date ?? ex.purchase_date, warranty_expiry ?? ex.warranty_expiry, unit_cost !== undefined ? Number(unit_cost || 0) : ex.unit_cost, notes ?? ex.notes, id
  );
  const updated = db.prepare(`
    SELECT h.*, sup.name as supplier_name, c.name as client_name, s.name as site_name
    FROM hardware_inventory h LEFT JOIN suppliers sup ON h.supplier_id = sup.id LEFT JOIN clients c ON h.client_id = c.id LEFT JOIN sites s ON h.site_id = s.id WHERE h.id = ?
  `).get(id);
  res.json({ ...updated, is_demo: Boolean(updated.is_demo) });
});

app.delete('/api/hardware-inventory/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM hardware_inventory WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Hardware item not found' });
  db.prepare('DELETE FROM hardware_inventory WHERE id = ?').run(id);
  logAudit(req.user, 'HARDWARE_ASSET_DELETED', 'hardware_inventory', id, { asset_tag: ex.asset_tag, name: ex.name });
  res.json({ ok: true, id });
});

app.get('/api/software-licenses', requireAuth, (_req, res) => {
  const rows = db.prepare(`
    SELECT l.*, sup.name as supplier_name, c.name as client_name, s.name as site_name
    FROM software_licenses l
    LEFT JOIN suppliers sup ON l.supplier_id = sup.id
    LEFT JOIN clients c ON l.client_id = c.id
    LEFT JOIN sites s ON l.site_id = s.id
    ORDER BY l.product_name ASC
  `).all();
  res.json(rows.map((r) => ({ ...r, is_demo: Boolean(r.is_demo) })));
});

app.post('/api/software-licenses', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { license_key, product_name, vendor, supplier_id, client_id, site_id, license_type, seats_total, seats_used, status, purchase_date, expiry_date, annual_cost, notes } = req.body || {};
  if (!license_key?.trim() || !product_name?.trim()) return res.status(400).json({ error: 'License key and product name are required.' });
  if (db.prepare('SELECT id FROM software_licenses WHERE LOWER(license_key) = LOWER(?)').get(license_key.trim())) {
    return res.status(409).json({ error: 'License key already exists.' });
  }
  const id = `lic-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO software_licenses (id, license_key, product_name, vendor, supplier_id, client_id, site_id, license_type, seats_total, seats_used, status, purchase_date, expiry_date, annual_cost, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(id, license_key.trim(), product_name.trim(), vendor || '', supplier_id || null, client_id || null, site_id || null, license_type || 'Subscription', Number(seats_total || 1), Number(seats_used || 0), status || 'Active', purchase_date || '', expiry_date || '', Number(annual_cost || 0), notes || '');
  logAudit(req.user, 'SOFTWARE_LICENSE_CREATED', 'software_license', id, { license_key: license_key.trim(), product_name: product_name.trim() });
  const created = db.prepare(`
    SELECT l.*, sup.name as supplier_name, c.name as client_name, s.name as site_name
    FROM software_licenses l LEFT JOIN suppliers sup ON l.supplier_id = sup.id LEFT JOIN clients c ON l.client_id = c.id LEFT JOIN sites s ON l.site_id = s.id WHERE l.id = ?
  `).get(id);
  res.status(201).json({ ...created, is_demo: Boolean(created.is_demo) });
});

app.patch('/api/software-licenses/:id', requireAuth, requireRole('admin', 'manager'), (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM software_licenses WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Software license not found' });
  const { product_name, vendor, supplier_id, client_id, site_id, license_type, seats_total, seats_used, status, purchase_date, expiry_date, annual_cost, notes } = req.body || {};
  db.prepare(`
    UPDATE software_licenses SET product_name=?, vendor=?, supplier_id=?, client_id=?, site_id=?, license_type=?, seats_total=?, seats_used=?, status=?, purchase_date=?, expiry_date=?, annual_cost=?, notes=?, updated_at=datetime('now')
    WHERE id=?
  `).run(
    product_name ?? ex.product_name, vendor ?? ex.vendor,
    supplier_id !== undefined ? (supplier_id || null) : ex.supplier_id, client_id !== undefined ? (client_id || null) : ex.client_id, site_id !== undefined ? (site_id || null) : ex.site_id,
    license_type ?? ex.license_type, seats_total !== undefined ? Number(seats_total || 1) : ex.seats_total, seats_used !== undefined ? Number(seats_used || 0) : ex.seats_used,
    status ?? ex.status, purchase_date ?? ex.purchase_date, expiry_date ?? ex.expiry_date, annual_cost !== undefined ? Number(annual_cost || 0) : ex.annual_cost, notes ?? ex.notes, id
  );
  const updated = db.prepare(`
    SELECT l.*, sup.name as supplier_name, c.name as client_name, s.name as site_name
    FROM software_licenses l LEFT JOIN suppliers sup ON l.supplier_id = sup.id LEFT JOIN clients c ON l.client_id = c.id LEFT JOIN sites s ON l.site_id = s.id WHERE l.id = ?
  `).get(id);
  res.json({ ...updated, is_demo: Boolean(updated.is_demo) });
});

app.delete('/api/software-licenses/:id', requireAuth, requireRole('admin'), (req, res) => {
  const { id } = req.params;
  const ex = db.prepare('SELECT * FROM software_licenses WHERE id = ?').get(id);
  if (!ex) return res.status(404).json({ error: 'Software license not found' });
  db.prepare('DELETE FROM software_licenses WHERE id = ?').run(id);
  logAudit(req.user, 'SOFTWARE_LICENSE_DELETED', 'software_license', id, { license_key: ex.license_key, product_name: ex.product_name });
  res.json({ ok: true, id });
});

// ================= BULK DATA IMPORT & EXPORT =================
app.get('/api/import/modules', requireAuth, (req, res) => {
  res.json(getPublicModuleMetadata(req.user));
});

app.get('/api/import/:module/template', requireAuth, (req, res) => {
  const mod = getModuleDef(req.params.module);
  if (!mod) return res.status(404).json({ error: 'Import module not found' });
  if (!canUserImportModule(req.user, mod) && !canUserExportModule(req.user, mod)) {
    return res.status(403).json({ error: 'Insufficient permissions to download this template' });
  }
  const buffer = buildTemplateWorkbookBuffer(mod.key);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="SmartField_${mod.key}_Template.xlsx"`);
  res.send(buffer);
});

app.post('/api/import/:module/parse', requireAuth, uploadMemory.single('file'), (req, res) => {
  const mod = getModuleDef(req.params.module);
  if (!mod) return res.status(404).json({ error: 'Import module not found' });
  if (!canUserImportModule(req.user, mod)) {
    return res.status(403).json({ error: `Role "${req.user.role}" is not authorized to import ${mod.label}.` });
  }
  if (!req.file) return res.status(400).json({ error: 'Please upload an .xlsx, .xls, or .csv file.' });

  try {
    const parsed = parseUploadedSpreadsheet(req.file.buffer, req.file.originalname);
    const autoMapping = autoMapColumns(parsed.headers, mod.fields);
    res.json({
      uploadToken: parsed.uploadToken,
      fileName: parsed.fileName,
      fileFormat: parsed.fileFormat,
      fileSize: req.file.size,
      headers: parsed.headers,
      totalRows: parsed.rows.length,
      sampleRows: parsed.rows.slice(0, 5),
      autoMapping,
      fields: mod.fields.map((f) => ({
        key: f.key,
        label: f.label,
        required: f.required,
        type: f.type,
        description: f.description,
      })),
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to parse spreadsheet' });
  }
});

app.post('/api/import/:module/validate', requireAuth, (req, res) => {
  const mod = getModuleDef(req.params.module);
  if (!mod) return res.status(404).json({ error: 'Import module not found' });
  if (!canUserImportModule(req.user, mod)) {
    return res.status(403).json({ error: `Insufficient permissions to import ${mod.label}.` });
  }
  const { uploadToken, rows: directRows, mapping = {}, duplicateMode = 'skip' } = req.body || {};
  const cached = uploadToken ? getCachedUpload(uploadToken) : null;
  const rows = cached ? cached.rows : Array.isArray(directRows) ? directRows.map((r, i) => (r.raw ? r : { rowNumber: i + 2, raw: r })) : null;
  if (!rows) return res.status(400).json({ error: 'Upload session expired or missing rows. Please re-upload your file.' });

  try {
    const result = validateImportRows(mod.key, rows, mapping, duplicateMode);
    res.json({
      module: result.module,
      duplicateMode: result.duplicateMode,
      summary: result.summary,
      validationErrors: result.validationErrors.slice(0, 500),
      previewRows: result.previewRows,
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Validation failed' });
  }
});

app.post('/api/import/:module/execute', requireAuth, async (req, res) => {
  const mod = getModuleDef(req.params.module);
  if (!mod) return res.status(404).json({ error: 'Import module not found' });
  if (!canUserImportModule(req.user, mod)) {
    return res.status(403).json({ error: `Insufficient permissions to import ${mod.label}.` });
  }
  const { uploadToken, rows: directRows, fileName, fileFormat, mapping = {}, duplicateMode = 'skip', idempotencyKey } = req.body || {};
  const cached = uploadToken ? getCachedUpload(uploadToken) : null;
  const rows = cached ? cached.rows : Array.isArray(directRows) ? directRows.map((r, i) => (r.raw ? r : { rowNumber: i + 2, raw: r })) : null;
  if (!rows) return res.status(400).json({ error: 'Upload session expired or missing rows. Please re-upload your file.' });

  try {
    const result = await startImportJob({
      moduleKey: mod.key,
      rows,
      fileName: cached?.fileName || fileName || 'import.xlsx',
      fileFormat: cached?.fileFormat || fileFormat || 'xlsx',
      mapping,
      duplicateMode,
      idempotencyKey,
      user: req.user,
      onAudit: (details) => logAudit(req.user, 'BULK_IMPORT_EXECUTED', 'import_job', details.jobId, details),
    });
    res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Import execution failed' });
  }
});

app.get('/api/import/jobs', requireAuth, requireRole('admin', 'manager', 'call_center'), (req, res) => {
  let sql = 'SELECT * FROM import_jobs';
  const params = [];
  if (req.user.role === 'call_center') {
    sql += ' WHERE created_by = ?';
    params.push(req.user.id);
  }
  sql += ' ORDER BY created_at DESC LIMIT 100';
  const rows = db.prepare(sql).all(...params);
  res.json(rows.map((r) => {
    const f = formatJobRow(r);
    return { ...f, error_count: f.error_rows?.length || 0, error_rows: (f.error_rows || []).slice(0, 25) };
  }));
});

app.get('/api/import/jobs/:jobId', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM import_jobs WHERE id = ?').get(req.params.jobId);
  if (!row) return res.status(404).json({ error: 'Import job not found' });
  if (req.user.role !== 'admin' && req.user.role !== 'manager' && row.created_by !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  res.json(formatJobRow(row));
});

app.get('/api/import/jobs/:jobId/failed-excel', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM import_jobs WHERE id = ?').get(req.params.jobId);
  if (!row) return res.status(404).json({ error: 'Import job not found' });
  if (req.user.role !== 'admin' && req.user.role !== 'manager' && row.created_by !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const buffer = buildFailedRowsWorkbookBuffer(req.params.jobId);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Failed_Records_${row.module_key}_${row.id}.xlsx"`);
  res.send(buffer);
});

app.post('/api/export/:module', requireAuth, (req, res) => {
  const mod = getModuleDef(req.params.module);
  if (!mod) return res.status(404).json({ error: 'Export module not found' });
  if (!canUserExportModule(req.user, mod)) {
    return res.status(403).json({ error: `Role "${req.user.role}" is not authorized to export ${mod.label}.` });
  }
  const { filters = {}, columns = [], format = 'xlsx' } = req.body || {};
  try {
    const file = buildExportFile({
      moduleKey: mod.key,
      user: req.user,
      filters,
      selectedColumns: columns,
      format: format === 'csv' ? 'csv' : 'xlsx',
    });
    logAudit(req.user, 'BULK_DATA_EXPORTED', mod.key, 'export', { format: file.extension, rowCount: file.rowCount, filtered: Object.keys(filters).length > 0 });
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="SmartField_${mod.key}_${new Date().toISOString().slice(0, 10)}.${file.extension}"`);
    res.send(file.buffer);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Export failed' });
  }
});

// Serve built React frontend (dist/) in production deployments
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`SmartField FSMS server listening on http://localhost:${PORT}`);
});

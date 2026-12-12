import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { DynamicSelect } from '../ui/DynamicSelect';
import type { ServiceType, VisitPriority } from '../../types';
import { X, Upload, Paperclip } from 'lucide-react';

interface TicketFormModalProps {
  onClose: () => void;
}

export const TicketFormModal: React.FC<TicketFormModalProps> = ({ onClose }) => {
  const { clients, getCategoryOptions, getDefaultOptionName, refreshAll, showToast } = useAuth();

  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const selectedClient = clients.find((c) => c.id === clientId);
  const sites = selectedClient?.sites || [];

  const [siteId, setSiteId] = useState(sites[0]?.id || '');
  const initialSite = sites[0];

  const [contactPerson, setContactPerson] = useState(initialSite?.contact_person || '');
  const [contactPhone, setContactPhone] = useState(initialSite?.contact_phone || '');
  const [serviceType, setServiceType] = useState<ServiceType>(
    getDefaultOptionName('service_type', 'SW and HW') as ServiceType
  );
  const [issueCategory, setIssueCategory] = useState(
    getDefaultOptionName('ticket_category', 'Software Bug / Patch')
  );
  const [issueType, setIssueType] = useState(
    getDefaultOptionName('issue_type', 'Incident')
  );
  const [issueSource, setIssueSource] = useState(
    getDefaultOptionName('issue_source', 'Phone Call')
  );
  const [issueDescription, setIssueDescription] = useState('');
  const [priority, setPriority] = useState<VisitPriority>(
    getDefaultOptionName('ticket_priority', 'Medium') as VisitPriority
  );
  const serviceOptions = getCategoryOptions('service_type');
  const [requestedDate, setRequestedDate] = useState(new Date().toISOString().slice(0, 10));
  const [preferredTime, setPreferredTime] = useState('14:00');
  const [preferredEndTime, setPreferredEndTime] = useState('16:00');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleClientChange = (newClientId: string) => {
    setClientId(newClientId);
    const firstSite = clients.find((c) => c.id === newClientId)?.sites[0];
    setSiteId(firstSite?.id || '');
    if (firstSite) {
      setContactPerson(firstSite.contact_person);
      setContactPhone(firstSite.contact_phone);
    }
  };

  const handleSiteChange = (newSiteId: string) => {
    setSiteId(newSiteId);
    const site = sites.find((s) => s.id === newSiteId);
    if (site) {
      setContactPerson(site.contact_person);
      setContactPhone(site.contact_phone);
    }
  };

  const handleStartTimeChange = (t: string) => {
    setPreferredTime(t);
    const [hh, mm] = t.split(':').map(Number);
    if (!Number.isNaN(hh)) {
      const endH = Math.min(22, hh + 2);
      setPreferredEndTime(`${String(endH).padStart(2, '0')}:${String(mm || 0).padStart(2, '0')}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!clientId || !siteId || !issueDescription.trim()) {
      setError('Client, site, and issue description are required.');
      return;
    }
    setSaving(true);
    try {
      const created = await api.createTicket({
        client_id: clientId,
        site_id: siteId,
        contact_person: contactPerson.trim(),
        contact_phone: contactPhone.trim(),
        service_type: serviceType,
        issue_category: issueCategory,
        issue_type: issueType,
        issue_source: issueSource,
        issue_description: issueDescription.trim(),
        priority,
        requested_visit_date: requestedDate,
        preferred_visit_time: preferredTime,
        preferred_end_time: preferredEndTime,
        additional_notes: additionalNotes.trim(),
      });
      if (files.length > 0) {
        await api.uploadTicketAttachments(created.id, files);
      }
      await refreshAll();
      showToast(`Ticket ${created.reference_number} submitted (Waiting for Assignment)`);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create ticket');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-lg">Create Technical Support Ticket</h2>
            <p className="text-xs text-slate-500">
              Submitted tickets enter &ldquo;Waiting for Assignment&rdquo; and immediately notify the Field Service Head.
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Client *</label>
              <select
                value={clientId}
                onChange={(e) => handleClientChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Site / Branch *</label>
              <select
                value={siteId}
                onChange={(e) => handleSiteChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.supported_services})</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Contact Person *</label>
              <input
                type="text"
                required
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Contact Phone Number *</label>
              <input
                type="text"
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Service Type *</label>
              <div className="grid grid-cols-3 gap-2">
                {serviceOptions.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setServiceType(st.name as ServiceType)}
                    className={`py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      serviceType === st.name
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {st.name === 'Both' ? 'SW and HW' : st.name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Ticket Category *</label>
              <DynamicSelect categoryCode="ticket_category" value={issueCategory} onChange={setIssueCategory} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Issue Type</label>
              <DynamicSelect categoryCode="issue_type" value={issueType} onChange={setIssueType} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Issue Source</label>
              <DynamicSelect categoryCode="issue_source" value={issueSource} onChange={setIssueSource} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Issue Description *</label>
            <textarea
              rows={3}
              required
              value={issueDescription}
              onChange={(e) => setIssueDescription(e.target.value)}
              placeholder="Describe the customer's reported technical issue, error messages, and affected systems..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Priority</label>
              <DynamicSelect
                categoryCode="ticket_priority"
                value={priority}
                onChange={(val) => setPriority(val as VisitPriority)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Requested Date *</label>
              <input
                type="date"
                required
                value={requestedDate}
                onChange={(e) => setRequestedDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Preferred Start *</label>
              <input
                type="time"
                required
                value={preferredTime}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Preferred End *</label>
              <input
                type="time"
                required
                value={preferredEndTime}
                onChange={(e) => setPreferredEndTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Additional Notes</label>
            <input
              type="text"
              value={additionalNotes}
              onChange={(e) => setAdditionalNotes(e.target.value)}
              placeholder="Site access rules, SLA urgency, or customer preferences..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Attachments (optional)</label>
            <label className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 cursor-pointer text-xs text-slate-600 dark:text-slate-300">
              <Upload className="w-4 h-4 text-blue-600" />
              <span>{files.length ? `${files.length} file(s) selected` : 'Attach screenshots, logs, or PDFs'}</span>
              <input
                type="file"
                multiple
                onChange={(e) => setFiles(e.target.files ? Array.from(e.target.files) : [])}
                className="hidden"
              />
            </label>
            {files.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {files.map((f, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px]">
                    <Paperclip className="w-3 h-3" /> {f.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border text-sm font-medium cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Submitting...' : 'Submit Ticket'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

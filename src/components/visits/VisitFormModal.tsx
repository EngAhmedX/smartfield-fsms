import React, { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { DynamicSelect } from '../ui/DynamicSelect';
import type { ServiceType, Visit, VisitPriority, VisitStatus } from '../../types';
import { X } from 'lucide-react';

interface VisitFormModalProps {
  visit?: Visit | null;
  onClose: () => void;
}

export const VisitFormModal: React.FC<VisitFormModalProps> = ({ visit, onClose }) => {
  const { clients, users, getCategoryOptions, getDefaultOptionName, refreshAll, showToast } = useAuth();
  const engineers = useMemo(() => users.filter((u) => u.role === 'engineer' && u.is_active), [users]);

  const [clientId, setClientId] = useState(visit?.client_id || clients[0]?.id || '');
  const selectedClient = clients.find((c) => c.id === clientId);
  const sites = selectedClient?.sites || [];

  const [siteId, setSiteId] = useState(visit?.site_id || sites[0]?.id || '');
  const selectedSite = sites.find((s) => s.id === siteId);

  const [engineerId, setEngineerId] = useState(visit?.assigned_engineer_id || engineers[0]?.id || '');
  const [visitDate, setVisitDate] = useState(visit?.visit_date || new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState(visit?.scheduled_start_time || '09:00');
  const [endTime, setEndTime] = useState(visit?.scheduled_end_time || '11:00');
  const [serviceType, setServiceType] = useState<ServiceType>(
    (visit?.service_type === 'Both' ? 'SW and HW' : visit?.service_type || getDefaultOptionName('service_type', 'SW and HW')) as ServiceType
  );
  const [visitCategory, setVisitCategory] = useState(
    visit?.visit_category || getDefaultOptionName('visit_category', 'Technical Issue')
  );
  const [visitType, setVisitType] = useState(
    visit?.visit_type || getDefaultOptionName('visit_type', 'On-Site Visit')
  );
  const [visitReason, setVisitReason] = useState(
    visit?.visit_reason || getDefaultOptionName('visit_reason', 'Customer Support Request')
  );
  const [purpose, setPurpose] = useState(visit?.purpose || '');
  const [description, setDescription] = useState(visit?.description || '');
  const [priority, setPriority] = useState<VisitPriority>(
    (visit?.priority || getDefaultOptionName('visit_priority', 'Medium')) as VisitPriority
  );
  const [status, setStatus] = useState<VisitStatus>(
    (visit?.status || getDefaultOptionName('visit_status', 'Assigned')) as VisitStatus
  );
  const serviceOptions = getCategoryOptions('service_type', visit?.service_type);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleClientChange = (newClientId: string) => {
    setClientId(newClientId);
    const firstSite = clients.find((c) => c.id === newClientId)?.sites[0];
    setSiteId(firstSite?.id || '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!clientId || !siteId || !engineerId || !purpose.trim()) {
      setError('Client, site, assigned engineer, and purpose are required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        client_id: clientId,
        site_id: siteId,
        assigned_engineer_id: engineerId,
        visit_date: visitDate,
        scheduled_start_time: startTime,
        scheduled_end_time: endTime,
        service_type: serviceType,
        visit_category: visitCategory,
        visit_type: visitType,
        visit_reason: visitReason,
        purpose: purpose.trim(),
        description: description.trim(),
        priority,
        status,
      };
      if (visit) {
        await api.updateVisit(visit.id, payload);
        showToast(`Updated ${visit.reference_number}`);
      } else {
        const created = await api.createVisit(payload);
        showToast(`Created ${created.reference_number}`);
      }
      await refreshAll();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save visit');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-lg">{visit ? `Edit ${visit.reference_number}` : 'Schedule New Field Visit'}</h2>
            <p className="text-xs text-slate-500">Assign client site, engineer, and mandatory service type</p>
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
                onChange={(e) => setSiteId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.supported_services})</option>
                ))}
              </select>
            </div>
          </div>

          {selectedSite && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap justify-between gap-2">
              <span><strong>Address:</strong> {selectedSite.address}</span>
              <span><strong>Contact:</strong> {selectedSite.contact_person} ({selectedSite.contact_phone})</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Assigned Engineer *</label>
              <select
                value={engineerId}
                onChange={(e) => setEngineerId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              >
                {engineers.map((eng) => (
                  <option key={eng.id} value={eng.id}>{eng.full_name} ({eng.specialization})</option>
                ))}
              </select>
            </div>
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Visit Date *</label>
              <input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Start Time *</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">End Time *</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Visit Category</label>
              <DynamicSelect categoryCode="visit_category" value={visitCategory} onChange={setVisitCategory} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Visit Type</label>
              <DynamicSelect categoryCode="visit_type" value={visitType} onChange={setVisitType} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Visit Reason</label>
              <DynamicSelect categoryCode="visit_reason" value={visitReason} onChange={setVisitReason} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Priority</label>
              <DynamicSelect
                categoryCode="visit_priority"
                value={priority}
                onChange={(val) => setPriority(val as VisitPriority)}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Initial Status</label>
              <DynamicSelect
                categoryCode="visit_status"
                value={status}
                onChange={(val) => setStatus(val as VisitStatus)}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Visit Purpose *</label>
            <input
              type="text"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g., CoreLedger v4.2 Patch & Switch Upgrade"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Visit Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detailed scope, prerequisites, and site access instructions..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : visit ? 'Save Changes' : 'Create Visit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

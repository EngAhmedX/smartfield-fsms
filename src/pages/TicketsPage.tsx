import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { DemoBadge, PriorityBadge, ServiceTypeBadge, TicketStatusBadge } from '../components/ui/Badges';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import { TicketFormModal } from '../components/tickets/TicketFormModal';
import { AssignTicketModal } from '../components/tickets/AssignTicketModal';
import { BulkImportModal } from '../components/import-export/BulkImportModal';
import { BulkExportModal } from '../components/import-export/BulkExportModal';
import type { ServiceType, Ticket, TicketStatus, VisitPriority } from '../types';
import {
  Plus, Search, UserPlus, Eye, X, Clock, MapPin, Phone, Link2, History, Paperclip, Upload, Download, Trash2,
} from 'lucide-react';

export const TicketsPage: React.FC<{ onOpenVisit?: (visitId: string) => void }> = ({ onOpenVisit }) => {
  const { tickets, user, refreshAll, showToast, tx } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | TicketStatus>('');
  const [serviceFilter, setServiceFilter] = useState<'' | ServiceType>('');
  const [priorityFilter, setPriorityFilter] = useState<'' | VisitPriority>('');

  const [showCreate, setShowCreate] = useState(false);
  const [assigningTicket, setAssigningTicket] = useState<Ticket | null>(null);
  const [inspectTicketId, setInspectTicketId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);

  const inspectTicket = useMemo(
    () => tickets.find((t) => t.id === inspectTicketId) || null,
    [tickets, inspectTicketId]
  );

  const canCreate = user?.role === 'call_center' || user?.role === 'admin' || user?.role === 'manager';
  const canAssign = user?.role === 'admin' || user?.role === 'manager';
  const isAdmin = user?.role === 'admin';

  const handleDeleteTicket = async (t: Ticket) => {
    if (!confirm(`Permanently delete ticket ${t.reference_number} (${t.client_name})?`)) return;
    try {
      await api.deleteTicket(t.id);
      if (inspectTicketId === t.id) setInspectTicketId(null);
      await refreshAll();
      showToast(`Ticket ${t.reference_number} deleted`, 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const stats = useMemo(() => ({
    waiting: tickets.filter((t) => t.status === 'Waiting for Assignment' || t.status === 'New').length,
    assigned: tickets.filter((t) => t.status === 'Assigned' || t.status === 'Scheduled').length,
    active: tickets.filter((t) => t.status === 'On the Way' || t.status === 'In Progress').length,
    resolved: tickets.filter((t) => t.status === 'Resolved').length,
    pending: tickets.filter((t) => t.status === 'Pending').length,
  }), [tickets]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return tickets.filter((t) => {
      if (statusFilter && t.status !== statusFilter) return false;
      if (serviceFilter && t.service_type !== serviceFilter) return false;
      if (priorityFilter && t.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${t.reference_number} ${t.client_name} ${t.site_name} ${t.issue_category} ${t.issue_description} ${t.linked_visit?.engineer_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, search, statusFilter, serviceFilter, priorityFilter]);

  const handleCancelTicket = async (t: Ticket) => {
    if (!confirm(`Cancel ticket ${t.reference_number}?`)) return;
    try {
      await api.updateTicket(t.id, { status: 'Cancelled' });
      await refreshAll();
      showToast(`Ticket ${t.reference_number} cancelled`, 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">
            {user?.role === 'call_center'
              ? tx('Call Center Ticket Management', 'إدارة تذاكر مركز الاتصال')
              : tx('Support Tickets & Field Service Dispatch', 'تذاكر الدعم الفني وتوزيع المهام الميدانية')}
          </h2>
          <p className="text-xs text-slate-500">
            {tx(
              'Intake customer support tickets, evaluate engineer availability & proximity, and track linked field visits.',
              'استقبال تذاكر دعم العملاء وتقييم توفر المهندسين والمسافة ومتابعة الزيارات المرتبطة.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <>
              <button
                onClick={() => setShowImport(true)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600" /> {tx('Import', 'استيراد')}
              </button>
              <button
                onClick={() => setShowExport(true)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" /> {tx('Export', 'تصدير')}
              </button>
              <button
                onClick={() => setShowCreate(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" /> {tx('New Support Ticket', 'تذكرة دعم جديدة')}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Queue Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: tx('Waiting for Assignment', 'بانتظار التعيين'), value: stats.waiting, color: 'text-amber-600 border-amber-200 dark:border-amber-800' },
          { label: tx('Assigned / Scheduled', 'معينة / مجدولة'), value: stats.assigned, color: 'text-indigo-600 border-indigo-200 dark:border-indigo-800' },
          { label: tx('Active On-Site', 'قيد التنفيذ بالموقع'), value: stats.active, color: 'text-blue-600 border-blue-200 dark:border-blue-800' },
          { label: tx('Resolved', 'تم الحل'), value: stats.resolved, color: 'text-emerald-600 border-emerald-200 dark:border-emerald-800' },
          { label: tx('Pending', 'معلقة'), value: stats.pending, color: 'text-orange-600 border-orange-200 dark:border-orange-800' },
        ].map((s) => (
          <div key={s.label} className={`bg-white dark:bg-slate-900 rounded-2xl border p-4 shadow-sm ${s.color}`}>
            <div className="text-2xl font-bold">{s.value}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tx('Search ticket #, client, site, category, engineer...', 'ابحث برقم التذكرة أو العميل أو الموقع أو الفئة...')}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
        </div>
        <DynamicSelect
          categoryCode="ticket_status"
          value={statusFilter}
          onChange={(val) => setStatusFilter(val as '' | TicketStatus)}
          allOptionLabel={tx('All Statuses', 'كل الحالات')}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        />
        <DynamicSelect
          categoryCode="service_type"
          value={serviceFilter}
          onChange={(val) => setServiceFilter(val as '' | ServiceType)}
          allOptionLabel={tx('All Services', 'كل الخدمات')}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        />
        <DynamicSelect
          categoryCode="ticket_priority"
          value={priorityFilter}
          onChange={(val) => setPriorityFilter(val as '' | VisitPriority)}
          allOptionLabel={tx('All Priorities', 'كل الأولويات')}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        />
      </div>

      {/* Tickets Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">{tx('Ticket #', 'رقم التذكرة')}</th>
                <th className="px-4 py-3">{tx('Client / Site', 'العميل / الموقع')}</th>
                <th className="px-4 py-3">{tx('Category & Issue', 'الفئة والمشكلة')}</th>
                <th className="px-4 py-3">{tx('Requested Slot', 'الموعد المطلوب')}</th>
                <th className="px-4 py-3">{tx('Service', 'الخدمة')}</th>
                <th className="px-4 py-3">{tx('Priority', 'الأولوية')}</th>
                <th className="px-4 py-3">{tx('Status & Linked Visit', 'الحالة والزيارة')}</th>
                <th className="px-4 py-3 text-end">{tx('Actions', 'الإجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No tickets match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-bold text-blue-600">{t.reference_number}</div>
                      {t.is_demo && <DemoBadge />}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-xs sm:text-sm">{t.client_name}</div>
                      <div className="text-xs text-slate-500">{t.site_name}</div>
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <div className="font-semibold text-xs">{t.issue_category}</div>
                      <div className="text-xs text-slate-500 truncate">{t.issue_description}</div>
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      <div className="font-medium">{t.requested_visit_date}</div>
                      <div className="text-slate-500">{t.preferred_visit_time} – {t.preferred_end_time}</div>
                    </td>
                    <td className="px-4 py-3"><ServiceTypeBadge type={t.service_type} /></td>
                    <td className="px-4 py-3"><PriorityBadge priority={t.priority} /></td>
                    <td className="px-4 py-3">
                      <TicketStatusBadge status={t.status} />
                      {t.linked_visit && (
                        <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                          <Link2 className="w-3 h-3 text-blue-600" />
                          <button
                            onClick={() => onOpenVisit?.(t.linked_visit!.id)}
                            className="font-mono text-blue-600 hover:underline cursor-pointer"
                          >
                            {t.linked_visit.reference_number}
                          </button>
                          <span>&bull; {t.linked_visit.engineer_name}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canAssign && !['Resolved', 'Cancelled'].includes(t.status) && (
                          <button
                            onClick={() => setAssigningTicket(t)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            {t.linked_visit ? 'Reassign' : 'Assign'}
                          </button>
                        )}
                        <button
                          onClick={() => setInspectTicketId(t.id)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                          title="Inspect Ticket & History"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => handleDeleteTicket(t)}
                            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 cursor-pointer"
                            title="Delete Ticket (Admin)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && <TicketFormModal onClose={() => setShowCreate(false)} />}
      {assigningTicket && <AssignTicketModal ticket={assigningTicket} onClose={() => setAssigningTicket(null)} />}

      {/* Inspect Ticket Modal */}
      {inspectTicket && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-blue-600">{inspectTicket.reference_number}</span>
                  <ServiceTypeBadge type={inspectTicket.service_type} />
                  <PriorityBadge priority={inspectTicket.priority} />
                  <TicketStatusBadge status={inspectTicket.status} />
                </div>
                <h3 className="font-bold text-lg mt-1">{inspectTicket.issue_category}</h3>
              </div>
              <button onClick={() => setInspectTicketId(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                  <div className="font-semibold uppercase text-slate-400">Customer &amp; Site</div>
                  <div className="font-bold text-sm">{inspectTicket.client_name} &mdash; {inspectTicket.site_name}</div>
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <MapPin className="w-3.5 h-3.5" /> {inspectTicket.site_address}
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <Phone className="w-3.5 h-3.5" /> {inspectTicket.contact_person} ({inspectTicket.contact_phone})
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                  <div className="font-semibold uppercase text-slate-400">Requested Schedule &amp; Linked Visit</div>
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    {inspectTicket.requested_visit_date} ({inspectTicket.preferred_visit_time} – {inspectTicket.preferred_end_time})
                  </div>
                  <div>Created by: <strong>{inspectTicket.created_by_name || 'Call Center'}</strong></div>
                  {inspectTicket.linked_visit ? (
                    <div className="pt-1">
                      Linked Visit:{' '}
                      <button
                        onClick={() => {
                          const vid = inspectTicket.linked_visit!.id;
                          setInspectTicketId(null);
                          onOpenVisit?.(vid);
                        }}
                        className="font-mono font-bold text-blue-600 hover:underline cursor-pointer"
                      >
                        {inspectTicket.linked_visit.reference_number}
                      </button>{' '}
                      ({inspectTicket.linked_visit.engineer_name})
                    </div>
                  ) : (
                    <div className="text-amber-600 font-medium">Not yet linked to a field visit</div>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                <div className="font-semibold uppercase text-slate-400">Issue Description</div>
                <p className="text-sm text-slate-700 dark:text-slate-200">{inspectTicket.issue_description}</p>
                {inspectTicket.additional_notes && (
                  <p className="text-slate-500"><strong>Notes:</strong> {inspectTicket.additional_notes}</p>
                )}
              </div>

              {inspectTicket.attachments.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase text-slate-400 flex items-center gap-1">
                    <Paperclip className="w-3.5 h-3.5" /> Attachments ({inspectTicket.attachments.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {inspectTicket.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={att.storage_path}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg border text-xs text-blue-600 hover:underline"
                      >
                        {att.file_name}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Assignment History */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase text-slate-400 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" /> Ticket Assignment History ({inspectTicket.assignment_history.length})
                </div>
                {inspectTicket.assignment_history.length === 0 ? (
                  <div className="text-xs text-slate-400 italic">No assignment events yet.</div>
                ) : (
                  <div className="space-y-2">
                    {inspectTicket.assignment_history.map((h) => (
                      <div key={h.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs flex flex-wrap justify-between gap-2">
                        <div>
                          <span className="font-bold text-blue-600">{h.action}</span> &rarr; <strong>{h.engineer_name}</strong> by{' '}
                          <strong>{h.assigned_by_name}</strong>
                          {h.had_conflict && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                              Override: {h.override_reason}
                            </span>
                          )}
                          {h.notes && <div className="text-slate-500 mt-0.5">{h.notes}</div>}
                        </div>
                        <div className="text-slate-400 font-mono text-[11px]">
                          {new Date(h.created_at).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {isAdmin && (
                  <button
                    onClick={() => handleDeleteTicket(inspectTicket)}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Ticket
                  </button>
                )}
                {canCreate && !['Resolved', 'Cancelled'].includes(inspectTicket.status) && (
                  <button
                    onClick={() => handleCancelTicket(inspectTicket)}
                    className="px-3.5 py-2 rounded-xl border border-rose-300 text-rose-600 text-xs font-semibold cursor-pointer"
                  >
                    Cancel Ticket
                  </button>
                )}
                {canAssign && !['Resolved', 'Cancelled'].includes(inspectTicket.status) && (
                  <button
                    onClick={() => {
                      const t = inspectTicket;
                      setInspectTicketId(null);
                      setAssigningTicket(t);
                    }}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    {inspectTicket.linked_visit ? 'Reassign Engineer' : 'Assign Engineer'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {showImport && <BulkImportModal moduleKey="tickets" onClose={() => setShowImport(false)} />}
      {showExport && (
        <BulkExportModal
          moduleKey="tickets"
          activeFilters={{ search, status: statusFilter, service_type: serviceFilter, priority: priorityFilter }}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
};

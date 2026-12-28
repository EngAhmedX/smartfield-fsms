import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { DemoBadge, PriorityBadge, ServiceTypeBadge, SettlementStatusBadge, StatusBadge } from '../components/ui/Badges';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import { VisitFormModal } from '../components/visits/VisitFormModal';
import { VisitDetailModal } from '../components/visits/VisitDetailModal';
import { BulkImportModal } from '../components/import-export/BulkImportModal';
import { BulkExportModal } from '../components/import-export/BulkExportModal';
import type { ServiceType, Visit, VisitPriority, VisitStatus } from '../types';
import { Plus, Search, ArrowUpDown, Eye, Edit3, Trash2, ChevronLeft, ChevronRight, Upload, Download } from 'lucide-react';
import { api } from '../lib/api';

export const VisitsPage: React.FC<{ initialVisitId?: string | null; onClearInitialVisit?: () => void }> = ({
  initialVisitId,
  onClearInitialVisit,
}) => {
  const { visits, user, refreshAll, showToast, tx } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | VisitStatus>('');
  const [serviceFilter, setServiceFilter] = useState<'' | ServiceType>('');
  const [priorityFilter, setPriorityFilter] = useState<'' | VisitPriority>('');
  const [sortField, setSortField] = useState<'visit_date' | 'reference_number' | 'priority'>('visit_date');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [showCreate, setShowCreate] = useState(false);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(initialVisitId || null);
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);

  const selectedVisit = useMemo(
    () => visits.find((v) => v.id === selectedVisitId) || null,
    [visits, selectedVisitId]
  );

  const canCreate = user?.role === 'admin' || user?.role === 'manager';
  const isAdmin = user?.role === 'admin';

  const handleDeleteVisit = async (v: Visit) => {
    if (!confirm(`Permanently delete visit ${v.reference_number} (${v.client_name})? This will also remove its report, attachments, and expenses.`)) return;
    try {
      await api.deleteVisit(v.id);
      if (selectedVisitId === v.id) setSelectedVisitId(null);
      await refreshAll();
      showToast(`Visit ${v.reference_number} deleted`, 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return visits
      .filter((v) => {
        if (statusFilter && v.status !== statusFilter) return false;
        if (serviceFilter && v.service_type !== serviceFilter) return false;
        if (priorityFilter && v.priority !== priorityFilter) return false;
        if (q) {
          const hay = `${v.reference_number} ${v.client_name} ${v.site_name} ${v.engineer_name} ${v.purpose}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const valA = a[sortField] || '';
        const valB = b[sortField] || '';
        return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
      });
  }, [visits, search, statusFilter, serviceFilter, priorityFilter, sortField, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) setSortAsc(!sortAsc);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{tx('Visit Management', 'إدارة الزيارات الميدانية')}</h2>
          <p className="text-xs text-slate-500">
            {tx('Schedule, dispatch, and monitor SW, HW, and Combined field visits', 'جدولة وتوزيع ومتابعة زيارات البرمجيات والأجهزة والزيارات المشتركة')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <button
              onClick={() => setShowImport(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-blue-600" /> {tx('Import', 'استيراد')}
            </button>
          )}
          <button
            onClick={() => setShowExport(true)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" /> {tx('Export', 'تصدير')}
          </button>
          {canCreate && (
            <button
              onClick={() => setShowCreate(true)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" /> {tx('New Field Visit', 'زيارة ميدانية جديدة')}
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={tx('Search ref #, client, site, engineer, purpose...', 'ابحث برقم الزيارة أو العميل أو الموقع أو المهندس...')}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          />
        </div>
        <DynamicSelect
          categoryCode="service_type"
          value={serviceFilter}
          onChange={(val) => { setServiceFilter(val as '' | ServiceType); setPage(1); }}
          allOptionLabel={tx('All Service Types', 'كل أنواع الخدمات')}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        />
        <DynamicSelect
          categoryCode="visit_status"
          value={statusFilter}
          onChange={(val) => { setStatusFilter(val as '' | VisitStatus); setPage(1); }}
          allOptionLabel={tx('All Statuses', 'كل الحالات')}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        />
        <DynamicSelect
          categoryCode="visit_priority"
          value={priorityFilter}
          onChange={(val) => { setPriorityFilter(val as '' | VisitPriority); setPage(1); }}
          allOptionLabel={tx('All Priorities', 'كل الأولويات')}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        />
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 cursor-pointer" onClick={() => toggleSort('reference_number')}>
                  <span className="inline-flex items-center gap-1">{tx('Ref #', 'المرجع')} <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-4 py-3">{tx('Client / Site', 'العميل / الموقع')}</th>
                <th className="px-4 py-3">{tx('Engineer', 'المهندس')}</th>
                <th className="px-4 py-3 cursor-pointer" onClick={() => toggleSort('visit_date')}>
                  <span className="inline-flex items-center gap-1">{tx('Schedule', 'الموعد')} <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-4 py-3">{tx('Service', 'الخدمة')}</th>
                <th className="px-4 py-3 cursor-pointer" onClick={() => toggleSort('priority')}>
                  <span className="inline-flex items-center gap-1">{tx('Priority', 'الأولوية')} <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="px-4 py-3">{tx('Status', 'الحالة')}</th>
                <th className="px-4 py-3">{tx('Cash / Expenses', 'العهدة / المصاريف')}</th>
                <th className="px-4 py-3 text-end">{tx('Actions', 'الإجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No visits match your filters.
                  </td>
                </tr>
              ) : (
                paginated.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-bold text-blue-600 whitespace-nowrap">{v.reference_number}</div>
                      {v.is_demo && <DemoBadge />}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{v.client_name}</div>
                      <div className="text-xs text-slate-500">{v.site_name}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">{v.engineer_name}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium">{v.visit_date}</div>
                      <div className="text-slate-500">{v.scheduled_start_time} – {v.scheduled_end_time}</div>
                    </td>
                    <td className="px-4 py-3"><ServiceTypeBadge type={v.service_type} /></td>
                    <td className="px-4 py-3"><PriorityBadge priority={v.priority} /></td>
                    <td className="px-4 py-3"><StatusBadge status={v.status} overdue={v.is_overdue} /></td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {(v.cash_custody?.cash_received || v.cash_custody?.total_expenses || (v.expenses?.length ?? 0) > 0) ? (
                        <div className="space-y-1">
                          <div className="font-semibold text-slate-700 dark:text-slate-200">
                            ${(v.cash_custody?.total_expenses ?? 0).toFixed(2)} / ${(v.cash_custody?.cash_received ?? 0).toFixed(2)}
                          </div>
                          <SettlementStatusBadge status={v.cash_custody?.settlement_status || 'Not Submitted'} />
                        </div>
                      ) : (
                        <span className="text-slate-400">$0.00</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setSelectedVisitId(v.id)}
                          className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950 text-blue-600 cursor-pointer"
                          title="Inspect / Work on Visit"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canCreate && (
                          <button
                            onClick={() => setEditingVisit(v)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                            title="Edit Visit"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => handleDeleteVisit(v)}
                            className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 cursor-pointer"
                            title="Delete Visit (Admin)"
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

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of {filtered.length} visits
          </span>
          <div className="flex items-center gap-1">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 font-medium">Page {page} / {totalPages}</span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {(showCreate || editingVisit) && (
        <VisitFormModal
          visit={editingVisit}
          onClose={() => {
            setShowCreate(false);
            setEditingVisit(null);
          }}
        />
      )}

      {selectedVisit && (
        <VisitDetailModal
          visit={selectedVisit}
          onClose={() => {
            setSelectedVisitId(null);
            onClearInitialVisit?.();
          }}
        />
      )}
      {showImport && <BulkImportModal moduleKey="visits" onClose={() => setShowImport(false)} />}
      {showExport && (
        <BulkExportModal
          moduleKey="visits"
          activeFilters={{ search, status: statusFilter, service_type: serviceFilter, priority: priorityFilter }}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
};

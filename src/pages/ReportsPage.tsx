import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import type { ServiceType, VisitPriority, VisitStatus } from '../types';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';

type ReportKind =
  | 'engineer_performance'
  | 'monthly_visits'
  | 'client_history'
  | 'sw_vs_hw'
  | 'pending_issues'
  | 'visit_completion'
  | 'engineer_workload';

const REPORT_TITLES: Record<ReportKind, string> = {
  engineer_performance: 'Engineer Performance Report',
  monthly_visits: 'Monthly Visits Report',
  client_history: 'Client Support History',
  sw_vs_hw: 'Software vs Hardware Visits',
  pending_issues: 'Pending Issues Report',
  visit_completion: 'Visit Completion Report',
  engineer_workload: 'Engineer Workload Report',
};

export const ReportsPage: React.FC = () => {
  const { visits, clients, users } = useAuth();
  const [reportKind, setReportKind] = useState<ReportKind>('engineer_performance');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [engineerId, setEngineerId] = useState('');
  const [clientId, setClientId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [serviceType, setServiceType] = useState<'' | ServiceType>('');
  const [status, setStatus] = useState<'' | VisitStatus>('');
  const [priority, setPriority] = useState<'' | VisitPriority>('');

  const engineers = users.filter((u) => u.role === 'engineer');
  const sites = clientId ? (clients.find((c) => c.id === clientId)?.sites || []) : clients.flatMap((c) => c.sites);

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      if (dateFrom && v.visit_date < dateFrom) return false;
      if (dateTo && v.visit_date > dateTo) return false;
      if (engineerId && v.assigned_engineer_id !== engineerId) return false;
      if (clientId && v.client_id !== clientId) return false;
      if (siteId && v.site_id !== siteId) return false;
      if (serviceType && v.service_type !== serviceType) return false;
      if (status && v.status !== status) return false;
      if (priority && v.priority !== priority) return false;
      return true;
    });
  }, [visits, dateFrom, dateTo, engineerId, clientId, siteId, serviceType, status, priority]);

  const { columns, rows } = useMemo(() => {
    if (reportKind === 'engineer_performance' || reportKind === 'engineer_workload') {
      const cols = ['Engineer', 'Specialty', 'Total Visits', 'Completed', 'In Progress', 'Pending', 'Avg Duration (m)', 'Avg CSAT', 'Resolved Issues'];
      const data = engineers.map((e) => {
        const ev = filteredVisits.filter((v) => v.assigned_engineer_id === e.id);
        const comp = ev.filter((v) => v.status === 'Completed');
        const durs = ev.map((v) => v.actual_duration_minutes).filter((d): d is number => Boolean(d));
        const csats = ev.map((v) => v.csat_rating).filter((c): c is number => Boolean(c));
        return [
          e.full_name,
          e.specialization,
          ev.length,
          comp.length,
          ev.filter((v) => v.status === 'In Progress' || v.status === 'On the Way').length,
          ev.filter((v) => v.status === 'Pending').length,
          durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0,
          csats.length ? (csats.reduce((a, b) => a + b, 0) / csats.length).toFixed(2) : 'N/A',
          ev.reduce((acc, v) => acc + (v.report?.issues_resolved_count || 0), 0),
        ];
      });
      return { columns: cols, rows: data };
    }

    if (reportKind === 'monthly_visits') {
      const cols = ['Month', 'Total Visits', 'SW', 'HW', 'SW and HW', 'Completed', 'Pending', 'Cancelled'];
      const map: Record<string, any[]> = {};
      for (const v of filteredVisits) {
        const m = v.visit_date.slice(0, 7);
        if (!map[m]) map[m] = [m, 0, 0, 0, 0, 0, 0, 0];
        map[m][1] += 1;
        if (v.service_type === 'SW') map[m][2] += 1;
        if (v.service_type === 'HW') map[m][3] += 1;
        if (v.service_type === 'SW and HW' || v.service_type === 'Both') map[m][4] += 1;
        if (v.status === 'Completed') map[m][5] += 1;
        if (v.status === 'Pending') map[m][6] += 1;
        if (v.status === 'Cancelled') map[m][7] += 1;
      }
      return { columns: cols, rows: Object.values(map).sort((a, b) => a[0].localeCompare(b[0])) };
    }

    if (reportKind === 'sw_vs_hw') {
      const cols = ['Service Type', 'Total Visits', 'Completed', 'Completion Rate', 'Avg Duration (m)'];
      const types: ServiceType[] = ['SW', 'HW', 'SW and HW'];
      const data = types.map((t) => {
        const tv = filteredVisits.filter((v) =>
          t === 'SW and HW' ? (v.service_type === 'SW and HW' || v.service_type === 'Both') : v.service_type === t
        );
        const comp = tv.filter((v) => v.status === 'Completed');
        const durs = tv.map((v) => v.actual_duration_minutes).filter((d): d is number => Boolean(d));
        return [
          t,
          tv.length,
          comp.length,
          tv.length ? `${Math.round((comp.length / tv.length) * 100)}%` : '0%',
          durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0,
        ];
      });
      return { columns: cols, rows: data };
    }

    if (reportKind === 'pending_issues') {
      const cols = ['Ref #', 'Client', 'Site', 'Engineer', 'Date', 'Priority', 'Pending Reason / Issue'];
      const pv = filteredVisits.filter((v) => v.status === 'Pending' || v.is_overdue || v.report?.follow_up_needed);
      return {
        columns: cols,
        rows: pv.map((v) => [
          v.reference_number, v.client_name, v.site_name, v.engineer_name, v.visit_date, v.priority,
          v.pending_reason || v.report?.pending_requirements || 'Overdue follow-up',
        ]),
      };
    }

    // client_history or visit_completion
    const cols = ['Ref #', 'Date', 'Client', 'Site', 'Engineer', 'Service', 'Priority', 'Status', 'Duration (m)', 'Approved'];
    const target = reportKind === 'visit_completion'
      ? filteredVisits.filter((v) => v.status === 'Completed')
      : filteredVisits;
    return {
      columns: cols,
      rows: target.map((v) => [
        v.reference_number, v.visit_date, v.client_name, v.site_name, v.engineer_name,
        v.service_type, v.priority, v.status, v.actual_duration_minutes ?? '—',
        v.manager_approved ? 'Yes' : 'No',
      ]),
    };
  }, [reportKind, filteredVisits, engineers]);

  const exportExcel = () => {
    const ws = XLSX.utils.aoa_to_sheet([columns, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `${reportKind}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const exportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(14);
    doc.text(`SmartField (Smart Scientific Solutions 3S) — ${REPORT_TITLES[reportKind]}`, 14, 16);
    doc.setFontSize(9);
    doc.text(`Generated: ${new Date().toLocaleString()} | Records: ${rows.length}`, 14, 22);
    autoTable(doc, {
      startY: 28,
      head: [columns],
      body: rows,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [37, 99, 235] },
    });
    doc.save(`${reportKind}-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Reports &amp; Analytics</h2>
          <p className="text-xs text-slate-500">Generate operational reports and export to Excel (.xlsx) or PDF</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportExcel}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export Excel
          </button>
          <button
            onClick={exportPdf}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4" /> Export PDF
          </button>
        </div>
      </div>

      {/* Report Type Selector */}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(REPORT_TITLES) as ReportKind[]).map((k) => (
          <button
            key={k}
            onClick={() => setReportKind(k)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              reportKind === k
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {REPORT_TITLES[k]}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2.5 py-2 rounded-xl border text-xs dark:bg-slate-800 dark:border-slate-700" />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2.5 py-2 rounded-xl border text-xs dark:bg-slate-800 dark:border-slate-700" />
        <select value={engineerId} onChange={(e) => setEngineerId(e.target.value)} className="px-2.5 py-2 rounded-xl border text-xs dark:bg-slate-800 dark:border-slate-700">
          <option value="">All Engineers</option>
          {engineers.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
        </select>
        <select value={clientId} onChange={(e) => { setClientId(e.target.value); setSiteId(''); }} className="px-2.5 py-2 rounded-xl border text-xs dark:bg-slate-800 dark:border-slate-700">
          <option value="">All Clients</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={siteId} onChange={(e) => setSiteId(e.target.value)} className="px-2.5 py-2 rounded-xl border text-xs dark:bg-slate-800 dark:border-slate-700">
          <option value="">All Sites</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <DynamicSelect
          categoryCode="service_type"
          value={serviceType}
          onChange={(val) => setServiceType(val as any)}
          allOptionLabel="All Services"
          className="px-2.5 py-2 rounded-xl border text-xs dark:bg-slate-800 dark:border-slate-700"
        />
        <DynamicSelect
          categoryCode="visit_status"
          value={status}
          onChange={(val) => setStatus(val as any)}
          allOptionLabel="All Statuses"
          className="px-2.5 py-2 rounded-xl border text-xs dark:bg-slate-800 dark:border-slate-700"
        />
        <DynamicSelect
          categoryCode="visit_priority"
          value={priority}
          onChange={(val) => setPriority(val as any)}
          allOptionLabel="All Priorities"
          className="px-2.5 py-2 rounded-xl border text-xs dark:bg-slate-800 dark:border-slate-700"
        />
      </div>

      {/* Report Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="font-semibold text-sm flex items-center gap-2">
            <Download className="w-4 h-4 text-blue-600" />
            {REPORT_TITLES[reportKind]} ({rows.length} rows)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                {columns.map((c) => <th key={c} className="px-4 py-3">{c}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-500">No data matches your report filters.</td>
                </tr>
              ) : (
                rows.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    {r.map((cell, ci) => <td key={ci} className="px-4 py-3 text-xs">{cell}</td>)}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

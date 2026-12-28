import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { BulkImportModal } from '../components/import-export/BulkImportModal';
import { BulkExportModal } from '../components/import-export/BulkExportModal';
import type { ImportJob } from '../types';
import {
  FileSpreadsheet, Upload, Download, History, ArrowRight, RefreshCw, CheckCircle2, AlertTriangle, XCircle,
} from 'lucide-react';

export const ImportExportPage: React.FC = () => {
  const { importModules, showToast, tx } = useAuth();
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [activeImportModule, setActiveImportModule] = useState<string | null>(null);
  const [activeExportModule, setActiveExportModule] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    try {
      const list = await api.getImportJobs();
      setJobs(list);
    } catch {
      // ignore if user role does not list jobs
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const orderedModules = [...importModules].sort((a, b) => a.dependencyOrder - b.dependencyOrder);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-blue-600" /> {tx('Bulk Data Import & Export Center', 'مركز الاستيراد والتصدير الجماعي للبيانات')}
          </h2>
          <p className="text-xs text-slate-500">
            {tx(
              'Migrate and maintain company master data via Excel (.xlsx, .xls) and UTF-8 CSV with full Arabic & English support',
              'نقل وإدارة بيانات الشركة عبر ملفات Excel و CSV مع دعم كامل للغتين العربية والإنجليزية'
            )}
          </p>
        </div>
        <button
          onClick={loadJobs}
          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> {tx('Refresh History', 'تحديث السجل')}
        </button>
      </div>

      {/* Recommended Dependency Sequence Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2">
        <div className="text-xs font-bold uppercase text-slate-500">
          {tx('Recommended Initial Setup Import Order', 'الترتيب الموصى به لاستيراد البيانات الأساسية')}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {['1. Customers', '2. Sites', '3. Projects', '4. Engineers', '5. Suppliers', '6. Hardware & Licenses', '7. Visits & Tickets'].map((s, idx, arr) => (
            <React.Fragment key={s}>
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800">
                {s}
              </span>
              {idx < arr.length - 1 && <ArrowRight className="w-3.5 h-3.5 text-slate-400" />}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Supported Modules Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {orderedModules.map((m) => (
          <div key={m.key} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  Step {m.dependencyOrder}
                </span>
                <span className="text-[11px] text-slate-400">{m.fields.length} fields</span>
              </div>
              <h3 className="font-bold text-sm">{m.label}</h3>
              <p className="text-xs text-slate-500">{m.description}</p>
              <div className="text-[11px] text-slate-400">
                <strong>Unique Key:</strong> {m.uniqueIdentifierLabel}
              </div>
              {m.dependencies.length > 0 && (
                <div className="text-[11px] text-amber-700 dark:text-amber-400">
                  <strong>Depends on:</strong> {m.dependencies.join(', ')}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => api.downloadImportTemplate(m.key).catch((e) => showToast(e.message, 'error'))}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3 text-slate-500" /> Template
              </button>
              {m.canImport && (
                <button
                  type="button"
                  onClick={() => setActiveImportModule(m.key)}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" /> Import
                </button>
              )}
              {m.canExport && (
                <button
                  type="button"
                  onClick={() => setActiveExportModule(m.key)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" /> Export
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Import History Log */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="font-bold text-sm flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" /> Import History Log ({jobs.length})
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Date / Time</th>
                <th className="px-4 py-3">Module</th>
                <th className="px-4 py-3">File</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Results (Imp / Upd / Skip / Fail)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Error Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {jobs.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No bulk import jobs recorded yet.</td></tr>
              ) : jobs.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 whitespace-nowrap">{new Date(j.created_at).toLocaleString()}</td>
                  <td className="px-4 py-3 font-semibold">{j.module_label}</td>
                  <td className="px-4 py-3 max-w-[180px] truncate">{j.file_name}</td>
                  <td className="px-4 py-3">{j.created_by_name}</td>
                  <td className="px-4 py-3 uppercase text-[11px]">{j.duplicate_mode}</td>
                  <td className="px-4 py-3 font-mono">
                    <span className="text-emerald-600">{j.imported_count}</span> /{' '}
                    <span className="text-blue-600">{j.updated_count}</span> /{' '}
                    <span className="text-amber-600">{j.skipped_count}</span> /{' '}
                    <span className="text-rose-600">{j.failed_count}</span>
                  </td>
                  <td className="px-4 py-3">
                    {j.status === 'completed' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> Completed
                      </span>
                    )}
                    {j.status === 'partial' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold">
                        <AlertTriangle className="w-3 h-3" /> Partial
                      </span>
                    )}
                    {j.status === 'failed' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold">
                        <XCircle className="w-3 h-3" /> Failed
                      </span>
                    )}
                    {j.status === 'processing' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">
                        Processing ({j.progress_pct}%)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {j.failed_count > 0 ? (
                      <button
                        type="button"
                        onClick={() => api.downloadFailedImportExcel(j.id, j.module_key)}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" /> Failed .xlsx
                      </button>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {activeImportModule && (
        <BulkImportModal
          moduleKey={activeImportModule}
          onClose={() => setActiveImportModule(null)}
          onCompleted={loadJobs}
        />
      )}
      {activeExportModule && (
        <BulkExportModal
          moduleKey={activeExportModule}
          onClose={() => setActiveExportModule(null)}
        />
      )}
    </div>
  );
};

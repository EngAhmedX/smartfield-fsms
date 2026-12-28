import React, { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import type { ImportModuleMeta } from '../../types';
import { X, Download, FileSpreadsheet, FileText } from 'lucide-react';

interface BulkExportModalProps {
  moduleKey: string;
  activeFilters?: Record<string, any>;
  onClose: () => void;
}

export const BulkExportModal: React.FC<BulkExportModalProps> = ({ moduleKey, activeFilters = {}, onClose }) => {
  const { importModules, showToast } = useAuth();
  const modMeta: ImportModuleMeta | undefined = useMemo(
    () => importModules.find((m) => m.key === moduleKey),
    [importModules, moduleKey]
  );

  const hasActiveFilters = Object.values(activeFilters).some((v) => v !== undefined && v !== null && String(v).trim() !== '');
  const [scope, setScope] = useState<'all' | 'filtered'>(hasActiveFilters ? 'filtered' : 'all');
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [selectedCols, setSelectedCols] = useState<string[]>(() => (modMeta?.fields || []).map((f) => f.key));
  const [busy, setBusy] = useState(false);

  if (!modMeta) return null;

  const toggleCol = (key: string) => {
    setSelectedCols((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleExport = async () => {
    if (!selectedCols.length) {
      showToast('Select at least one column to export.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.exportModuleData(modMeta.key, {
        filters: scope === 'filtered' ? activeFilters : {},
        columns: selectedCols,
        format,
      });
      showToast(`Exported ${modMeta.label} as .${format.toUpperCase()}`);
      onClose();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Download className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="font-bold text-base">Export {modMeta.label}</h2>
              <p className="text-xs text-slate-500">Excel (.xlsx) &amp; UTF-8 CSV with full Arabic &amp; English support</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-xs">
          {/* Scope */}
          <div className="space-y-2">
            <div className="font-bold text-slate-700 dark:text-slate-200">Export Scope</div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`p-3 rounded-xl border text-left cursor-pointer ${
                  scope === 'all' ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 font-semibold' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div>All Records</div>
                <div className="text-[11px] text-slate-500 font-normal">Export complete dataset</div>
              </button>
              <button
                type="button"
                onClick={() => setScope('filtered')}
                className={`p-3 rounded-xl border text-left cursor-pointer ${
                  scope === 'filtered' ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 font-semibold' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div>Filtered Records Only</div>
                <div className="text-[11px] text-slate-500 font-normal">
                  {hasActiveFilters ? 'Uses current active filters' : 'No active filters set (same as all)'}
                </div>
              </button>
            </div>
          </div>

          {/* Format */}
          <div className="space-y-2">
            <div className="font-bold text-slate-700 dark:text-slate-200">File Format</div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFormat('xlsx')}
                className={`p-3 rounded-xl border flex items-center gap-2 cursor-pointer ${
                  format === 'xlsx' ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30 font-semibold' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`p-3 rounded-xl border flex items-center gap-2 cursor-pointer ${
                  format === 'csv' ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 font-semibold' : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <FileText className="w-4 h-4 text-blue-600" /> CSV (.csv UTF-8)
              </button>
            </div>
          </div>

          {/* Column Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-700 dark:text-slate-200">Columns ({selectedCols.length}/{modMeta.fields.length})</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setSelectedCols(modMeta.fields.map((f) => f.key))} className="text-blue-600 hover:underline cursor-pointer">Select All</button>
                <button type="button" onClick={() => setSelectedCols([])} className="text-slate-500 hover:underline cursor-pointer">Clear</button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
              {modMeta.fields.map((f) => (
                <label key={f.key} className="flex items-center gap-2 cursor-pointer truncate">
                  <input
                    type="checkbox"
                    checked={selectedCols.includes(f.key)}
                    onChange={() => toggleCol(f.key)}
                  />
                  <span className="truncate">{f.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer">Cancel</button>
          <button
            type="button"
            disabled={busy}
            onClick={handleExport}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" /> {busy ? 'Exporting...' : `Export .${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import type { ImportJob, ImportModuleMeta } from '../../types';
import {
  X, Download, Upload, FileSpreadsheet, ArrowRight, ArrowLeft, CheckCircle2,
  AlertTriangle, XCircle, RefreshCw, ShieldAlert, Layers, Play,
} from 'lucide-react';

interface BulkImportModalProps {
  moduleKey: string;
  onClose: () => void;
  onCompleted?: () => void;
}

type Step = 1 | 2 | 3 | 4 | 5 | 6;

export const BulkImportModal: React.FC<BulkImportModalProps> = ({ moduleKey, onClose, onCompleted }) => {
  const { importModules, refreshAll, showToast } = useAuth();
  const modMeta: ImportModuleMeta | undefined = useMemo(
    () => importModules.find((m) => m.key === moduleKey),
    [importModules, moduleKey]
  );

  const [step, setStep] = useState<Step>(1);
  const [busy, setBusy] = useState(false);

  // Step 2 state
  const [uploadToken, setUploadToken] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileFormat, setFileFormat] = useState('xlsx');
  const [fileSize, setFileSize] = useState(0);
  const [headers, setHeaders] = useState<string[]>([]);
  const [sampleRows, setSampleRows] = useState<any[]>([]);
  const [totalRows, setTotalRows] = useState(0);

  // Step 3 state
  const [mapping, setMapping] = useState<Record<string, string>>({});

  // Step 4 & 5 state
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update' | 'create_new'>('skip');
  const [validation, setValidation] = useState<any>(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');

  // Step 6 state
  const [job, setJob] = useState<ImportJob | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  // Poll large background job if still processing
  useEffect(() => {
    if (!job || job.status !== 'processing') return;
    const timer = setInterval(async () => {
      try {
        const latest = await api.getImportJob(job.id);
        setJob(latest);
        if (latest.status !== 'processing') {
          clearInterval(timer);
          await refreshAll();
          onCompleted?.();
        }
      } catch {
        clearInterval(timer);
      }
    }, 800);
    return () => clearInterval(timer);
  }, [job, refreshAll, onCompleted]);

  if (!modMeta) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 max-w-md w-full text-center space-y-4">
          <div className="text-sm font-semibold text-red-600">Module metadata not available for &quot;{moduleKey}&quot;.</div>
          <button onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-semibold cursor-pointer">Close</button>
        </div>
      </div>
    );
  }

  const handleDownloadTemplate = async () => {
    try {
      await api.downloadImportTemplate(modMeta.key);
      showToast(`Downloaded ${modMeta.label} template (.xlsx)`);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleFileSelect = async (file: File | undefined) => {
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!['xlsx', 'xls', 'csv'].includes(ext)) {
      showToast('Invalid file format. Please upload .xlsx, .xls, or .csv.', 'error');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast('File size exceeds 20 MB limit.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.parseImportFile(modMeta.key, file);
      setUploadToken(res.uploadToken);
      setFileName(res.fileName);
      setFileFormat(res.fileFormat);
      setFileSize(res.fileSize);
      setHeaders(res.headers || []);
      setSampleRows(res.sampleRows || []);
      setTotalRows(res.totalRows || 0);
      setMapping(res.autoMapping || {});
      setIdempotencyKey(`imp-${modMeta.key}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      setStep(3);
      showToast(`Parsed ${res.totalRows} rows from ${res.fileName}`);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const runValidation = async (mode: 'skip' | 'update' | 'create_new' = duplicateMode) => {
    setBusy(true);
    try {
      const res = await api.validateImport(modMeta.key, {
        uploadToken,
        mapping,
        duplicateMode: mode,
      });
      setValidation(res);
      setStep(4);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleModeChange = async (mode: 'skip' | 'update' | 'create_new') => {
    setDuplicateMode(mode);
    if (step === 4) {
      await runValidation(mode);
    }
  };

  const handleExecuteImport = async () => {
    setBusy(true);
    try {
      const res = await api.executeImport(modMeta.key, {
        uploadToken,
        fileName,
        fileFormat,
        mapping,
        duplicateMode,
        idempotencyKey,
      });
      setJob(res.job);
      setStep(6);
      if (res.job.status !== 'processing') {
        await refreshAll();
        onCompleted?.();
      }
      showToast(res.deduplicated ? 'Duplicate submission prevented — loaded existing job' : 'Import job processed');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const missingRequiredMappings = modMeta.fields.filter((f) => f.required && !mapping[f.key]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-base">Bulk Import &mdash; {modMeta.label}</h2>
              <p className="text-xs text-slate-500">
                Dependency Step {modMeta.dependencyOrder} &bull; Duplicate Key: {modMeta.uniqueIdentifierLabel}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto text-xs">
          {[
            { n: 1, t: '1. Template' },
            { n: 2, t: '2. Upload' },
            { n: 3, t: '3. Column Map' },
            { n: 4, t: '4. Validate & Preview' },
            { n: 5, t: '5. Confirm' },
            { n: 6, t: '6. Results' },
          ].map((s) => (
            <div
              key={s.n}
              className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap ${
                step === s.n
                  ? 'bg-blue-600 text-white'
                  : step > s.n
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'text-slate-400'
              }`}
            >
              {s.t}
            </div>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {/* STEP 1: Template & Dependencies */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs space-y-2">
                <div className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <Layers className="w-4 h-4" /> Module Guidelines &amp; Dependencies
                </div>
                <p className="text-slate-700 dark:text-slate-300">{modMeta.description}</p>
                {modMeta.dependencies.length > 0 && (
                  <p className="font-medium text-amber-800 dark:text-amber-300">
                    Required Prerequisite Modules (import in order first): {modMeta.dependencies.join(' → ')}
                  </p>
                )}
                <p className="text-slate-500">
                  Supports <strong>Arabic &amp; English</strong> text in <code>.xlsx</code>, <code>.xls</code>, and UTF-8 <code>.csv</code>.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                <div>
                  <div className="text-sm font-bold">Predefined Excel Import Template</div>
                  <div className="text-xs text-slate-500">Includes Data sample row + full Instructions worksheet with mandatory/optional rules.</div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Download Excel Template (.xlsx)
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 text-xs font-bold uppercase text-slate-500">
                  Field Specification ({modMeta.fields.length} columns)
                </div>
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50/70 dark:bg-slate-800/40 text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Header</th>
                        <th className="px-3 py-2">Mandatory</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Sample</th>
                        <th className="px-3 py-2">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {modMeta.fields.map((f) => (
                        <tr key={f.key}>
                          <td className="px-3 py-2 font-semibold">{f.label}</td>
                          <td className="px-3 py-2">
                            {f.required ? (
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold">Required</span>
                            ) : (
                              <span className="text-slate-400">Optional</span>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px]">{f.type}</td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{f.sample || '—'}</td>
                          <td className="px-3 py-2 text-slate-500">{f.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Upload File */}
          {step === 2 && (
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center p-10 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 cursor-pointer transition bg-slate-50/50 dark:bg-slate-800/30 text-center">
                <Upload className="w-10 h-10 text-blue-600 mb-3" />
                <span className="text-sm font-bold">
                  {busy ? 'Parsing spreadsheet...' : `Upload ${modMeta.label} Spreadsheet`}
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Supported formats: <strong>.xlsx</strong>, <strong>.xls</strong>, <strong>.csv</strong> (UTF-8 Arabic &amp; English supported, max 20 MB)
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  disabled={busy}
                  onChange={(e) => {
                    handleFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* STEP 3: Column Mapping */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
                <span>
                  File: <strong>{fileName}</strong> ({(fileSize / 1024).toFixed(1)} KB) &bull; <strong>{totalRows}</strong> data rows detected
                </span>
                {missingRequiredMappings.length > 0 && (
                  <span className="text-rose-600 font-semibold">
                    {missingRequiredMappings.length} required field(s) unmapped!
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">System Field</th>
                      <th className="px-4 py-2.5">Required</th>
                      <th className="px-4 py-2.5">Excel / CSV Column</th>
                      <th className="px-4 py-2.5">Row 1 Sample</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {modMeta.fields.map((f) => {
                      const mappedCol = mapping[f.key] || '';
                      const sampleVal = mappedCol && sampleRows[0]?.raw ? sampleRows[0].raw[mappedCol] : '';
                      return (
                        <tr key={f.key}>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold">{f.label}</div>
                            <div className="text-[11px] text-slate-400">{f.description}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            {f.required ? (
                              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold">Required</span>
                            ) : (
                              <span className="text-slate-400">Optional</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <select
                              value={mappedCol}
                              onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                              className={`w-full px-2.5 py-1.5 rounded-lg border text-xs dark:bg-slate-800 ${
                                f.required && !mappedCol
                                  ? 'border-rose-400 bg-rose-50/40'
                                  : 'border-slate-300 dark:border-slate-700'
                              }`}
                            >
                              <option value="">-- Ignore / Not Mapped --</option>
                              {headers.map((h) => (
                                <option key={h} value={h}>{h}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                            {sampleVal || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 4: Validation & Preview */}
          {step === 4 && validation && (
            <div className="space-y-4">
              {/* Duplicate Mode Selector */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Duplicate Record Handling ({modMeta.uniqueIdentifierLabel})
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'skip' as const, label: 'Skip Duplicates', show: true },
                    { id: 'update' as const, label: 'Update Existing Records', show: true },
                    { id: 'create_new' as const, label: 'Import as New Records', show: modMeta.allowCreateNew },
                  ]
                    .filter((o) => o.show)
                    .map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        disabled={busy}
                        onClick={() => handleModeChange(o.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                          duplicateMode === o.id
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                </div>
                {duplicateMode === 'update' && validation.summary.duplicateCount > 0 && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>Overwrite Notice:</strong> {validation.summary.duplicateCount} matching existing record(s) will be updated with data from your file.
                    </span>
                  </div>
                )}
              </div>

              {/* Validation Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="text-slate-500">Total Rows</div>
                  <div className="text-lg font-bold">{validation.summary.totalRows}</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 text-xs">
                  <div className="text-emerald-700">Valid New</div>
                  <div className="text-lg font-bold text-emerald-700">{validation.summary.validCount}</div>
                </div>
                <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 text-xs">
                  <div className="text-rose-700">Invalid Rows</div>
                  <div className="text-lg font-bold text-rose-700">{validation.summary.invalidCount}</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 text-xs">
                  <div className="text-amber-800">Duplicates</div>
                  <div className="text-lg font-bold text-amber-800">{validation.summary.duplicateCount}</div>
                </div>
                <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 text-xs">
                  <div className="text-blue-700">Ready for Import</div>
                  <div className="text-lg font-bold text-blue-700">{validation.summary.readyForImportCount}</div>
                </div>
              </div>

              {/* Validation Errors List */}
              {validation.validationErrors.length > 0 && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 overflow-hidden">
                  <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/40 text-xs font-bold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Validation Errors ({validation.validationErrors.length}) &mdash; Invalid rows will not be imported
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-rose-100 dark:divide-rose-900/40 text-xs bg-white dark:bg-slate-900">
                    {validation.validationErrors.map((err: any, i: number) => (
                      <div key={i} className="px-4 py-2 flex items-start gap-2">
                        <span className="font-mono font-bold text-rose-700 shrink-0">Row {err.row}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold shrink-0">{err.column}</span>
                        <span className="text-slate-700 dark:text-slate-300">{err.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Data Preview Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/60 text-xs font-bold text-slate-600">
                  Preview (First {validation.previewRows.length} rows)
                </div>
                <div className="overflow-x-auto max-h-56">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Row #</th>
                        <th className="px-3 py-2">Validation Status</th>
                        {modMeta.fields.slice(0, 5).map((f) => (
                          <th key={f.key} className="px-3 py-2">{f.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {validation.previewRows.map((row: any) => (
                        <tr key={row.rowNumber} className={row.status === 'invalid' ? 'bg-rose-50/40 dark:bg-rose-950/20' : ''}>
                          <td className="px-3 py-2 font-mono font-bold">{row.rowNumber}</td>
                          <td className="px-3 py-2">
                            {row.status === 'valid' && <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">Valid</span>}
                            {row.status === 'duplicate' && <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold">Duplicate</span>}
                            {row.status === 'invalid' && <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold">Invalid ({row.errors.length})</span>}
                          </td>
                          {modMeta.fields.slice(0, 5).map((f) => (
                            <td key={f.key} className="px-3 py-2 max-w-[160px] truncate">
                              {String(row.data?.[f.key] ?? '—')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Import Confirmation */}
          {step === 5 && validation && (
            <div className="space-y-4">
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 space-y-4">
                <h3 className="font-bold text-base">Confirm Bulk Import Summary</h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border">
                    <div className="text-slate-500">Total Rows</div>
                    <div className="text-xl font-bold mt-1">{validation.summary.totalRows}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200">
                    <div className="text-emerald-700">Valid Records</div>
                    <div className="text-xl font-bold text-emerald-700 mt-1">{validation.summary.validCount}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-rose-200">
                    <div className="text-rose-700">Invalid Records</div>
                    <div className="text-xl font-bold text-rose-700 mt-1">{validation.summary.invalidCount}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200">
                    <div className="text-amber-800">Duplicate Records</div>
                    <div className="text-xl font-bold text-amber-800 mt-1">{validation.summary.duplicateCount}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-200">
                    <div className="text-blue-700">Ready for Import</div>
                    <div className="text-xl font-bold text-blue-700 mt-1">{validation.summary.readyForImportCount}</div>
                  </div>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <div>Target Module: <strong>{modMeta.label}</strong></div>
                  <div>Duplicate Strategy: <strong className="uppercase">{duplicateMode.replace('_', ' ')}</strong></div>
                  <div>Invalid records ({validation.summary.invalidCount}) will be safely rejected and included in a downloadable Failed Records Excel report.</div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 6: Results */}
          {step === 6 && job && (
            <div className="space-y-4">
              {job.status === 'processing' && (
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
                    <span className="flex items-center gap-2"><RefreshCw className="w-4 h-4 animate-spin" /> Processing large import batch...</span>
                    <span>{job.progress_pct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-blue-200 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-600 transition-all" style={{ width: `${job.progress_pct}%` }} />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200">
                  <div className="text-emerald-700 font-medium flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Imported</div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1">{job.imported_count}</div>
                </div>
                <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200">
                  <div className="text-blue-700 font-medium flex items-center gap-1.5"><RefreshCw className="w-4 h-4" /> Updated</div>
                  <div className="text-2xl font-bold text-blue-700 mt-1">{job.updated_count}</div>
                </div>
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200">
                  <div className="text-amber-800 font-medium">Skipped Duplicates</div>
                  <div className="text-2xl font-bold text-amber-800 mt-1">{job.skipped_count}</div>
                </div>
                <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200">
                  <div className="text-rose-700 font-medium flex items-center gap-1.5"><XCircle className="w-4 h-4" /> Failed</div>
                  <div className="text-2xl font-bold text-rose-700 mt-1">{job.failed_count}</div>
                </div>
              </div>

              {job.failed_count > 0 && (
                <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/50 dark:bg-rose-950/20 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-rose-800 dark:text-rose-200">
                    <strong>{job.failed_count} record(s) failed validation or database constraints.</strong> Download the Failed Records Excel file to inspect each row and failure reason.
                  </div>
                  <button
                    type="button"
                    onClick={() => api.downloadFailedImportExcel(job.id, job.module_key)}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" /> Download Failed Records (.xlsx)
                  </button>
                </div>
              )}

              {(job.error_rows?.length || 0) > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {job.error_rows!.slice(0, 50).map((e, i) => (
                    <div key={i} className="px-4 py-2 flex items-start gap-2">
                      <span className="font-mono font-bold text-rose-600 shrink-0">Row {e.rowNumber}</span>
                      <span className="text-slate-600 dark:text-slate-300">{e.reasons.join('; ')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/30">
          <div>
            {step > 1 && step < 6 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep((s) => (s - 1) as Step)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {step < 6 && (
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            )}
            {step === 1 && (
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                Next: Upload File <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 3 && (
              <button
                type="button"
                disabled={busy || missingRequiredMappings.length > 0}
                onClick={() => runValidation(duplicateMode)}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Validating...' : 'Validate & Preview'} <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 4 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep(5)}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                Review Import Summary <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 5 && (
              <button
                type="button"
                disabled={busy || (validation?.summary?.readyForImportCount || 0) === 0}
                onClick={handleExecuteImport}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" /> {busy ? 'Importing...' : `Confirm & Import (${validation?.summary?.readyForImportCount || 0} rows)`}
              </button>
            )}
            {step === 6 && (
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

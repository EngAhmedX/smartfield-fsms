import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { BulkImportModal } from '../components/import-export/BulkImportModal';
import { BulkExportModal } from '../components/import-export/BulkExportModal';
import type { ConfigCategory, ConfigOption } from '../types';
import {
  SlidersHorizontal, Plus, Search, GripVertical, ArrowUp, ArrowDown,
  Edit3, Star, CheckCircle2, XCircle, FolderPlus, X, Upload, Download,
} from 'lucide-react';

export const ConfigurationPage: React.FC = () => {
  const { configCategories, refreshAll, showToast, tx } = useAuth();
  const [catSearch, setCatSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<string>(configCategories[0]?.id || '');
  const [optSearch, setOptSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Add Category Modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [catName, setCatName] = useState('');
  const [catCode, setCatCode] = useState('');
  const [catGroup, setCatGroup] = useState('Custom Configuration');
  const [catDesc, setCatDesc] = useState('');

  // Add / Edit Option Modal
  const [showOptModal, setShowOptModal] = useState(false);
  const [editingOpt, setEditingOpt] = useState<ConfigOption | null>(null);
  const [optName, setOptName] = useState('');
  const [optCode, setOptCode] = useState('');
  const [optDesc, setOptDesc] = useState('');
  const [optOrder, setOptOrder] = useState(10);
  const [optDefault, setOptDefault] = useState(false);
  const [optActive, setOptActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showExport, setShowExport] = useState(false);

  const selectedCategory: ConfigCategory | undefined =
    configCategories.find((c) => c.id === selectedCatId) || configCategories[0];

  const groupedCategories = useMemo(() => {
    const q = catSearch.toLowerCase().trim();
    const groups: Record<string, ConfigCategory[]> = {};
    for (const c of configCategories) {
      if (q && !`${c.name} ${c.code} ${c.group_name}`.toLowerCase().includes(q)) continue;
      if (!groups[c.group_name]) groups[c.group_name] = [];
      groups[c.group_name].push(c);
    }
    return groups;
  }, [configCategories, catSearch]);

  const displayedOptions = useMemo(() => {
    if (!selectedCategory) return [];
    const q = optSearch.toLowerCase().trim();
    return [...selectedCategory.options]
      .sort((a, b) => a.display_order - b.display_order)
      .filter((o) => {
        if (statusFilter === 'active' && !o.is_active) return false;
        if (statusFilter === 'inactive' && o.is_active) return false;
        if (q && !`${o.name} ${o.code} ${o.description}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [selectedCategory, optSearch, statusFilter]);

  const openAddOption = () => {
    if (!selectedCategory) return;
    const maxOrder = selectedCategory.options.reduce((m, o) => Math.max(m, o.display_order), 0);
    setEditingOpt(null);
    setOptName('');
    setOptCode('');
    setOptDesc('');
    setOptOrder(maxOrder + 10);
    setOptDefault(false);
    setOptActive(true);
    setShowOptModal(true);
  };

  const openEditOption = (opt: ConfigOption) => {
    setEditingOpt(opt);
    setOptName(opt.name);
    setOptCode(opt.code);
    setOptDesc(opt.description || '');
    setOptOrder(opt.display_order);
    setOptDefault(opt.is_default);
    setOptActive(opt.is_active);
    setShowOptModal(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await api.createConfigCategory({
        name: catName,
        code: catCode || catName.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        group_name: catGroup,
        description: catDesc,
      });
      await refreshAll();
      setSelectedCatId(created.id);
      setShowCatModal(false);
      setCatName(''); setCatCode(''); setCatDesc('');
      showToast(`Created configuration category "${created.name}"`);
    } catch (err: any) {
      showToast(err.message || 'Failed to create category', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCategory) return;
    setSaving(true);
    try {
      const generatedCode = optCode.trim() || optName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_');
      if (editingOpt) {
        await api.updateConfigOption(editingOpt.id, {
          name: optName,
          code: generatedCode,
          description: optDesc,
          display_order: Number(optOrder),
          is_default: optDefault,
          is_active: optActive,
        });
        showToast(`Updated option "${optName}"`);
      } else {
        await api.createConfigOption(selectedCategory.id, {
          name: optName,
          code: generatedCode,
          description: optDesc,
          display_order: Number(optOrder),
          is_default: optDefault,
          is_active: optActive,
        });
        showToast(`Added "${optName}" to ${selectedCategory.name}`);
      }
      await refreshAll();
      setShowOptModal(false);
    } catch (err: any) {
      showToast(err.message || 'Failed to save option', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleOptionActive = async (opt: ConfigOption) => {
    try {
      await api.updateConfigOption(opt.id, { is_active: !opt.is_active });
      await refreshAll();
      showToast(`"${opt.name}" is now ${!opt.is_active ? 'Active' : 'Inactive'}`, 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const setAsDefault = async (opt: ConfigOption) => {
    try {
      await api.updateConfigOption(opt.id, { is_default: true });
      await refreshAll();
      showToast(`"${opt.name}" set as default`);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const persistOrder = async (orderedIds: string[]) => {
    if (!selectedCategory) return;
    try {
      await api.reorderConfigOptions(selectedCategory.id, orderedIds);
      await refreshAll();
      showToast('Option order updated');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const moveOption = (index: number, delta: -1 | 1) => {
    if (!selectedCategory) return;
    const allSorted = [...selectedCategory.options].sort((a, b) => a.display_order - b.display_order);
    const target = displayedOptions[index];
    const swapPartner = displayedOptions[index + delta];
    if (!target || !swapPartner) return;

    const ids = allSorted.map((o) => o.id);
    const i1 = ids.indexOf(target.id);
    const i2 = ids.indexOf(swapPartner.id);
    [ids[i1], ids[i2]] = [ids[i2], ids[i1]];
    persistOrder(ids);
  };

  const handleDrop = (targetId: string) => {
    if (!selectedCategory || !draggedId || draggedId === targetId) return;
    const allSorted = [...selectedCategory.options].sort((a, b) => a.display_order - b.display_order);
    const ids = allSorted.map((o) => o.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, draggedId);
    setDraggedId(null);
    persistOrder(ids);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-blue-600" />
            {tx('System Configuration & Dynamic Dropdowns', 'إعدادات النظام والقوائم المنسدلة الديناميكية')}
          </h2>
          <p className="text-xs text-slate-500">
            {tx(
              'Centralized master data management. Changes take effect immediately across all forms and filters while preserving historical records.',
              'إدارة مركزية للقوائم والخيارات. تسري التغييرات فوراً مع الحفاظ على السجلات التاريخية.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowImport(true)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-blue-600" /> {tx('Import Options', 'استيراد الخيارات')}
          </button>
          <button
            onClick={() => setShowExport(true)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" /> {tx('Export Options', 'تصدير الخيارات')}
          </button>
          <button
            onClick={() => setShowCatModal(true)}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-blue-600" /> {tx('New Category', 'فئة جديدة')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Grouped Configuration Categories */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4 h-fit max-h-[78vh] flex flex-col">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={catSearch}
              onChange={(e) => setCatSearch(e.target.value)}
              placeholder="Search categories or groups..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>

          <div className="overflow-y-auto space-y-4 pr-1">
            {Object.entries(groupedCategories).map(([group, cats]) => (
              <div key={group} className="space-y-1">
                <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {group}
                </div>
                {cats.map((c) => {
                  const active = selectedCategory?.id === c.id;
                  const activeCount = c.options.filter((o) => o.is_active).length;
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedCatId(c.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/50 dark:border-blue-800 dark:text-blue-300 font-semibold'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate">{c.name}</div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">{c.code}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {activeCount}/{c.options.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Right: Category Options Manager */}
        <div className="lg:col-span-8 space-y-4">
          {selectedCategory ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                      {selectedCategory.group_name}
                    </span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                      {selectedCategory.code}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold mt-0.5">{selectedCategory.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{selectedCategory.description}</p>
                </div>
                <button
                  onClick={openAddOption}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Add Option
                </button>
              </div>

              {/* Filter Bar */}
              <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={optSearch}
                    onChange={(e) => setOptSearch(e.target.value)}
                    placeholder="Filter options by name, code, or description..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 text-xs">
                  {(['all', 'active', 'inactive'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setStatusFilter(f)}
                      className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                        statusFilter === f ? 'bg-blue-600 text-white font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Options Table with Drag-and-Drop */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-3 w-20">Order</th>
                      <th className="px-3 py-3">Option Name &amp; Code</th>
                      <th className="px-3 py-3">Description</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3">Created</th>
                      <th className="px-3 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {displayedOptions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No options found in this category. Click &ldquo;+ Add Option&rdquo; to create one.
                        </td>
                      </tr>
                    ) : (
                      displayedOptions.map((opt, idx) => (
                        <tr
                          key={opt.id}
                          draggable
                          onDragStart={() => setDraggedId(opt.id)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => handleDrop(opt.id)}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                            !opt.is_active ? 'opacity-60' : ''
                          }`}
                        >
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <GripVertical className="w-3.5 h-3.5 text-slate-400 cursor-grab" />
                              <span className="font-mono text-slate-500 w-6">{opt.display_order}</span>
                              <button
                                onClick={() => moveOption(idx, -1)}
                                disabled={idx === 0}
                                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                                title="Move Up"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                onClick={() => moveOption(idx, 1)}
                                disabled={idx === displayedOptions.length - 1}
                                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                                title="Move Down"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900 dark:text-white">
                              <span>{opt.name}</span>
                              {opt.is_default && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" /> Default
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-slate-400">{opt.code}</div>
                          </td>
                          <td className="px-3 py-3 text-slate-600 dark:text-slate-300 max-w-xs">
                            {opt.description || '—'}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <button
                              onClick={() => toggleOptionActive(opt)}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                                opt.is_active
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {opt.is_active ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                              {opt.is_active ? 'Active' : 'Inactive'}
                            </button>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap text-[11px] text-slate-500">
                            <div>{new Date(opt.created_at).toLocaleDateString()}</div>
                            <div>{opt.created_by_name || 'System'}</div>
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap space-x-2">
                            {!opt.is_default && opt.is_active && (
                              <button
                                onClick={() => setAsDefault(opt)}
                                className="text-amber-600 hover:underline font-medium cursor-pointer"
                                title="Set as default option"
                              >
                                Set Default
                              </button>
                            )}
                            <button
                              onClick={() => openEditOption(opt)}
                              className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Edit
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border p-8 text-center text-sm text-slate-500">
              Select a configuration category to manage its options.
            </div>
          )}
        </div>
      </div>

      {/* Add Category Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCategory} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 w-full max-w-md space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Create Configuration Category</h3>
              <button type="button" onClick={() => setShowCatModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <input
              required
              placeholder="Category Name (e.g. SLA Tiers)"
              value={catName}
              onChange={(e) => {
                setCatName(e.target.value);
                setCatCode(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
              }}
              className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
            />
            <input
              required
              placeholder="Unique Code (e.g. sla_tiers)"
              value={catCode}
              onChange={(e) => setCatCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm font-mono dark:bg-slate-800 dark:border-slate-700"
            />
            <input
              required
              placeholder="Group Name (e.g. General Configuration)"
              value={catGroup}
              onChange={(e) => setCatGroup(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
            />
            <textarea
              rows={2}
              placeholder="Description"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCatModal(false)} className="px-4 py-2 rounded-xl border text-xs">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                {saving ? 'Saving...' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Option Modal */}
      {showOptModal && selectedCategory && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveOption} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 w-full max-w-md space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">
                {editingOpt ? `Edit Option in ${selectedCategory.name}` : `Add Option to ${selectedCategory.name}`}
              </h3>
              <button type="button" onClick={() => setShowOptModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Option Name *</label>
              <input
                required
                placeholder="e.g. New Installation"
                value={optName}
                onChange={(e) => {
                  setOptName(e.target.value);
                  if (!editingOpt) {
                    setOptCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''));
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Unique Code *</label>
              <input
                required
                placeholder="e.g. NEW_INSTALLATION"
                value={optCode}
                onChange={(e) => setOptCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm font-mono dark:bg-slate-800 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Description</label>
              <textarea
                rows={2}
                value={optDesc}
                onChange={(e) => setOptDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-xs font-semibold mb-1">Display Order</label>
                <input
                  type="number"
                  value={optOrder}
                  onChange={(e) => setOptOrder(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div className="space-y-1.5 pt-4 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={optDefault} onChange={(e) => setOptDefault(e.target.checked)} />
                  Set as Default
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={optActive} onChange={(e) => setOptActive(e.target.checked)} />
                  Active
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowOptModal(false)} className="px-4 py-2 rounded-xl border text-xs">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                {saving ? 'Saving...' : editingOpt ? 'Save Option' : 'Add Option'}
              </button>
            </div>
          </form>
        </div>
      )}
      {showImport && <BulkImportModal moduleKey="system_config" onClose={() => setShowImport(false)} />}
      {showExport && (
        <BulkExportModal
          moduleKey="system_config"
          activeFilters={selectedCategory ? { category_code: selectedCategory.code } : {}}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
};

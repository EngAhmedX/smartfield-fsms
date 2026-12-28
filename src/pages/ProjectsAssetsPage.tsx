import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { DemoBadge, ServiceTypeBadge } from '../components/ui/Badges';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import { BulkImportModal } from '../components/import-export/BulkImportModal';
import { BulkExportModal } from '../components/import-export/BulkExportModal';
import type { HardwareAsset, Project, ServiceType, SoftwareLicense, Supplier } from '../types';
import {
  FolderKanban, HardDrive, KeyRound, Truck, Plus, Search, Upload, Download, X, Trash2,
} from 'lucide-react';

type SubTab = 'projects' | 'hardware_inventory' | 'software_licenses' | 'suppliers';

export const ProjectsAssetsPage: React.FC = () => {
  const { user, clients, users, showToast, getDefaultOptionName, tx } = useAuth();
  const [tab, setTab] = useState<SubTab>('projects');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [projectsList, setProjectsList] = useState<Project[]>([]);
  const [hardwareList, setHardwareList] = useState<HardwareAsset[]>([]);
  const [licensesList, setLicensesList] = useState<SoftwareLicense[]>([]);
  const [suppliersList, setSuppliersList] = useState<Supplier[]>([]);

  const [importModalModule, setImportModalModule] = useState<string | null>(null);
  const [exportModalModule, setExportModalModule] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Create form states
  const [pRef, setPRef] = useState('');
  const [pName, setPName] = useState('');
  const [pClientId, setPClientId] = useState(clients[0]?.id || '');
  const [pSiteId, setPSiteId] = useState('');
  const [pMgrId, setPMgrId] = useState('');
  const [pService, setPService] = useState<ServiceType>('SW and HW');
  const [pBudget, setPBudget] = useState('0');
  const [pStart, setPStart] = useState('');
  const [pEnd, setPEnd] = useState('');
  const [pDesc, setPDesc] = useState('');

  const [hTag, setHTag] = useState('');
  const [hSerial, setHSerial] = useState('');
  const [hName, setHName] = useState('');
  const [hType, setHType] = useState(getDefaultOptionName('equipment_types', 'Rack Server'));
  const [hMaker, setHMaker] = useState('');
  const [hModel, setHModel] = useState('');
  const [hSupplierId, setHSupplierId] = useState('');
  const [hCost, setHCost] = useState('0');

  const [lKey, setLKey] = useState('');
  const [lProduct, setLProduct] = useState('');
  const [lVendor, setLVendor] = useState('');
  const [lType, setLType] = useState<'Subscription' | 'Perpetual' | 'OEM' | 'Site License'>('Subscription');
  const [lSeats, setLSeats] = useState('10');
  const [lExpiry, setLExpiry] = useState('');
  const [lCost, setLCost] = useState('0');

  const [sCode, setSCode] = useState('');
  const [sName, setSName] = useState('');
  const [sCat, setSCat] = useState('Hardware & Peripherals');
  const [sContact, setSContact] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sCountry, setSCountry] = useState('');

  const canManage = user?.role === 'admin' || user?.role === 'manager';
  const isAdmin = user?.role === 'admin';

  const handleDeleteRecord = async (kind: SubTab, id: string, label: string) => {
    if (!confirm(`Permanently delete ${label}?`)) return;
    try {
      if (kind === 'projects') await api.deleteProject(id);
      else if (kind === 'hardware_inventory') await api.deleteHardwareAsset(id);
      else if (kind === 'software_licenses') await api.deleteSoftwareLicense(id);
      else if (kind === 'suppliers') await api.deleteSupplier(id);
      await loadData();
      showToast(`${label} deleted`, 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const loadData = useCallback(async () => {
    try {
      const [p, h, l, s] = await Promise.all([
        api.getProjects(),
        api.getHardwareInventory(),
        api.getSoftwareLicenses(),
        api.getSuppliers(),
      ]);
      setProjectsList(p);
      setHardwareList(h);
      setLicensesList(l);
      setSuppliersList(s);
    } catch {
      // ignore initial error
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredProjects = useMemo(() => {
    const q = search.toLowerCase().trim();
    return projectsList.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (q && !`${p.reference_number} ${p.name} ${p.client_name || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [projectsList, search, statusFilter]);

  const filteredHardware = useMemo(() => {
    const q = search.toLowerCase().trim();
    return hardwareList.filter((h) => {
      if (statusFilter && h.status !== statusFilter) return false;
      if (q && !`${h.asset_tag} ${h.serial_number} ${h.name} ${h.manufacturer} ${h.model}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [hardwareList, search, statusFilter]);

  const filteredLicenses = useMemo(() => {
    const q = search.toLowerCase().trim();
    return licensesList.filter((l) => {
      if (statusFilter && l.status !== statusFilter) return false;
      if (q && !`${l.license_key} ${l.product_name} ${l.vendor}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [licensesList, search, statusFilter]);

  const filteredSuppliers = useMemo(() => {
    const q = search.toLowerCase().trim();
    return suppliersList.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (q && !`${s.supplier_code} ${s.name} ${s.category} ${s.email}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [suppliersList, search, statusFilter]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (tab === 'projects') {
        await api.createProject({
          reference_number: pRef || undefined,
          name: pName,
          client_id: pClientId || clients[0]?.id,
          site_id: pSiteId || null,
          project_manager_id: pMgrId || null,
          service_type: pService,
          budget: Number(pBudget || 0),
          start_date: pStart,
          end_date: pEnd,
          description: pDesc,
        });
        setPRef(''); setPName(''); setPDesc('');
        showToast('Project created');
      } else if (tab === 'hardware_inventory') {
        await api.createHardwareAsset({
          asset_tag: hTag,
          serial_number: hSerial,
          name: hName,
          equipment_type: hType,
          manufacturer: hMaker,
          model: hModel,
          supplier_id: hSupplierId || null,
          unit_cost: Number(hCost || 0),
        });
        setHTag(''); setHSerial(''); setHName(''); setHMaker(''); setHModel('');
        showToast('Hardware asset added');
      } else if (tab === 'software_licenses') {
        await api.createSoftwareLicense({
          license_key: lKey,
          product_name: lProduct,
          vendor: lVendor,
          license_type: lType,
          seats_total: Number(lSeats || 1),
          expiry_date: lExpiry,
          annual_cost: Number(lCost || 0),
        });
        setLKey(''); setLProduct(''); setLVendor('');
        showToast('Software license added');
      } else if (tab === 'suppliers') {
        await api.createSupplier({
          supplier_code: sCode || undefined,
          name: sName,
          category: sCat,
          contact_person: sContact,
          phone: sPhone,
          email: sEmail,
          country: sCountry,
        });
        setSCode(''); setSName(''); setSContact(''); setSPhone(''); setSEmail(''); setSCountry('');
        showToast('Supplier created');
      }
      setShowCreateModal(false);
      await loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const tabMeta: { id: SubTab; label: string; count: number; icon: React.ReactNode }[] = [
    { id: 'projects', label: tx('Projects', 'المشاريع'), count: projectsList.length, icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'hardware_inventory', label: tx('Hardware Inventory', 'مخزون الأجهزة'), count: hardwareList.length, icon: <HardDrive className="w-4 h-4" /> },
    { id: 'software_licenses', label: tx('Software Licenses', 'تراخيص البرامج'), count: licensesList.length, icon: <KeyRound className="w-4 h-4" /> },
    { id: 'suppliers', label: tx('Suppliers', 'الموردون'), count: suppliersList.length, icon: <Truck className="w-4 h-4" /> },
  ];

  const activeFilters = { search, status: statusFilter };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{tx('Projects, Inventory & Suppliers', 'المشاريع والمخزون والموردون')}</h2>
          <p className="text-xs text-slate-500">
            {tx('Manage client projects, hardware assets, software licenses, and vendors with bulk Excel/CSV support', 'إدارة مشاريع العملاء والأجهزة وتراخيص البرامج والموردين مع دعم Excel و CSV')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <>
              <button
                onClick={() => setImportModalModule(tab)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600" /> {tx('Import', 'استيراد')}
              </button>
              <button
                onClick={() => setExportModalModule(tab)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" /> {tx('Export', 'تصدير')}
              </button>
              <button
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> {tx('Add New', 'إضافة جديد')}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-module Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabMeta.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTab(t.id); setSearch(''); setStatusFilter(''); }}
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border cursor-pointer transition ${
              tab === t.id
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.icon} {t.label}
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${tab === t.id ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>
              {t.count}
            </span>
          </button>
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
            placeholder={`Search ${tab.replace('_', ' ')}...`}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
        </div>
        <input
          type="text"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          placeholder="Filter by status..."
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
        />
      </div>

      {/* Table Content */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'projects' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Ref #</th>
                  <th className="px-4 py-3">Project Name</th>
                  <th className="px-4 py-3">Client / Site</th>
                  <th className="px-4 py-3">Manager</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Budget</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredProjects.length === 0 ? (
                  <tr><td colSpan={isAdmin ? 9 : 8} className="px-4 py-8 text-center text-slate-500">No projects found.</td></tr>
                ) : filteredProjects.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-bold text-blue-600">
                      {p.reference_number} {p.is_demo && <DemoBadge />}
                    </td>
                    <td className="px-4 py-3 font-semibold">{p.name}</td>
                    <td className="px-4 py-3">{p.client_name}{p.site_name ? ` • ${p.site_name}` : ''}</td>
                    <td className="px-4 py-3">{p.manager_name || '—'}</td>
                    <td className="px-4 py-3"><ServiceTypeBadge type={p.service_type} /></td>
                    <td className="px-4 py-3 text-slate-500">{p.start_date || '—'} → {p.end_date || '—'}</td>
                    <td className="px-4 py-3 font-semibold">${Number(p.budget || 0).toLocaleString()}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold">{p.status}</span></td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDeleteRecord('projects', p.id, `project ${p.reference_number}`)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 cursor-pointer"
                          title="Delete Project (Admin)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'hardware_inventory' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Asset Tag</th>
                  <th className="px-4 py-3">Equipment Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Serial / Model</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Deployed Client / Site</th>
                  <th className="px-4 py-3">Unit Cost</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredHardware.length === 0 ? (
                  <tr><td colSpan={isAdmin ? 9 : 8} className="px-4 py-8 text-center text-slate-500">No hardware items found.</td></tr>
                ) : filteredHardware.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-bold text-blue-600">{h.asset_tag} {h.is_demo && <DemoBadge />}</td>
                    <td className="px-4 py-3 font-semibold">{h.name}</td>
                    <td className="px-4 py-3">{h.equipment_type}</td>
                    <td className="px-4 py-3">{h.serial_number || '—'} • {h.manufacturer} {h.model}</td>
                    <td className="px-4 py-3">{h.supplier_name || '—'}</td>
                    <td className="px-4 py-3">{h.client_name ? `${h.client_name}${h.site_name ? ` (${h.site_name})` : ''}` : 'Central Warehouse'}</td>
                    <td className="px-4 py-3 font-semibold">${Number(h.unit_cost || 0).toLocaleString()}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">{h.status}</span></td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDeleteRecord('hardware_inventory', h.id, `asset ${h.asset_tag}`)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 cursor-pointer"
                          title="Delete Asset (Admin)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'software_licenses' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">License Key</th>
                  <th className="px-4 py-3">Product Name</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Seats</th>
                  <th className="px-4 py-3">Client / Site</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLicenses.length === 0 ? (
                  <tr><td colSpan={isAdmin ? 9 : 8} className="px-4 py-8 text-center text-slate-500">No software licenses found.</td></tr>
                ) : filteredLicenses.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-bold text-blue-600">{l.license_key} {l.is_demo && <DemoBadge />}</td>
                    <td className="px-4 py-3 font-semibold">{l.product_name}</td>
                    <td className="px-4 py-3">{l.vendor || '—'}</td>
                    <td className="px-4 py-3">{l.license_type}</td>
                    <td className="px-4 py-3 font-semibold">{l.seats_used} / {l.seats_total}</td>
                    <td className="px-4 py-3">{l.client_name ? `${l.client_name}${l.site_name ? ` (${l.site_name})` : ''}` : 'Unassigned Pool'}</td>
                    <td className="px-4 py-3">{l.expiry_date || 'Perpetual'}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">{l.status}</span></td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDeleteRecord('software_licenses', l.id, `license ${l.license_key}`)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 cursor-pointer"
                          title="Delete License (Admin)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'suppliers' && (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Supplier Name</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Email / Phone</th>
                  <th className="px-4 py-3">Country</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSuppliers.length === 0 ? (
                  <tr><td colSpan={isAdmin ? 8 : 7} className="px-4 py-8 text-center text-slate-500">No suppliers found.</td></tr>
                ) : filteredSuppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-bold text-blue-600">{s.supplier_code} {s.is_demo && <DemoBadge />}</td>
                    <td className="px-4 py-3 font-semibold">{s.name}</td>
                    <td className="px-4 py-3">{s.category}</td>
                    <td className="px-4 py-3">{s.contact_person || '—'}</td>
                    <td className="px-4 py-3">{s.email || '—'} &bull; {s.phone || '—'}</td>
                    <td className="px-4 py-3">{s.country || '—'}</td>
                    <td className="px-4 py-3"><span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">{s.status}</span></td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => handleDeleteRecord('suppliers', s.id, `supplier ${s.name}`)}
                          className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 cursor-pointer"
                          title="Delete Supplier (Admin)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-base">Add {tabMeta.find((t) => t.id === tab)?.label}</h3>
              <button onClick={() => setShowCreateModal(false)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleCreateSubmit} className="p-6 space-y-3 text-xs">
              {tab === 'projects' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" value={pRef} onChange={(e) => setPRef(e.target.value)} placeholder="Ref # (auto if blank)" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="text" required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Project Name *" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <select required value={pClientId} onChange={(e) => { setPClientId(e.target.value); setPSiteId(''); }} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700">
                      <option value="">Select Client *</option>
                      {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <select value={pSiteId} onChange={(e) => setPSiteId(e.target.value)} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700">
                      <option value="">Optional Site</option>
                      {(clients.find((c) => c.id === pClientId)?.sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <select value={pMgrId} onChange={(e) => setPMgrId(e.target.value)} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700">
                      <option value="">Project Manager</option>
                      {users.filter((u) => u.role === 'admin' || u.role === 'manager').map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
                    </select>
                    <DynamicSelect categoryCode="service_type" value={pService} onChange={(v) => setPService(v as ServiceType)} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="number" min="0" value={pBudget} onChange={(e) => setPBudget(e.target.value)} placeholder="Budget ($)" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="date" value={pStart} onChange={(e) => setPStart(e.target.value)} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="date" value={pEnd} onChange={(e) => setPEnd(e.target.value)} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                  <input type="text" value={pDesc} onChange={(e) => setPDesc(e.target.value)} placeholder="Project description" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                </>
              )}

              {tab === 'hardware_inventory' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" required value={hTag} onChange={(e) => setHTag(e.target.value)} placeholder="Asset Tag *" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="text" value={hSerial} onChange={(e) => setHSerial(e.target.value)} placeholder="Serial Number" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                  <input type="text" required value={hName} onChange={(e) => setHName(e.target.value)} placeholder="Equipment Name *" className="w-full px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  <div className="grid grid-cols-2 gap-3">
                    <DynamicSelect categoryCode="equipment_types" value={hType} onChange={setHType} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <select value={hSupplierId} onChange={(e) => setHSupplierId(e.target.value)} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700">
                      <option value="">Optional Supplier</option>
                      {suppliersList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <input type="text" value={hMaker} onChange={(e) => setHMaker(e.target.value)} placeholder="Manufacturer" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="text" value={hModel} onChange={(e) => setHModel(e.target.value)} placeholder="Model" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="number" min="0" value={hCost} onChange={(e) => setHCost(e.target.value)} placeholder="Unit Cost" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                </>
              )}

              {tab === 'software_licenses' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" required value={lKey} onChange={(e) => setLKey(e.target.value)} placeholder="License Key *" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="text" required value={lProduct} onChange={(e) => setLProduct(e.target.value)} placeholder="Product Name *" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" value={lVendor} onChange={(e) => setLVendor(e.target.value)} placeholder="Vendor" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <select value={lType} onChange={(e) => setLType(e.target.value as any)} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700">
                      <option value="Subscription">Subscription</option>
                      <option value="Perpetual">Perpetual</option>
                      <option value="OEM">OEM</option>
                      <option value="Site License">Site License</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <input type="number" min="1" value={lSeats} onChange={(e) => setLSeats(e.target.value)} placeholder="Total Seats" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="date" value={lExpiry} onChange={(e) => setLExpiry(e.target.value)} className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="number" min="0" value={lCost} onChange={(e) => setLCost(e.target.value)} placeholder="Annual Cost" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                </>
              )}

              {tab === 'suppliers' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" value={sCode} onChange={(e) => setSCode(e.target.value)} placeholder="Supplier Code (auto)" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="text" required value={sName} onChange={(e) => setSName(e.target.value)} placeholder="Supplier Name *" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input type="text" value={sCat} onChange={(e) => setSCat(e.target.value)} placeholder="Category" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="text" value={sContact} onChange={(e) => setSContact(e.target.value)} placeholder="Contact Person" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <input type="text" value={sPhone} onChange={(e) => setSPhone(e.target.value)} placeholder="Phone" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="email" value={sEmail} onChange={(e) => setSEmail(e.target.value)} placeholder="Email" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                    <input type="text" value={sCountry} onChange={(e) => setSCountry(e.target.value)} placeholder="Country" className="px-3 py-2 rounded-xl border dark:bg-slate-800 dark:border-slate-700" />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-3">
                <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-blue-600 text-white font-semibold text-xs cursor-pointer">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {importModalModule && (
        <BulkImportModal moduleKey={importModalModule} onClose={() => setImportModalModule(null)} onCompleted={loadData} />
      )}
      {exportModalModule && (
        <BulkExportModal moduleKey={exportModalModule} activeFilters={activeFilters} onClose={() => setExportModalModule(null)} />
      )}
    </div>
  );
};

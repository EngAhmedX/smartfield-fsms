import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { DemoBadge, ServiceTypeBadge, StatusBadge } from '../components/ui/Badges';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import { BulkImportModal } from '../components/import-export/BulkImportModal';
import { BulkExportModal } from '../components/import-export/BulkExportModal';
import type { Client, ServiceType, Site } from '../types';
import { Building2, MapPin, Plus, Cpu, Code2, History, X, Phone, Mail, Upload, Download, Trash2 } from 'lucide-react';

export const ClientsSitesPage: React.FC<{ onOpenVisit?: (visitId: string) => void }> = ({ onOpenVisit }) => {
  const { user, clients, visits, getDefaultOptionName, refreshAll, showToast, tx } = useAuth();
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [showClientModal, setShowClientModal] = useState(false);
  const [showSiteModal, setShowSiteModal] = useState(false);
  const [importModule, setImportModule] = useState<'clients' | 'sites' | null>(null);
  const [exportModule, setExportModule] = useState<'clients' | 'sites' | null>(null);
  const canImportMaster = user?.role === 'admin' || user?.role === 'manager';
  const isAdmin = user?.role === 'admin';

  const handleDeleteClient = async (client: Client) => {
    if (!confirm(`Delete client "${client.name}"?`)) return;
    try {
      await api.deleteClient(client.id, false);
      await refreshAll();
      setSelectedClientId('');
      showToast(`Client "${client.name}" deleted`, 'info');
    } catch (err: any) {
      if (err.message?.includes('force-delete') || err.message?.includes('site(s)')) {
        if (confirm(`${err.message}\n\nClick OK to permanently delete this client and ALL linked sites, projects, visits, and tickets.`)) {
          try {
            await api.deleteClient(client.id, true);
            await refreshAll();
            setSelectedClientId('');
            showToast(`Client "${client.name}" and linked records deleted`, 'info');
          } catch (err2: any) {
            showToast(err2.message, 'error');
          }
        }
      } else {
        showToast(err.message, 'error');
      }
    }
  };

  const handleDeleteSite = async (site: Site) => {
    if (!confirm(`Delete site "${site.name}"?`)) return;
    try {
      await api.deleteSite(site.id, false);
      if (selectedSiteId === site.id) setSelectedSiteId('');
      await refreshAll();
      showToast(`Site "${site.name}" deleted`, 'info');
    } catch (err: any) {
      if (err.message?.includes('Force-delete') || err.message?.includes('visit(s)')) {
        if (confirm(`${err.message}\n\nClick OK to permanently delete this site and its linked visits/tickets.`)) {
          try {
            await api.deleteSite(site.id, true);
            if (selectedSiteId === site.id) setSelectedSiteId('');
            await refreshAll();
            showToast(`Site "${site.name}" deleted`, 'info');
          } catch (err2: any) {
            showToast(err2.message, 'error');
          }
        }
      } else {
        showToast(err.message, 'error');
      }
    }
  };

  // Client Form State
  const [cName, setCName] = useState('');
  const [cIndustry, setCIndustry] = useState(getDefaultOptionName('client_industry', 'Financial Services'));
  const [cContact, setCContact] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cAddress, setCAddress] = useState('');

  // Site Form State
  const [sName, setSName] = useState('');
  const [sAddress, setSAddress] = useState('');
  const [sLat, setSLat] = useState('');
  const [sLng, setSLng] = useState('');
  const [sContact, setSContact] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sServices, setSServices] = useState<ServiceType>(getDefaultOptionName('service_type', 'SW and HW') as ServiceType);
  const [sType, setSType] = useState(getDefaultOptionName('site_types', 'Branch Office'));
  const [sCategory, setSCategory] = useState(getDefaultOptionName('site_categories', 'Tier 1 — Mission Critical'));
  const [sSoftware, setSSoftware] = useState('');
  const [sHardware, setSHardware] = useState('');
  const [sNotes, setSNotes] = useState('');

  const selectedClient: Client | undefined = clients.find((c) => c.id === selectedClientId) || clients[0];

  const clientVisitHistory = useMemo(() => {
    if (!selectedClient) return [];
    return visits.filter((v) => {
      if (v.client_id !== selectedClient.id) return false;
      if (selectedSiteId && v.site_id !== selectedSiteId) return false;
      return true;
    });
  }, [visits, selectedClient, selectedSiteId]);

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createClient({
        name: cName,
        industry: cIndustry,
        contact_person: cContact,
        phone: cPhone,
        email: cEmail,
        address: cAddress,
      });
      await refreshAll();
      setSelectedClientId(created.id);
      setShowClientModal(false);
      setCName(''); setCIndustry(''); setCContact(''); setCPhone(''); setCEmail(''); setCAddress('');
      showToast(`Client "${created.name}" created`);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    try {
      await api.createSite({
        client_id: selectedClient.id,
        name: sName,
        address: sAddress,
        gps_lat: sLat ? Number(sLat) : null,
        gps_lng: sLng ? Number(sLng) : null,
        contact_person: sContact,
        contact_phone: sPhone,
        supported_services: sServices,
        site_type: sType,
        site_category: sCategory,
        installed_software: sSoftware.split(',').map((s) => s.trim()).filter(Boolean),
        installed_hardware: sHardware.split(',').map((s) => s.trim()).filter(Boolean),
        notes: sNotes,
      });
      await refreshAll();
      setShowSiteModal(false);
      setSName(''); setSAddress(''); setSLat(''); setSLng(''); setSContact(''); setSPhone(''); setSSoftware(''); setSHardware(''); setSNotes('');
      showToast('Site added successfully');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{tx('Clients & Sites Directory', 'دليل العملاء والمواقع')}</h2>
          <p className="text-xs text-slate-500">
            {tx('Manage enterprise accounts, branch sites, installed SW/HW assets, and visit history', 'إدارة حسابات العملاء والفروع والأنظمة المثبتة وسجل الزيارات')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canImportMaster && (
            <>
              <button
                onClick={() => setImportModule('clients')}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600" /> {tx('Import Clients', 'استيراد العملاء')}
              </button>
              <button
                onClick={() => setImportModule('sites')}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600" /> {tx('Import Sites', 'استيراد المواقع')}
              </button>
            </>
          )}
          <button
            onClick={() => setExportModule('clients')}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" /> {tx('Export Clients', 'تصدير العملاء')}
          </button>
          <button
            onClick={() => setExportModule('sites')}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" /> {tx('Export Sites', 'تصدير المواقع')}
          </button>
          <button
            onClick={() => setShowClientModal(true)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> {tx('Add Client', 'إضافة عميل')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Clients List */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2 h-fit">
          <div className="px-2 py-1 text-xs font-semibold uppercase text-slate-400">
            Accounts ({clients.length})
          </div>
          {clients.map((c) => {
            const active = selectedClient?.id === c.id;
            return (
              <button
                key={c.id}
                onClick={() => { setSelectedClientId(c.id); setSelectedSiteId(''); }}
                className={`w-full text-left p-3.5 rounded-xl border transition cursor-pointer ${
                  active
                    ? 'bg-blue-50/70 border-blue-200 dark:bg-blue-950/40 dark:border-blue-800'
                    : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                    {c.name}
                  </span>
                  {Boolean(c.is_demo) && <DemoBadge />}
                </div>
                <div className="text-xs text-slate-500 mt-1">{c.industry} &bull; {c.sites.length} site(s)</div>
              </button>
            );
          })}
        </div>

        {/* Client Detail + Sites + Visit History */}
        {selectedClient && (
          <div className="lg:col-span-2 space-y-6">
            {/* Client Summary Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold">{selectedClient.name}</h3>
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {selectedClient.account_status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{selectedClient.industry} &bull; {selectedClient.address}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowSiteModal(true)}
                    className="px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Site / Branch
                  </button>
                  {isAdmin && (
                    <button
                      onClick={() => handleDeleteClient(selectedClient)}
                      className="px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      title="Delete Client (Admin)"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-6 text-xs text-slate-600 dark:text-slate-300">
                <span><strong>Primary Contact:</strong> {selectedClient.contact_person}</span>
                <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {selectedClient.phone}</span>
                <span className="flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> {selectedClient.email}</span>
              </div>
            </div>

            {/* Sites Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {selectedClient.sites.map((site: Site) => {
                const isSelected = selectedSiteId === site.id;
                return (
                  <div
                    key={site.id}
                    onClick={() => setSelectedSiteId(isSelected ? '' : site.id)}
                    className={`bg-white dark:bg-slate-900 rounded-2xl border p-4 shadow-sm cursor-pointer transition ${
                      isSelected ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm">{site.name}</div>
                      <div className="flex items-center gap-1.5">
                        <ServiceTypeBadge type={site.supported_services} />
                        {isAdmin && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSite(site);
                            }}
                            className="p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 cursor-pointer"
                            title="Delete Site (Admin)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{site.address}</span>
                    </div>
                    {site.gps_lat && (
                      <div className="text-[11px] font-mono text-slate-400 mt-1">
                        GPS: {site.gps_lat}, {site.gps_lng}
                      </div>
                    )}
                    <div className="mt-3 space-y-1.5 text-xs">
                      <div className="flex items-start gap-1.5">
                        <Code2 className="w-3.5 h-3.5 text-violet-600 shrink-0 mt-0.5" />
                        <span className="text-slate-600 dark:text-slate-300">
                          <strong>SW:</strong> {site.installed_software.join(', ') || 'None'}
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-cyan-600 shrink-0 mt-0.5" />
                        <span className="text-slate-600 dark:text-slate-300">
                          <strong>HW:</strong> {site.installed_hardware.join(', ') || 'None'}
                        </span>
                      </div>
                    </div>
                    {site.notes && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
                        {site.notes}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Visit History */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="font-semibold text-sm flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-600" />
                  Support Visit History ({clientVisitHistory.length})
                  {selectedSiteId && (
                    <button
                      onClick={() => setSelectedSiteId('')}
                      className="text-xs text-blue-600 hover:underline ml-2 cursor-pointer"
                    >
                      Show all sites
                    </button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Ref #</th>
                      <th className="px-4 py-2.5">Site</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Engineer</th>
                      <th className="px-4 py-2.5">Service</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {clientVisitHistory.map((v) => (
                      <tr
                        key={v.id}
                        onClick={() => onOpenVisit?.(v.id)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold text-blue-600">{v.reference_number}</td>
                        <td className="px-4 py-2.5">{v.site_name}</td>
                        <td className="px-4 py-2.5">{v.visit_date}</td>
                        <td className="px-4 py-2.5">{v.engineer_name}</td>
                        <td className="px-4 py-2.5"><ServiceTypeBadge type={v.service_type} /></td>
                        <td className="px-4 py-2.5"><StatusBadge status={v.status} overdue={v.is_overdue} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add Client Modal */}
      {showClientModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateClient} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 w-full max-w-md space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Add New Client</h3>
              <button type="button" onClick={() => setShowClientModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <input required placeholder="Client Name" value={cName} onChange={(e) => setCName(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <div>
              <label className="block text-xs font-semibold mb-1">Industry</label>
              <DynamicSelect categoryCode="client_industry" value={cIndustry} onChange={setCIndustry} />
            </div>
            <input required placeholder="Contact Person" value={cContact} onChange={(e) => setCContact(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <input required placeholder="Phone Number" value={cPhone} onChange={(e) => setCPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <input required type="email" placeholder="Email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <input required placeholder="HQ Address" value={cAddress} onChange={(e) => setCAddress(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowClientModal(false)} className="px-4 py-2 rounded-xl border text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">Save Client</button>
            </div>
          </form>
        </div>
      )}

      {/* Add Site Modal */}
      {showSiteModal && selectedClient && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateSite} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 w-full max-w-lg space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Add Site for {selectedClient.name}</h3>
              <button type="button" onClick={() => setShowSiteModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <input required placeholder="Site / Branch Name" value={sName} onChange={(e) => setSName(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <input required placeholder="Site Address" value={sAddress} onChange={(e) => setSAddress(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="GPS Latitude (optional)" value={sLat} onChange={(e) => setSLat(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
              <input placeholder="GPS Longitude (optional)" value={sLng} onChange={(e) => setSLng(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Site Contact Person" value={sContact} onChange={(e) => setSContact(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
              <input required placeholder="Site Contact Phone" value={sPhone} onChange={(e) => setSPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Supported Services</label>
                <DynamicSelect
                  categoryCode="service_type"
                  value={sServices}
                  onChange={(val) => setSServices(val as ServiceType)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Site Type</label>
                <DynamicSelect categoryCode="site_types" value={sType} onChange={setSType} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Site Category</label>
                <DynamicSelect categoryCode="site_categories" value={sCategory} onChange={setSCategory} />
              </div>
            </div>
            <input placeholder="Installed Software (comma-separated)" value={sSoftware} onChange={(e) => setSSoftware(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <input placeholder="Installed Hardware (comma-separated)" value={sHardware} onChange={(e) => setSHardware(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <textarea rows={2} placeholder="Additional Site Notes" value={sNotes} onChange={(e) => setSNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowSiteModal(false)} className="px-4 py-2 rounded-xl border text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold">Save Site</button>
            </div>
          </form>
        </div>
      )}
      {importModule && (
        <BulkImportModal moduleKey={importModule} onClose={() => setImportModule(null)} />
      )}
      {exportModule && (
        <BulkExportModal
          moduleKey={exportModule}
          activeFilters={exportModule === 'sites' && selectedClient ? { client_id: selectedClient.id } : {}}
          onClose={() => setExportModule(null)}
        />
      )}
    </div>
  );
};

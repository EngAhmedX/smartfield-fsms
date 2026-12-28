import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { extractPaletteFromImage } from '../lib/colorExtractor';
import { RoleBadge, ServiceTypeBadge } from '../components/ui/Badges';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import { BulkImportModal } from '../components/import-export/BulkImportModal';
import { BulkExportModal } from '../components/import-export/BulkExportModal';
import type { AuditLog, BrandConfig, ServiceType, User, UserRole, WhatsAppConfig, WhatsAppLog } from '../types';
import {
  Users, Shield, Sliders, Trash2, Plus, X, Edit3, MessageSquare,
  Send, RefreshCw, ExternalLink, CheckCircle2, Phone, Palette, Upload, Download, RotateCcw,
} from 'lucide-react';

const DEFAULT_WA_CONFIG: WhatsAppConfig = {
  enabled: true,
  provider: 'meta_cloud',
  graph_version: 'v21.0',
  phone_number_id: '',
  access_token: '',
  language_code: 'en_US',
  template_assigned: 'fsms_visit_assigned',
  template_rescheduled: 'fsms_visit_rescheduled',
  template_cancelled: 'fsms_visit_cancelled',
  notify_on_assigned: true,
  notify_on_rescheduled: true,
  notify_on_cancelled: true,
};

export const AdminPage: React.FC = () => {
  const { user, users, visits, weights, whatsappConfig, brand, setBrand, refreshAll, showToast, tx } = useAuth();
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [deleteUserVisitsCount, setDeleteUserVisitsCount] = useState(0);
  const [reassignEngineerId, setReassignEngineerId] = useState('');
  const [forceDeleteUserVisits, setForceDeleteUserVisits] = useState(false);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [waLogs, setWaLogs] = useState<WhatsAppLog[]>([]);
  const [localWeights, setLocalWeights] = useState(weights);
  const [localBrand, setLocalBrand] = useState<BrandConfig>(brand);
  const [autoExtractPalette, setAutoExtractPalette] = useState(true);
  const [waConfig, setWaConfig] = useState<WhatsAppConfig>(whatsappConfig || DEFAULT_WA_CONFIG);
  const [testPhone, setTestPhone] = useState(user?.phone || '+15550201');
  const [sendingTest, setSendingTest] = useState(false);

  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showClearDemoModal, setShowClearDemoModal] = useState(false);
  const [clearLinkedTest, setClearLinkedTest] = useState(false);
  const [clearDemoUsers, setClearDemoUsers] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [showImportEngineers, setShowImportEngineers] = useState(false);
  const [showExportEngineers, setShowExportEngineers] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Engineer123!');
  const [phone, setPhone] = useState('');
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('Field Operations');
  const [role, setRole] = useState<UserRole>('engineer');
  const [spec, setSpec] = useState<ServiceType>('SW and HW');

  const isAdmin = user?.role === 'admin';

  const loadLogs = () => {
    api.getAuditLogs().then(setAuditLogs).catch(() => {});
    api.getWhatsAppLogs().then(setWaLogs).catch(() => {});
  };

  useEffect(() => {
    loadLogs();
  }, [users]);

  useEffect(() => {
    if (whatsappConfig) setWaConfig(whatsappConfig);
  }, [whatsappConfig]);

  useEffect(() => {
    setLocalBrand(brand);
  }, [brand]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let nextBrand = await api.uploadBrandLogo(file);
      if (autoExtractPalette) {
        const extracted = await extractPaletteFromImage(file);
        if (extracted) {
          nextBrand = await api.updateBrand({
            ...nextBrand,
            primary_color: extracted.primary,
            secondary_color: extracted.secondary,
            accent_color: extracted.accent,
          });
          showToast('Company logo uploaded & theme colors extracted from logo!');
        } else {
          showToast('Company logo uploaded');
        }
      } else {
        showToast('Company logo uploaded');
      }
      setBrand(nextBrand);
      setLocalBrand(nextBrand);
    } catch (err: any) {
      showToast(err.message || 'Logo upload failed', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await api.updateBrand(localBrand);
      setBrand(updated);
      setLocalBrand(updated);
      showToast('Company branding & color palette saved');
    } catch (err: any) {
      showToast(err.message || 'Failed to save branding', 'error');
    }
  };

  const handleResetBrand = async () => {
    try {
      const reset = await api.updateBrand({
        company_name: 'Smart Scientific Solutions 3S',
        platform_name: 'SmartField',
        tagline: 'Smart Scientific Solutions (3S) • Field Service Operations',
        logo_url: '/3s-logo.jpg',
        primary_color: '#0F94A4',
        secondary_color: '#0E2430',
        accent_color: '#EC5A29',
      });
      setBrand(reset);
      setLocalBrand(reset);
      showToast('Branding reset to Smart Scientific Solutions 3S theme', 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const openCreateModal = () => {
    setEditingUser(null);
    setFullName('');
    setEmail('');
    setPassword('Engineer123!');
    setPhone('');
    setWhatsappOptIn(true);
    setJobTitle('');
    setDepartment('Field Operations');
    setRole('engineer');
    setSpec('SW and HW');
    setShowUserModal(true);
  };

  const openEditModal = (u: User) => {
    setEditingUser(u);
    setFullName(u.full_name);
    setEmail(u.email);
    setPassword('');
    setPhone(u.phone || '');
    setWhatsappOptIn(u.whatsapp_opt_in ?? true);
    setJobTitle(u.job_title || '');
    setDepartment(u.department || 'Field Operations');
    setRole(u.role);
    setSpec(u.specialization);
    setShowUserModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingUser) {
        await api.updateUser(editingUser.id, {
          full_name: fullName,
          email,
          phone,
          whatsapp_opt_in: whatsappOptIn,
          job_title: jobTitle,
          department,
          role,
          specialization: spec,
          ...(password.trim() ? { password: password.trim() } : {}),
        });
        showToast(`Updated ${fullName}`);
      } else {
        await api.createUser({
          full_name: fullName,
          email,
          password,
          phone,
          whatsapp_opt_in: whatsappOptIn,
          job_title: jobTitle,
          department,
          role,
          specialization: spec,
        });
        showToast('User created');
      }
      await refreshAll();
      setShowUserModal(false);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const toggleUserActive = async (id: string, current: boolean | number) => {
    try {
      await api.updateUser(id, { is_active: !current });
      await refreshAll();
      showToast('User status updated');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const openDeleteUserModal = (u: User) => {
    const count = visits.filter((v) => v.assigned_engineer_id === u.id).length;
    const replacement = users.find((candidate) => candidate.id !== u.id && candidate.role === 'engineer' && candidate.is_active)
      || users.find((candidate) => candidate.id !== u.id && candidate.is_active);
    setDeletingUser(u);
    setDeleteUserVisitsCount(count);
    setReassignEngineerId(replacement?.id || '');
    setForceDeleteUserVisits(false);
  };

  const handleConfirmDeleteUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletingUser) return;
    setDeletingBusy(true);
    try {
      await api.deleteUser(deletingUser.id, {
        reassign_to_engineer_id: deleteUserVisitsCount > 0 && !forceDeleteUserVisits ? reassignEngineerId || undefined : undefined,
        force_delete_visits: deleteUserVisitsCount > 0 ? forceDeleteUserVisits : false,
      });
      await refreshAll();
      showToast(`Employee "${deletingUser.full_name}" deleted`, 'info');
      setDeletingUser(null);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  const saveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.updateSetting('leaderboard_weights', localWeights);
      await refreshAll();
      showToast('Leaderboard criteria weights saved');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const saveWhatsAppConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.updateSetting('whatsapp_config', waConfig);
      await refreshAll();
      showToast('Meta WhatsApp Cloud API settings saved');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleSendTest = async () => {
    setSendingTest(true);
    try {
      const log = await api.sendTestWhatsApp(testPhone, user?.full_name);
      loadLogs();
      showToast(
        log.status === 'sent'
          ? `Test WhatsApp sent via Meta Cloud API (${log.provider_message_id || 'OK'})`
          : `Logged test WhatsApp (${log.status})`
      );
    } catch (err: any) {
      showToast(err.message || 'Test send failed', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const handleResend = async (logId: string) => {
    try {
      const log = await api.resendWhatsAppLog(logId);
      loadLogs();
      showToast(`Resent (${log.status})`);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleClearDemo = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setClearingDemo(true);
    try {
      const res = await api.clearDemoData({
        include_linked_test_records: clearLinkedTest,
        include_demo_users: clearDemoUsers,
      });
      await refreshAll();
      loadLogs();
      if (res.requires_force) {
        setClearLinkedTest(true);
        showToast(
          `${res.remaining_demo_clients} demo client(s) / ${res.remaining_demo_sites} demo site(s) are still linked to test visits or tickets. Enable "Also delete linked test visits & tickets" to remove them.`,
          'info'
        );
      } else {
        setShowClearDemoModal(false);
        showToast('Demo data cleared successfully');
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to clear demo data', 'error');
    } finally {
      setClearingDemo(false);
    }
  };

  const waStatusBadge = (status: WhatsAppLog['status']) => {
    const map: Record<WhatsAppLog['status'], string> = {
      sent: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300',
      simulated: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300',
      failed: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300',
      skipped: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300',
    };
    return (
      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${map[status]}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{tx('Administration, WhatsApp & Audit Logs', 'الإدارة والموظفون والواتساب وسجل التدقيق')}</h2>
          <p className="text-xs text-slate-500">
            {tx(
              'Manage employee profiles, Meta WhatsApp Cloud API integration, leaderboard criteria, and audit trail',
              'إدارة حسابات الموظفين، وتكامل Meta WhatsApp، ومعايير الترتيب، وسجل العمليات'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowExportEngineers(true)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" /> {tx('Export Employees', 'تصدير الموظفين')}
          </button>
          {isAdmin && (
            <>
              <button
                onClick={() => setShowImportEngineers(true)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-blue-600" /> {tx('Import Employees', 'استيراد الموظفين')}
              </button>
              <button
                onClick={() => setShowClearDemoModal(true)}
                className="px-3.5 py-2 rounded-xl border border-amber-300 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> {tx('Clear Demo Data', 'مسح البيانات التجريبية')}
              </button>
              <button
                onClick={openCreateModal}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> {tx('Add Employee', 'إضافة موظف')}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-600" /> {tx('Employees & Engineers', 'الموظفون والمهندسون')} ({users.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">{tx('Name', 'الاسم')}</th>
                <th className="px-4 py-3">{tx('Email', 'البريد الإلكتروني')}</th>
                <th className="px-4 py-3">{tx('WhatsApp Phone', 'رقم الواتساب')}</th>
                <th className="px-4 py-3">{tx('Role', 'الدور')}</th>
                <th className="px-4 py-3">{tx('Specialty', 'التخصص')}</th>
                <th className="px-4 py-3">{tx('Status', 'الحالة')}</th>
                {isAdmin && <th className="px-4 py-3 text-end">{tx('Action', 'إجراء')}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      {u.avatar_url ? (
                        <img
                          src={u.avatar_url}
                          alt={u.full_name}
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-semibold text-xs shrink-0">
                          {u.full_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                        </div>
                      )}
                      <div>
                        <div className="font-medium">{u.full_name}</div>
                        {u.job_title && <div className="text-[11px] text-slate-400">{u.job_title}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{u.email}</td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-mono flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-emerald-600" />
                      {u.phone || <span className="text-slate-400">Not set</span>}
                    </div>
                    <span className={`text-[10px] font-medium ${u.whatsapp_opt_in !== false ? 'text-emerald-600' : 'text-slate-400'}`}>
                      {u.whatsapp_opt_in !== false ? 'WA Opted-in' : 'WA Opted-out'}
                    </span>
                  </td>
                  <td className="px-4 py-3"><RoleBadge role={u.role} /></td>
                  <td className="px-4 py-3"><ServiceTypeBadge type={u.specialization} /></td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {u.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => openEditModal(u)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        disabled={u.id === user?.id}
                        onClick={() => toggleUserActive(u.id, u.is_active)}
                        className="text-xs font-medium text-blue-600 hover:underline disabled:opacity-40 cursor-pointer"
                      >
                        {u.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        disabled={u.id === user?.id}
                        onClick={() => openDeleteUserModal(u)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline disabled:opacity-30 cursor-pointer"
                        title="Delete Employee (Admin)"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Meta WhatsApp Business Cloud API Integration */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="font-semibold text-sm">Meta WhatsApp Business Cloud API Integration</h3>
              <p className="text-xs text-slate-500">
                Automatically notifies assigned engineers via Meta Graph API on visit assignment, reschedule, and cancellation.
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
              waConfig.has_access_token && waConfig.phone_number_id
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
            }`}
          >
            {waConfig.has_access_token && waConfig.phone_number_id
              ? 'Live Meta Cloud API Connected'
              : 'Simulation Outbox Active (Add Meta Keys to Send Live)'}
          </span>
        </div>

        <form onSubmit={saveWhatsAppConfig} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Phone Number ID</label>
              <input
                disabled={!isAdmin}
                value={waConfig.phone_number_id}
                onChange={(e) => setWaConfig({ ...waConfig, phone_number_id: e.target.value })}
                placeholder="e.g. 104589234567890"
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono dark:bg-slate-800 dark:border-slate-700 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Permanent Access Token</label>
              <input
                disabled={!isAdmin}
                type="password"
                value={waConfig.access_token}
                onChange={(e) => setWaConfig({ ...waConfig, access_token: e.target.value })}
                placeholder="EAAG..."
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono dark:bg-slate-800 dark:border-slate-700 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Graph API Version</label>
              <input
                disabled={!isAdmin}
                value={waConfig.graph_version}
                onChange={(e) => setWaConfig({ ...waConfig, graph_version: e.target.value })}
                placeholder="v21.0"
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono dark:bg-slate-800 dark:border-slate-700 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Template Language Code</label>
              <input
                disabled={!isAdmin}
                value={waConfig.language_code}
                onChange={(e) => setWaConfig({ ...waConfig, language_code: e.target.value })}
                placeholder="en_US"
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono dark:bg-slate-800 dark:border-slate-700 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Assigned Template Name</label>
              <input
                disabled={!isAdmin}
                value={waConfig.template_assigned}
                onChange={(e) => setWaConfig({ ...waConfig, template_assigned: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono dark:bg-slate-800 dark:border-slate-700 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Rescheduled Template Name</label>
              <input
                disabled={!isAdmin}
                value={waConfig.template_rescheduled}
                onChange={(e) => setWaConfig({ ...waConfig, template_rescheduled: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono dark:bg-slate-800 dark:border-slate-700 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Cancelled Template Name</label>
              <input
                disabled={!isAdmin}
                value={waConfig.template_cancelled}
                onChange={(e) => setWaConfig({ ...waConfig, template_cancelled: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border text-xs font-mono dark:bg-slate-800 dark:border-slate-700 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5 font-medium cursor-pointer">
                <input
                  disabled={!isAdmin}
                  type="checkbox"
                  checked={waConfig.enabled}
                  onChange={(e) => setWaConfig({ ...waConfig, enabled: e.target.checked })}
                />
                Integration Enabled
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  disabled={!isAdmin}
                  type="checkbox"
                  checked={waConfig.notify_on_assigned}
                  onChange={(e) => setWaConfig({ ...waConfig, notify_on_assigned: e.target.checked })}
                />
                On Assigned
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  disabled={!isAdmin}
                  type="checkbox"
                  checked={waConfig.notify_on_rescheduled}
                  onChange={(e) => setWaConfig({ ...waConfig, notify_on_rescheduled: e.target.checked })}
                />
                On Rescheduled
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  disabled={!isAdmin}
                  type="checkbox"
                  checked={waConfig.notify_on_cancelled}
                  onChange={(e) => setWaConfig({ ...waConfig, notify_on_cancelled: e.target.checked })}
                />
                On Cancelled
              </label>
            </div>

            {isAdmin && (
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Save WhatsApp Settings
              </button>
            )}
          </div>
        </form>

        {/* Send Test Message */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <input
            type="tel"
            value={testPhone}
            onChange={(e) => setTestPhone(e.target.value)}
            placeholder="+15550201"
            className="px-3 py-2 rounded-xl border text-xs font-mono dark:bg-slate-800 dark:border-slate-700 w-48"
          />
          <button
            type="button"
            disabled={sendingTest}
            onClick={handleSendTest}
            className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> {sendingTest ? 'Sending...' : 'Send Test WhatsApp'}
          </button>
        </div>
      </div>

      {/* WhatsApp Delivery Outbox */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="font-semibold text-sm flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-600" />
            WhatsApp Outbox &amp; Delivery Log ({waLogs.length})
          </div>
          <button onClick={loadLogs} className="text-xs text-blue-600 hover:underline flex items-center gap-1 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500 sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Time</th>
                <th className="px-4 py-2.5">Event</th>
                <th className="px-4 py-2.5">Recipient</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Message</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {waLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No WhatsApp dispatches logged yet. Create, reassign, reschedule, or cancel a visit (or send a test message).
                  </td>
                </tr>
              ) : (
                waLogs.map((log) => {
                  const digits = log.recipient_phone.replace(/[^\d]/g, '');
                  return (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 uppercase font-semibold text-blue-600">{log.event_type}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium">{log.recipient_name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{log.recipient_phone}</div>
                      </td>
                      <td className="px-4 py-2.5">{waStatusBadge(log.status)}</td>
                      <td className="px-4 py-2.5 max-w-md">
                        <div className="truncate text-slate-700 dark:text-slate-300" title={log.message_body}>
                          {log.message_body}
                        </div>
                        {log.error_message && (
                          <div className="text-[11px] text-slate-400 truncate" title={log.error_message}>
                            {log.error_message}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-2">
                        {digits.length >= 7 && (
                          <a
                            href={`https://wa.me/${digits}?text=${encodeURIComponent(log.message_body)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-600 hover:underline"
                            title="Open in WhatsApp"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> wa.me
                          </a>
                        )}
                        <button
                          onClick={() => handleResend(log.id)}
                          className="text-blue-600 hover:underline font-medium cursor-pointer"
                        >
                          Resend
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Company Branding, Logo & Theme Customizer */}
      {isAdmin && (
        <form onSubmit={handleSaveBrand} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Palette className="w-5 h-5 text-blue-600" />
              <div>
                <h3 className="font-semibold text-sm">Company Branding, Logo &amp; Theme Palette</h3>
                <p className="text-xs text-slate-500">
                  Upload your company logo to display on the Login Page &amp; Sidebar and automatically match the UI color palette.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetBrand}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Default
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
            {/* Logo Uploader */}
            <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 space-y-3">
              <div className="flex items-center gap-3">
                {localBrand.logo_url ? (
                  <img
                    src={localBrand.logo_url}
                    alt={localBrand.platform_name}
                    className="h-12 max-w-[140px] object-contain rounded-lg bg-white p-1 border"
                  />
                ) : (
                  <div
                    className="w-12 h-12 rounded-xl text-white flex items-center justify-center font-bold text-base"
                    style={{ backgroundColor: localBrand.primary_color }}
                  >
                    SF
                  </div>
                )}
                <div className="text-xs">
                  <div className="font-semibold">Company Logo</div>
                  <div className="text-slate-400">PNG, JPG, SVG, or WebP</div>
                </div>
              </div>

              <label className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-blue-600" /> Upload Company Logo
                <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              </label>

              <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoExtractPalette}
                  onChange={(e) => setAutoExtractPalette(e.target.checked)}
                />
                Auto-extract color palette from uploaded logo
              </label>
            </div>

            {/* Platform Name, Company Name & Tagline */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Company Name</label>
                <input
                  value={localBrand.company_name || ''}
                  onChange={(e) => setLocalBrand({ ...localBrand, company_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Platform Name</label>
                <input
                  value={localBrand.platform_name}
                  onChange={(e) => setLocalBrand({ ...localBrand, platform_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Login Tagline</label>
                <input
                  value={localBrand.tagline}
                  onChange={(e) => setLocalBrand({ ...localBrand, tagline: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
            </div>

            {/* Color Palette Pickers */}
            <div className="space-y-2.5">
              {[
                { key: 'primary_color', label: 'Primary Color (Buttons & Active)' },
                { key: 'secondary_color', label: 'Secondary Color (Login Hero)' },
                { key: 'accent_color', label: 'Accent Color (Highlights)' },
              ].map((c) => (
                <div key={c.key} className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{c.label}</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={(localBrand as any)[c.key]}
                      onChange={(e) => setLocalBrand({ ...localBrand, [c.key]: e.target.value })}
                      className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={(localBrand as any)[c.key]}
                      onChange={(e) => setLocalBrand({ ...localBrand, [c.key]: e.target.value })}
                      className="w-22 px-2 py-1 rounded-lg border text-xs font-mono dark:bg-slate-800 dark:border-slate-700"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer">
              Apply Branding &amp; Theme
            </button>
          </div>
        </form>
      )}

      {/* Leaderboard Weights */}
      {isAdmin && (
        <form onSubmit={saveWeights} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Sliders className="w-4 h-4 text-blue-600" /> Configurable Engineer Leaderboard Criteria Weights (%)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { key: 'completion_rate', label: 'Completion Rate %' },
              { key: 'csat', label: 'Customer Satisfaction %' },
              { key: 'resolved_issues', label: 'Resolved Issues %' },
              { key: 'on_time_speed', label: 'Completion Speed %' },
            ].map((item) => (
              <div key={item.key}>
                <label className="block text-xs font-medium text-slate-500 mb-1">{item.label}</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={(localWeights as any)[item.key]}
                  onChange={(e) => setLocalWeights({ ...localWeights, [item.key]: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer">
              Save Ranking Criteria
            </button>
          </div>
        </form>
      )}

      {/* Audit Logs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-600" /> Security &amp; Operations Audit Log
        </div>
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500 sticky top-0">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Entity</th>
                <th className="px-4 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-500">{new Date(log.created_at).toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-medium">{log.actor_name}</td>
                  <td className="px-4 py-2.5 uppercase text-[10px] font-semibold">{log.actor_role}</td>
                  <td className="px-4 py-2.5 font-mono text-blue-600">{log.action}</td>
                  <td className="px-4 py-2.5">{log.entity_type} ({log.entity_id})</td>
                  <td className="px-4 py-2.5 text-slate-500 truncate max-w-xs">{JSON.stringify(log.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Clear Demo Data Modal */}
      {showClearDemoModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleClearDemo} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 w-full max-w-md space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base flex items-center gap-2 text-amber-700 dark:text-amber-300">
                <Trash2 className="w-4 h-4" /> Clear Demo Data
              </h3>
              <button type="button" onClick={() => setShowClearDemoModal(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Demo clients and sites cannot be deleted while test visits or tickets still reference them. Choose what to remove:
            </p>
            <div className="space-y-2.5 text-xs">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input type="checkbox" checked={clearLinkedTest} onChange={(e) => setClearLinkedTest(e.target.checked)} className="mt-0.5" />
                <div>
                  <div className="font-semibold">Also delete test visits &amp; tickets linked to demo clients/sites</div>
                  <div className="text-slate-500">Required if you created visits or tickets under the seeded demo accounts.</div>
                </div>
              </label>
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                <input type="checkbox" checked={clearDemoUsers} onChange={(e) => setClearDemoUsers(e.target.checked)} className="mt-0.5" />
                <div>
                  <div className="font-semibold">Also delete demo employee accounts</div>
                  <div className="text-slate-500">Removes seeded demo managers/engineers while keeping your current logged-in admin account.</div>
                </div>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowClearDemoModal(false)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Cancel</button>
              <button type="submit" disabled={clearingDemo} className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60">
                {clearingDemo ? 'Clearing...' : 'Confirm Clear Demo Data'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit User Modal */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleSaveUser} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 w-full max-w-md space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{editingUser ? `Edit ${editingUser.full_name}` : 'Create New Employee'}</h3>
              <button type="button" onClick={() => setShowUserModal(false)}><X className="w-5 h-5" /></button>
            </div>
            <input required placeholder="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <input required type="email" placeholder="Work Email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
            <input
              type="tel"
              placeholder="WhatsApp Phone (E.164, e.g. +201012345678)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm font-mono dark:bg-slate-800 dark:border-slate-700"
            />
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="Job Title" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className="px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700" />
              <DynamicSelect categoryCode="engineer_department" value={department} onChange={setDepartment} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700">
                <option value="engineer">Field Engineer</option>
                <option value="manager">Field Service Head</option>
                <option value="call_center">Call Center Manager</option>
                <option value="admin">Administrator</option>
              </select>
              <DynamicSelect
                categoryCode="technical_specialization"
                value={spec}
                onChange={(val) => setSpec(val as ServiceType)}
              />
            </div>
            <input
              type="password"
              required={!editingUser}
              placeholder={editingUser ? 'New Password (optional)' : 'Temporary Password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm dark:bg-slate-800 dark:border-slate-700"
            />
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer pt-1">
              <input type="checkbox" checked={whatsappOptIn} onChange={(e) => setWhatsappOptIn(e.target.checked)} />
              Receive automated WhatsApp alerts on visit assignment / reschedule / cancel
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowUserModal(false)} className="px-4 py-2 rounded-xl border text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                {editingUser ? 'Save Changes' : 'Create Employee'}
              </button>
            </div>
          </form>
        </div>
      )}
      {showImportEngineers && (
        <BulkImportModal moduleKey="engineers" onClose={() => setShowImportEngineers(false)} />
      )}
      {showExportEngineers && (
        <BulkExportModal moduleKey="engineers" onClose={() => setShowExportEngineers(false)} />
      )}
      {deletingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleConfirmDeleteUser} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-rose-700 dark:text-rose-400">Delete Employee Account</h3>
              <button type="button" onClick={() => setDeletingUser(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Are you sure you want to permanently delete <strong>{deletingUser.full_name}</strong> ({deletingUser.email})?
            </p>
            {deleteUserVisitsCount > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-3 text-xs">
                <div className="font-semibold text-amber-900 dark:text-amber-200">
                  This employee currently has {deleteUserVisitsCount} assigned visit(s).
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="user_delete_mode"
                    checked={!forceDeleteUserVisits}
                    onChange={() => setForceDeleteUserVisits(false)}
                  />
                  <span>Reassign visits to another engineer before deleting:</span>
                </label>
                {!forceDeleteUserVisits && (
                  <select
                    required
                    value={reassignEngineerId}
                    onChange={(e) => setReassignEngineerId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">Select replacement engineer...</option>
                    {users.filter((c) => c.id !== deletingUser.id && c.is_active).map((c) => (
                      <option key={c.id} value={c.id}>{c.full_name} ({c.role})</option>
                    ))}
                  </select>
                )}
                <label className="flex items-center gap-2 cursor-pointer text-rose-700 dark:text-rose-300 font-medium">
                  <input
                    type="radio"
                    name="user_delete_mode"
                    checked={forceDeleteUserVisits}
                    onChange={() => setForceDeleteUserVisits(true)}
                  />
                  <span>Delete employee AND all {deleteUserVisitsCount} assigned visit(s)</span>
                </label>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setDeletingUser(null)} className="px-4 py-2 rounded-xl border text-xs cursor-pointer">Cancel</button>
              <button
                type="submit"
                disabled={deletingBusy || (deleteUserVisitsCount > 0 && !forceDeleteUserVisits && !reassignEngineerId)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deletingBusy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

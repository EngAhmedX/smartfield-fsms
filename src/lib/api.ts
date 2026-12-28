import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;

const API_BASE = '/api';

export function getToken(): string | null {
  return sessionStorage.getItem('fsms_token');
}

export function setToken(token: string | null) {
  if (token) sessionStorage.setItem('fsms_token', token);
  else sessionStorage.removeItem('fsms_token');
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: any }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ user: any }>('/auth/me'),
  getProfile: () => request<any>('/profile'),
  updateProfile: (data: any) => request<any>('/profile', { method: 'PATCH', body: JSON.stringify(data) }),
  updateLanguage: (language: 'en' | 'ar') =>
    request<{ ok: boolean; preferred_language: 'en' | 'ar' }>('/profile/language', {
      method: 'PATCH',
      body: JSON.stringify({ language }),
    }),
  uploadProfileAvatar: (file: File) => {
    const fd = new FormData();
    fd.append('avatar', file);
    return request<any>('/profile/avatar', { method: 'POST', body: fd });
  },
  deleteProfileAvatar: () => request<any>('/profile/avatar', { method: 'DELETE' }),

  getUsers: () => request<any[]>('/users'),
  createUser: (data: any) => request<any>('/users', { method: 'POST', body: JSON.stringify(data) }),
  updateUser: (id: string, data: any) => request<any>(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteUser: (id: string, payload?: { reassign_to_engineer_id?: string; force_delete_visits?: boolean }) =>
    request<{ ok: boolean; id: string }>(`/users/${id}`, { method: 'DELETE', body: JSON.stringify(payload || {}) }),

  getClients: () => request<any[]>('/clients'),
  createClient: (data: any) => request<any>('/clients', { method: 'POST', body: JSON.stringify(data) }),
  updateClient: (id: string, data: any) => request<any>(`/clients/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteClient: (id: string, force = false) =>
    request<{ ok: boolean; id: string }>(`/clients/${id}${force ? '?force=true' : ''}`, { method: 'DELETE' }),
  createSite: (data: any) => request<any>('/sites', { method: 'POST', body: JSON.stringify(data) }),
  updateSite: (id: string, data: any) => request<any>(`/sites/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteSite: (id: string, force = false) =>
    request<{ ok: boolean; id: string }>(`/sites/${id}${force ? '?force=true' : ''}`, { method: 'DELETE' }),

  getVisits: () => request<any[]>('/visits'),
  createVisit: (data: any) => request<any>('/visits', { method: 'POST', body: JSON.stringify(data) }),
  updateVisit: (id: string, data: any) => request<any>(`/visits/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteVisit: (id: string) => request<{ ok: boolean; id: string }>(`/visits/${id}`, { method: 'DELETE' }),
  checkInVisit: (id: string, coords?: { lat: number; lng: number }) =>
    request<any>(`/visits/${id}/check-in`, { method: 'POST', body: JSON.stringify(coords || {}) }),
  checkOutVisit: (id: string, payload: { lat?: number; lng?: number; complete?: boolean }) =>
    request<any>(`/visits/${id}/check-out`, { method: 'POST', body: JSON.stringify(payload) }),
  submitReport: (id: string, data: any) =>
    request<any>(`/visits/${id}/report`, { method: 'POST', body: JSON.stringify(data) }),
  approveVisit: (id: string) => request<any>(`/visits/${id}/approve`, { method: 'POST' }),

  updateCashCustody: (visitId: string, cash_received: number) =>
    request<any>(`/visits/${visitId}/cash-custody`, { method: 'PUT', body: JSON.stringify({ cash_received }) }),
  addVisitExpense: (
    visitId: string,
    payload: { category: string; description: string; amount: number; expense_date: string }
  ) => request<{ expense_id: string; visit: any }>(`/visits/${visitId}/expenses`, { method: 'POST', body: JSON.stringify(payload) }),
  updateVisitExpense: (
    visitId: string,
    expenseId: string,
    payload: { category?: string; description?: string; amount?: number; expense_date?: string }
  ) => request<any>(`/visits/${visitId}/expenses/${expenseId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteVisitExpense: (visitId: string, expenseId: string) =>
    request<any>(`/visits/${visitId}/expenses/${expenseId}`, { method: 'DELETE' }),
  uploadExpenseReceipt: (visitId: string, expenseId: string, file: File) => {
    const fd = new FormData();
    fd.append('receipt', file);
    return request<any>(`/visits/${visitId}/expenses/${expenseId}/receipt`, { method: 'POST', body: fd });
  },
  deleteExpenseReceipt: (visitId: string, expenseId: string) =>
    request<any>(`/visits/${visitId}/expenses/${expenseId}/receipt`, { method: 'DELETE' }),
  submitVisitExpenses: (visitId: string, comment?: string) =>
    request<any>(`/visits/${visitId}/cash-custody/submit`, { method: 'POST', body: JSON.stringify({ comment }) }),
  reviewVisitExpenses: (
    visitId: string,
    payload: { action: 'under_review' | 'request_docs' | 'approve' | 'reject' | 'settle' | 'reopen'; comment?: string }
  ) => request<any>(`/visits/${visitId}/cash-custody/review`, { method: 'POST', body: JSON.stringify(payload) }),

  uploadAttachments: (visitId: string, files: FileList | File[]) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    return request<any[]>(`/visits/${visitId}/attachments`, { method: 'POST', body: fd });
  },
  deleteAttachment: (attId: string) => request<{ ok: boolean }>(`/attachments/${attId}`, { method: 'DELETE' }),

  getNotifications: () => request<any[]>('/notifications'),
  markNotificationRead: (id: string) => request<{ ok: boolean }>(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => request<{ ok: boolean }>('/notifications/read-all', { method: 'POST' }),

  getAuditLogs: () => request<any[]>('/audit-logs'),
  getBrand: () => request<any>('/brand'),
  updateBrand: (data: any) => request<any>('/brand', { method: 'PUT', body: JSON.stringify(data) }),
  uploadBrandLogo: (file: File) => {
    const fd = new FormData();
    fd.append('logo', file);
    return request<any>('/brand/logo', { method: 'POST', body: fd });
  },
  getSettings: () => request<any>('/settings'),
  updateSetting: (key: string, value: any) => request<any>(`/settings/${key}`, { method: 'PUT', body: JSON.stringify(value) }),
  getConfigCategories: () => request<any[]>('/config/categories'),
  createConfigCategory: (data: { name: string; code: string; group_name: string; description?: string }) =>
    request<any>('/config/categories', { method: 'POST', body: JSON.stringify(data) }),
  updateConfigCategory: (id: string, data: any) =>
    request<any>(`/config/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  createConfigOption: (categoryId: string, data: any) =>
    request<any>(`/config/categories/${categoryId}/options`, { method: 'POST', body: JSON.stringify(data) }),
  updateConfigOption: (optionId: string, data: any) =>
    request<any>(`/config/options/${optionId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  reorderConfigOptions: (categoryId: string, option_ids: string[]) =>
    request<any>(`/config/categories/${categoryId}/reorder`, { method: 'POST', body: JSON.stringify({ option_ids }) }),
  getWhatsAppLogs: () => request<any[]>('/whatsapp/logs'),
  sendTestWhatsApp: (phone: string, recipient_name?: string) =>
    request<any>('/whatsapp/test', { method: 'POST', body: JSON.stringify({ phone, recipient_name }) }),
  resendWhatsAppLog: (id: string) => request<any>(`/whatsapp/logs/${id}/resend`, { method: 'POST' }),

  getTickets: () => request<any[]>('/tickets'),
  createTicket: (data: any) => request<any>('/tickets', { method: 'POST', body: JSON.stringify(data) }),
  updateTicket: (id: string, data: any) => request<any>(`/tickets/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteTicket: (id: string) => request<{ ok: boolean; id: string }>(`/tickets/${id}`, { method: 'DELETE' }),
  uploadTicketAttachments: (ticketId: string, files: FileList | File[]) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    return request<any[]>(`/tickets/${ticketId}/attachments`, { method: 'POST', body: fd });
  },
  getScheduleAvailability: (params: {
    date: string;
    start_time: string;
    end_time: string;
    site_id?: string;
    service_type?: string;
    exclude_visit_id?: string;
  }) => {
    const q = new URLSearchParams();
    q.set('date', params.date);
    q.set('start_time', params.start_time);
    q.set('end_time', params.end_time);
    if (params.site_id) q.set('site_id', params.site_id);
    if (params.service_type) q.set('service_type', params.service_type);
    if (params.exclude_visit_id) q.set('exclude_visit_id', params.exclude_visit_id);
    return request<any>(`/schedule/availability?${q.toString()}`);
  },
  assignTicket: (
    ticketId: string,
    payload: {
      engineer_id: string;
      visit_date: string;
      start_time: string;
      end_time: string;
      override_conflict?: boolean;
      override_reason?: string;
      notes?: string;
    }
  ) => request<any>(`/tickets/${ticketId}/assign`, { method: 'POST', body: JSON.stringify(payload) }),

  clearDemoData: (options?: { include_linked_test_records?: boolean; include_demo_users?: boolean }) =>
    request<{
      ok: boolean;
      deleted_sites: number;
      deleted_clients: number;
      deleted_users: number;
      remaining_demo_sites: number;
      remaining_demo_clients: number;
      requires_force: boolean;
    }>('/admin/clear-demo', { method: 'POST', body: JSON.stringify(options || {}) }),

  // Projects, Suppliers, Hardware Inventory & Software Licenses
  getProjects: () => request<any[]>('/projects'),
  createProject: (data: any) => request<any>('/projects', { method: 'POST', body: JSON.stringify(data) }),
  updateProject: (id: string, data: any) => request<any>(`/projects/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteProject: (id: string) => request<{ ok: boolean; id: string }>(`/projects/${id}`, { method: 'DELETE' }),
  getSuppliers: () => request<any[]>('/suppliers'),
  createSupplier: (data: any) => request<any>('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
  updateSupplier: (id: string, data: any) => request<any>(`/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteSupplier: (id: string) => request<{ ok: boolean; id: string }>(`/suppliers/${id}`, { method: 'DELETE' }),
  getHardwareInventory: () => request<any[]>('/hardware-inventory'),
  createHardwareAsset: (data: any) => request<any>('/hardware-inventory', { method: 'POST', body: JSON.stringify(data) }),
  updateHardwareAsset: (id: string, data: any) => request<any>(`/hardware-inventory/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteHardwareAsset: (id: string) => request<{ ok: boolean; id: string }>(`/hardware-inventory/${id}`, { method: 'DELETE' }),
  getSoftwareLicenses: () => request<any[]>('/software-licenses'),
  createSoftwareLicense: (data: any) => request<any>('/software-licenses', { method: 'POST', body: JSON.stringify(data) }),
  updateSoftwareLicense: (id: string, data: any) => request<any>(`/software-licenses/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteSoftwareLicense: (id: string) => request<{ ok: boolean; id: string }>(`/software-licenses/${id}`, { method: 'DELETE' }),

  // Bulk Data Import & Export
  getImportModules: () => request<any[]>('/import/modules'),
  downloadImportTemplate: async (moduleKey: string) => {
    const token = getToken();
    const res = await fetch(`${API_BASE}/import/${moduleKey}/template`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Failed to download template');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SmartField_${moduleKey}_Template.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  },
  parseImportFile: (moduleKey: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<any>(`/import/${moduleKey}/parse`, { method: 'POST', body: fd });
  },
  validateImport: (
    moduleKey: string,
    payload: { uploadToken?: string; rows?: any[]; mapping: Record<string, string>; duplicateMode: 'skip' | 'update' | 'create_new' }
  ) => request<any>(`/import/${moduleKey}/validate`, { method: 'POST', body: JSON.stringify(payload) }),
  executeImport: (
    moduleKey: string,
    payload: {
      uploadToken?: string;
      rows?: any[];
      fileName?: string;
      fileFormat?: string;
      mapping: Record<string, string>;
      duplicateMode: 'skip' | 'update' | 'create_new';
      idempotencyKey: string;
    }
  ) => request<{ deduplicated: boolean; job: any }>(`/import/${moduleKey}/execute`, { method: 'POST', body: JSON.stringify(payload) }),
  getImportJobs: () => request<any[]>('/import/jobs'),
  getImportJob: (jobId: string) => request<any>(`/import/jobs/${jobId}`),
  downloadFailedImportExcel: async (jobId: string, moduleKey: string) => {
    const token = getToken();
    const res = await fetch(`${API_BASE}/import/jobs/${jobId}/failed-excel`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Failed to download failed records');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Failed_Records_${moduleKey}_${jobId}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  },
  exportModuleData: async (
    moduleKey: string,
    payload: { filters?: Record<string, any>; columns?: string[]; format: 'xlsx' | 'csv' }
  ) => {
    const token = getToken();
    const res = await fetch(`${API_BASE}/export/${moduleKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Export failed' }));
      throw new Error(err.error || 'Export failed');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SmartField_${moduleKey}_${new Date().toISOString().slice(0, 10)}.${payload.format}`;
    a.click();
    URL.revokeObjectURL(url);
  },
};

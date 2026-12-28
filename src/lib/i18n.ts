import type { Language } from '../types';

export const DICTIONARY: Record<string, { en: string; ar: string }> = {
  // Navigation
  'nav.dashboard': { en: 'Dashboard', ar: 'لوحة التحكم' },
  'nav.tickets': { en: 'Support Tickets', ar: 'تذاكر الدعم' },
  'nav.calendar': { en: 'Schedule Calendar', ar: 'جدول المواعيد' },
  'nav.visits': { en: 'Visit Management', ar: 'إدارة الزيارات' },
  'nav.mobile': { en: 'Engineer Mobile', ar: 'واجهة المهندس' },
  'nav.clients': { en: 'Clients & Sites', ar: 'العملاء والمواقع' },
  'nav.projects_assets': { en: 'Projects & Assets', ar: 'المشاريع والأصول' },
  'nav.reports': { en: 'Reports & Export', ar: 'التقارير والتصدير' },
  'nav.import_export': { en: 'Import & Export', ar: 'الاستيراد والتصدير' },
  'nav.config': { en: 'System Config', ar: 'إعدادات النظام' },
  'nav.admin': { en: 'Admin & Audit', ar: 'الإدارة والتدقيق' },
  'nav.profile': { en: 'My Profile', ar: 'ملفي الشخصي' },

  // Common UI
  'common.signOut': { en: 'Sign Out', ar: 'تسجيل الخروج' },
  'common.demoDataActive': { en: 'Demo Data Active', ar: 'البيانات التجريبية نشطة' },
  'common.notifications': { en: 'Notifications', ar: 'الإشعارات' },
  'common.markAllRead': { en: 'Mark all read', ar: 'تحديد الكل كمقروء' },
  'common.noNotifications': { en: 'No notifications yet', ar: 'لا توجد إشعارات بعد' },
  'common.loading': { en: 'Loading SmartField FSMS...', ar: 'جاري تحميل SmartField FSMS...' },
  'common.save': { en: 'Save', ar: 'حفظ' },
  'common.cancel': { en: 'Cancel', ar: 'إلغاء' },
  'common.delete': { en: 'Delete', ar: 'حذف' },
  'common.edit': { en: 'Edit', ar: 'تعديل' },
  'common.import': { en: 'Import', ar: 'استيراد' },
  'common.export': { en: 'Export', ar: 'تصدير' },
  'common.addNew': { en: 'Add New', ar: 'إضافة جديد' },
  'common.search': { en: 'Search...', ar: 'بحث...' },
  'common.actions': { en: 'Actions', ar: 'الإجراءات' },
  'common.status': { en: 'Status', ar: 'الحالة' },
  'common.priority': { en: 'Priority', ar: 'الأولوية' },
  'common.language': { en: 'Language', ar: 'اللغة' },
  'common.english': { en: 'English', ar: 'English (الإنجليزية)' },
  'common.arabic': { en: 'العربية (Arabic)', ar: 'العربية' },
  'common.darkMode': { en: 'Toggle Dark Mode', ar: 'تبديل الوضع الداكن' },
  'common.yes': { en: 'Yes', ar: 'نعم' },
  'common.no': { en: 'No', ar: 'لا' },
  'common.close': { en: 'Close', ar: 'إغلاق' },
  'common.back': { en: 'Back', ar: 'رجوع' },
  'common.next': { en: 'Next', ar: 'التالي' },
  'common.confirm': { en: 'Confirm', ar: 'تأكيد' },
};

const VISIT_STATUS_AR: Record<string, string> = {
  Draft: 'مسودة',
  Scheduled: 'مجدولة',
  Assigned: 'تم التعيين',
  'On the Way': 'في الطريق',
  'In Progress': 'قيد التنفيذ',
  Completed: 'مكتملة',
  Pending: 'معلقة',
  Cancelled: 'ملغاة',
};

const TICKET_STATUS_AR: Record<string, string> = {
  New: 'جديدة',
  'Waiting for Assignment': 'بانتظار التعيين',
  Assigned: 'تم التعيين',
  Scheduled: 'مجدولة',
  'On the Way': 'في الطريق',
  'In Progress': 'قيد التنفيذ',
  Resolved: 'تم الحل',
  Pending: 'معلقة',
  Cancelled: 'ملغاة',
};

const PRIORITY_AR: Record<string, string> = {
  Low: 'منخفضة',
  Medium: 'متوسطة',
  High: 'عالية',
  Critical: 'حرجة',
};

const ROLE_LABELS: Record<string, { en: string; ar: string }> = {
  admin: { en: 'Administrator', ar: 'مدير النظام' },
  manager: { en: 'Field Service Head', ar: 'مدير الخدمة الميدانية' },
  call_center: { en: 'Call Center Mgr', ar: 'مدير مركز الاتصال' },
  engineer: { en: 'Field Engineer', ar: 'مهندس ميداني' },
};

const SETTLEMENT_AR: Record<string, string> = {
  'Not Submitted': 'لم يُقدَّم',
  Submitted: 'مُقدَّم',
  'Under Review': 'قيد المراجعة',
  Approved: 'معتمد',
  Rejected: 'مرفوض',
  Settled: 'تمت التسوية',
};

export function translateKey(lang: Language, key: string): string {
  const entry = DICTIONARY[key];
  if (!entry) return key;
  return entry[lang] || entry.en;
}

export function translateText(lang: Language, en: string, ar: string): string {
  return lang === 'ar' ? ar : en;
}

export function translateVisitStatus(status: string, lang: Language): string {
  if (lang !== 'ar') return status;
  return VISIT_STATUS_AR[status] || status;
}

export function translateTicketStatus(status: string, lang: Language): string {
  if (lang !== 'ar') return status;
  return TICKET_STATUS_AR[status] || status;
}

export function translatePriority(priority: string, lang: Language): string {
  if (lang !== 'ar') return priority;
  return PRIORITY_AR[priority] || priority;
}

export function translateRole(role: string, lang: Language): string {
  const entry = ROLE_LABELS[role];
  if (!entry) return role;
  return entry[lang] || entry.en;
}

export function translateServiceType(type: string, lang: Language): string {
  if (lang !== 'ar') {
    return type === 'Both' ? 'SW and HW' : type;
  }
  if (type === 'SW') return 'برمجيات (SW)';
  if (type === 'HW') return 'أجهزة (HW)';
  return 'برمجيات وأجهزة';
}

export function translateSettlementStatus(status: string, lang: Language): string {
  if (lang !== 'ar') return status || 'Not Submitted';
  return SETTLEMENT_AR[status] || status || 'لم يُقدَّم';
}

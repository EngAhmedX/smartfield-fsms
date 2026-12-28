import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { RoleBadge } from '../ui/Badges';
import {
  LayoutDashboard,
  ClipboardList,
  Smartphone,
  Building2,
  FileBarChart2,
  Settings,
  Bell,
  Moon,
  Sun,
  LogOut,
  Menu,
  X,
  CheckCheck,
  UserCircle2,
  Ticket as TicketIcon,
  CalendarRange,
  SlidersHorizontal,
  FolderKanban,
  FileSpreadsheet,
  Languages,
} from 'lucide-react';

export type NavTab = 'dashboard' | 'tickets' | 'calendar' | 'visits' | 'mobile' | 'clients' | 'projects_assets' | 'reports' | 'import_export' | 'config' | 'admin' | 'profile';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ activeTab, onSelectTab, children }) => {
  const { user, darkMode, toggleDarkMode, logout, notifications, refreshAll, visits, brand, language, isRtl, setLanguage, t, tx, showToast } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  if (!user) return null;

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const hasDemoRecords = visits.some((v) => v.is_demo);

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; roles: string[] }[] = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: <LayoutDashboard className="w-5 h-5" />, roles: ['admin', 'manager', 'engineer'] },
    { id: 'tickets', label: t('nav.tickets'), icon: <TicketIcon className="w-5 h-5" />, roles: ['admin', 'manager', 'call_center'] },
    { id: 'calendar', label: t('nav.calendar'), icon: <CalendarRange className="w-5 h-5" />, roles: ['admin', 'manager'] },
    { id: 'visits', label: t('nav.visits'), icon: <ClipboardList className="w-5 h-5" />, roles: ['admin', 'manager', 'engineer'] },
    { id: 'mobile', label: t('nav.mobile'), icon: <Smartphone className="w-5 h-5" />, roles: ['admin', 'manager', 'engineer'] },
    { id: 'clients', label: t('nav.clients'), icon: <Building2 className="w-5 h-5" />, roles: ['admin', 'manager', 'call_center'] },
    { id: 'projects_assets', label: t('nav.projects_assets'), icon: <FolderKanban className="w-5 h-5" />, roles: ['admin', 'manager'] },
    { id: 'reports', label: t('nav.reports'), icon: <FileBarChart2 className="w-5 h-5" />, roles: ['admin', 'manager'] },
    { id: 'import_export', label: t('nav.import_export'), icon: <FileSpreadsheet className="w-5 h-5" />, roles: ['admin', 'manager', 'call_center'] },
    { id: 'config', label: t('nav.config'), icon: <SlidersHorizontal className="w-5 h-5" />, roles: ['admin'] },
    { id: 'admin', label: t('nav.admin'), icon: <Settings className="w-5 h-5" />, roles: ['admin', 'manager'] },
    { id: 'profile', label: t('nav.profile'), icon: <UserCircle2 className="w-5 h-5" />, roles: ['admin', 'manager', 'engineer', 'call_center'] },
  ];

  const handleToggleLanguage = async () => {
    const next = language === 'ar' ? 'en' : 'ar';
    await setLanguage(next);
    showToast(next === 'ar' ? 'تم تغيير لغة واجهتك إلى العربية' : 'Your interface language is now English', 'info');
  };

  const visibleNav = navItems.filter((item) => item.roles.includes(user.role));

  const handleMarkRead = async (id: string) => {
    await api.markNotificationRead(id);
    await refreshAll();
  };

  const handleMarkAllRead = async () => {
    await api.markAllNotificationsRead();
    await refreshAll();
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 ${isRtl ? 'right-0 border-l' : 'left-0 border-r'} z-50 h-screen w-64 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 ${
          sidebarOpen
            ? 'translate-x-0'
            : isRtl
            ? 'translate-x-full lg:translate-x-0'
            : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            {brand.logo_url ? (
              <img src={brand.logo_url} alt={brand.platform_name} className="h-8 w-8 rounded-lg object-contain bg-white p-0.5 border border-slate-200 shrink-0" />
            ) : (
              <div
                className="w-8 h-8 rounded-lg text-white flex items-center justify-center font-bold text-sm shadow-sm shrink-0"
                style={{ backgroundColor: brand.primary_color }}
              >
                SF
              </div>
            )}
            <div className="min-w-0">
              <div className="font-bold text-sm tracking-tight truncate">{brand.platform_name}</div>
              <div className="text-[10px] text-slate-400 font-semibold truncate" title={brand.company_name || 'Smart Scientific Solutions 3S'}>
                {brand.company_name || 'Smart Scientific Solutions 3S'}
              </div>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-3">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-semibold text-sm shrink-0">
                {user.full_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold truncate">{user.full_name}</div>
              <div className="mt-0.5"><RoleBadge role={user.role} /></div>
            </div>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> {t('common.signOut')}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-30 h-16 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
            {hasDemoRecords && (
              <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                {t('common.demoDataActive')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Per-User Language Toggle */}
            <button
              onClick={handleToggleLanguage}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              title={tx('Switch your interface language (does not affect other users)', 'تغيير لغة واجهتك الشخصية (لا يؤثر على باقي المستخدمين)')}
            >
              <Languages className="w-4 h-4 text-blue-600" />
              <span>{language === 'ar' ? 'EN' : 'العربية'}</span>
            </button>

            {/* Theme toggle */}
            <button
              onClick={toggleDarkMode}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
              title={t('common.darkMode')}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                aria-label={t('common.notifications')}
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className={`absolute ${isRtl ? 'left-0' : 'right-0'} mt-2 w-80 sm:w-96 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50`}>
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-semibold text-sm">
                      {t('common.notifications')} ({unreadCount} {tx('unread', 'غير مقروء')})
                    </span>
                    {unreadCount > 0 && (
                      <button
                        onClick={handleMarkAllRead}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" /> {t('common.markAllRead')}
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-sm text-slate-500">{t('common.noNotifications')}</div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => !n.is_read && handleMarkRead(n.id)}
                          className={`p-3.5 text-sm cursor-pointer transition ${
                            n.is_read
                              ? 'bg-white dark:bg-slate-900 opacity-70'
                              : 'bg-blue-50/50 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">{n.title}</span>
                            {!n.is_read && <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page body */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../lib/api';
import { translateKey, translateText } from '../lib/i18n';
import type { BrandConfig, Client, ConfigCategory, ConfigOption, ImportModuleMeta, Language, LeaderboardWeights, NotificationItem, Project, Ticket, User, Visit, WhatsAppConfig } from '../types';

const DEFAULT_BRAND: BrandConfig = {
  company_name: 'Smart Scientific Solutions 3S',
  platform_name: 'SmartField',
  tagline: 'Smart Scientific Solutions (3S) • Field Service Operations',
  logo_url: '/3s-logo.jpg',
  primary_color: '#0F94A4',
  secondary_color: '#0E2430',
  accent_color: '#EC5A29',
};

interface AuthContextValue {
  user: User | null;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
  loading: boolean;
  darkMode: boolean;
  toggleDarkMode: () => void;
  language: Language;
  isRtl: boolean;
  setLanguage: (lang: Language) => Promise<void>;
  t: (key: string) => string;
  tx: (en: string, ar: string) => string;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  visits: Visit[];
  tickets: Ticket[];
  clients: Client[];
  users: User[];
  notifications: NotificationItem[];
  weights: LeaderboardWeights;
  whatsappConfig: WhatsAppConfig | null;
  configCategories: ConfigCategory[];
  importModules: ImportModuleMeta[];
  projects: Project[];
  getCategoryOptions: (categoryCode: string, includeInactiveForValue?: string | null) => ConfigOption[];
  getDefaultOptionName: (categoryCode: string, fallback?: string) => string;
  brand: BrandConfig;
  setBrand: React.Dispatch<React.SetStateAction<BrandConfig>>;
  refreshBrand: () => Promise<void>;
  refreshAll: () => Promise<void>;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('fsms_theme') === 'dark');
  const [guestLang, setGuestLang] = useState<Language>(() => (localStorage.getItem('fsms_guest_lang') === 'ar' ? 'ar' : 'en'));
  const language: Language = user ? (user.preferred_language === 'ar' ? 'ar' : 'en') : guestLang;
  const isRtl = language === 'ar';
  const [visits, setVisits] = useState<Visit[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [weights, setWeights] = useState<LeaderboardWeights>({
    completion_rate: 30,
    csat: 30,
    resolved_issues: 20,
    on_time_speed: 20,
  });
  const [whatsappConfig, setWhatsappConfig] = useState<WhatsAppConfig | null>(null);
  const [configCategories, setConfigCategories] = useState<ConfigCategory[]>([]);
  const [importModules, setImportModules] = useState<ImportModuleMeta[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [brand, setBrand] = useState<BrandConfig>(DEFAULT_BRAND);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('fsms_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [language, isRtl]);

  const setLanguage = useCallback(async (nextLang: Language) => {
    if (user) {
      setUser((prev) => (prev ? { ...prev, preferred_language: nextLang } : prev));
      try {
        await api.updateLanguage(nextLang);
      } catch (err) {
        console.error('Failed to persist language preference:', err);
      }
    } else {
      setGuestLang(nextLang);
      localStorage.setItem('fsms_guest_lang', nextLang);
    }
  }, [user]);

  const t = useCallback((key: string) => translateKey(language, key), [language]);
  const tx = useCallback((en: string, ar: string) => translateText(language, en, ar), [language]);

  useEffect(() => {
    document.documentElement.style.setProperty('--brand-primary', brand.primary_color || DEFAULT_BRAND.primary_color);
    document.documentElement.style.setProperty('--brand-secondary', brand.secondary_color || DEFAULT_BRAND.secondary_color);
    document.documentElement.style.setProperty('--brand-accent', brand.accent_color || DEFAULT_BRAND.accent_color);
    document.title = `${brand.platform_name || 'SmartField'} FSMS — Enterprise Field Service Management`;
  }, [brand]);

  const refreshBrand = useCallback(async () => {
    try {
      const b = await api.getBrand();
      if (b) setBrand({ ...DEFAULT_BRAND, ...b });
    } catch {
      // Fallback to default SmartField brand
    }
  }, []);

  useEffect(() => {
    refreshBrand();
  }, [refreshBrand]);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!getToken()) return;
    try {
      const [v, t, c, u, n, s, cfg, impMods, prjs] = await Promise.all([
        api.getVisits(),
        api.getTickets(),
        api.getClients(),
        api.getUsers(),
        api.getNotifications(),
        api.getSettings(),
        api.getConfigCategories(),
        api.getImportModules().catch(() => []),
        api.getProjects().catch(() => []),
      ]);
      setVisits(v);
      setTickets(t);
      setClients(c);
      setUsers(u);
      setNotifications(n);
      setConfigCategories(cfg);
      setImportModules(impMods);
      setProjects(prjs);
      if (s?.leaderboard_weights) setWeights(s.leaderboard_weights);
      if (s?.whatsapp_config) setWhatsappConfig(s.whatsapp_config);
    } catch (err) {
      console.error('Failed to load workspace data:', err);
    }
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api.me()
      .then(async ({ user }) => {
        setUser(user);
        await refreshAll();
      })
      .catch(() => {
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [refreshAll]);

  const getCategoryOptions = useCallback(
    (categoryCode: string, includeInactiveForValue?: string | null): ConfigOption[] => {
      const cat = configCategories.find((c) => c.code === categoryCode);
      if (!cat) return [];
      const sorted = [...cat.options].sort((a, b) => a.display_order - b.display_order);
      return sorted.filter(
        (opt) => opt.is_active || (includeInactiveForValue && opt.name === includeInactiveForValue)
      );
    },
    [configCategories]
  );

  const getDefaultOptionName = useCallback(
    (categoryCode: string, fallback = ''): string => {
      const active = getCategoryOptions(categoryCode);
      return active.find((o) => o.is_default)?.name || active[0]?.name || fallback;
    },
    [getCategoryOptions]
  );

  const login = async (email: string, password: string) => {
    const { token, user } = await api.login(email, password);
    setToken(token);
    setUser(user);
    await refreshAll();
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    setVisits([]);
    setTickets([]);
    setClients([]);
    setUsers([]);
    setNotifications([]);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        darkMode,
        toggleDarkMode: () => setDarkMode((d) => !d),
        language,
        isRtl,
        setLanguage,
        t,
        tx,
        login,
        logout,
        visits,
        tickets,
        clients,
        users,
        notifications,
        weights,
        whatsappConfig,
        configCategories,
        importModules,
        projects,
        getCategoryOptions,
        getDefaultOptionName,
        brand,
        setBrand,
        refreshBrand,
        refreshAll,
        toast,
        showToast,
      }}
    >
      {children}
      {toast && (
        <div className={`fixed bottom-5 ${isRtl ? 'left-5' : 'right-5'} z-50 animate-fade-in`}>
          <div
            className={`px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center gap-2 ${
              toast.type === 'error'
                ? 'bg-red-600 text-white border-red-700'
                : toast.type === 'info'
                ? 'bg-slate-800 text-white border-slate-700'
                : 'bg-emerald-600 text-white border-emerald-700'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

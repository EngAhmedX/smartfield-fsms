import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Shield, Wrench, BarChart3, Lock, Mail, ArrowRight, Languages } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login, brand, language, setLanguage, tx } = useAuth();
  const [email, setEmail] = useState('admin@fsms.io');
  const [password, setPassword] = useState('Admin123!');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
    setSubmitting(true);
    try {
      await login(demoEmail, demoPass);
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div
        className="lg:w-1/2 text-white p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden"
        style={{
          background: `linear-gradient(145deg, ${brand.secondary_color} 0%, color-mix(in srgb, ${brand.secondary_color} 45%, ${brand.primary_color}) 65%, ${brand.primary_color} 100%)`,
        }}
      >
        {/* Subtle 3S Accent Glow */}
        <div
          className="pointer-events-none absolute -bottom-24 -right-24 w-80 h-80 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: brand.accent_color }}
        />

        <div className="relative z-10">
          <div className="flex items-center gap-4">
            {brand.logo_url ? (
              <div
                className="h-16 w-16 rounded-2xl bg-white p-1.5 shadow-xl flex items-center justify-center overflow-hidden shrink-0 ring-2"
                style={{ ['--tw-ring-color' as any]: brand.accent_color }}
              >
                <img src={brand.logo_url} alt={brand.company_name || brand.platform_name} className="h-full w-full object-contain" />
              </div>
            ) : (
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-lg shadow-lg text-white shrink-0"
                style={{ backgroundColor: brand.primary_color }}
              >
                SF
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="text-2xl font-bold tracking-tight">{brand.platform_name}</span>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider text-white"
                  style={{ backgroundColor: brand.accent_color }}
                >
                  3S FSMS
                </span>
              </div>
              <p className="text-xs sm:text-sm text-white/85 font-medium mt-0.5">
                {brand.company_name || 'Smart Scientific Solutions 3S'}
              </p>
            </div>
          </div>

          <div className="mt-12 max-w-lg">
            <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight">
              {tx(
                'Unified Software & Hardware Field Service Control',
                'نظام موحد لإدارة خدمات البرمجيات والأجهزة الميدانية'
              )}
            </h1>
            <p className="mt-4 text-white/80 text-base leading-relaxed">
              {tx(
                `Centralize client site visits, dispatch engineers, capture real-time check-ins, and track SLAs across Software (SW), Hardware (HW), and Combined (SW + HW) operations for ${brand.company_name || 'Smart Scientific Solutions 3S'}.`,
                `إدارة مركزية لزيارات مواقع العملاء، وتوزيع المهندسين، وتسجيل الحضور الفوري، ومتابعة مستوى الخدمة لعمليات البرمجيات (SW) والأجهزة (HW) لـ ${brand.company_name || 'Smart Scientific Solutions 3S'}.`
              )}
            </p>

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15">
                <BarChart3 className="w-5 h-5 mb-2" style={{ color: '#67e8f9' }} />
                <div className="text-sm font-semibold">{tx('Live Analytics', 'تحليلات مباشرة')}</div>
                <div className="text-xs text-white/70 mt-1">{tx('KPIs, CSAT & engineer leaderboards', 'مؤشرات الأداء وترتيب المهندسين')}</div>
              </div>
              <div className="p-4 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15">
                <Wrench className="w-5 h-5 mb-2" style={{ color: brand.accent_color }} />
                <div className="text-sm font-semibold">{tx('Mobile Field App', 'تطبيق المهندس')}</div>
                <div className="text-xs text-white/70 mt-1">{tx('GPS check-in/out & site reports', 'تسجيل دخول/خروج GPS وتقارير المواقع')}</div>
              </div>
              <div className="p-4 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15">
                <Shield className="w-5 h-5 mb-2" style={{ color: '#6ee7b7' }} />
                <div className="text-sm font-semibold">{tx('Smart Dispatch', 'توزيع ذكي')}</div>
                <div className="text-xs text-white/70 mt-1">{tx('Call Center & WhatsApp alerts', 'تذاكر الدعم وتنبيهات واتساب')}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 text-xs text-white/70 relative z-10">
          {brand.platform_name} &bull; {brand.company_name || 'Smart Scientific Solutions 3S'} &bull; PostgreSQL / Supabase &amp; Local SQLite Ready
        </div>
      </div>

      {/* Right Login Form */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-8">
          <div className="mb-5 flex items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              {brand.logo_url && (
                <img
                  src={brand.logo_url}
                  alt={brand.company_name || brand.platform_name}
                  className="h-12 w-12 object-contain rounded-xl bg-white p-1 border border-slate-200 shrink-0"
                />
              )}
              <div>
                <div className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                  {brand.company_name || 'Smart Scientific Solutions 3S'}
                </div>
                <div className="text-xs font-semibold" style={{ color: brand.primary_color }}>
                  {brand.platform_name} {tx('Field Service Platform', 'منصة الخدمة الميدانية')}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Languages className="w-3.5 h-3.5 text-blue-600" />
              {language === 'ar' ? 'EN' : 'العربية'}
            </button>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            {tx(`Sign in to ${brand.platform_name}`, `تسجيل الدخول إلى ${brand.platform_name}`)}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {tx('Enter your credentials or choose a demo role below.', 'أدخل بيانات حسابك أو اختر دوراً تجريبياً بالأسفل.')}
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx('Email', 'البريد الإلكتروني')}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="name@company.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                {tx('Password', 'كلمة المرور')}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60 cursor-pointer"
            >
              {submitting ? tx('Signing in...', 'جاري تسجيل الدخول...') : tx('Sign In', 'دخول')}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Quick Demo Access (All Roles)
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => quickLogin('admin@fsms.io', 'Admin123!')}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">Administrator</div>
                  <div className="text-xs text-slate-500">Victoria Vance &bull; admin@fsms.io</div>
                </div>
                <span className="text-xs font-medium text-purple-600 dark:text-purple-400">Full Access</span>
              </button>

              <button
                type="button"
                onClick={() => quickLogin('manager@fsms.io', 'Manager123!')}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">Field Service Head</div>
                  <div className="text-xs text-slate-500">Daniel Mercer &bull; manager@fsms.io</div>
                </div>
                <span className="text-xs font-medium text-blue-600 dark:text-blue-400">Dispatch &amp; Ops</span>
              </button>

              <button
                type="button"
                onClick={() => quickLogin('callcenter@fsms.io', 'CallCenter123!')}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">Call Center Manager</div>
                  <div className="text-xs text-slate-500">Maya Patel &bull; callcenter@fsms.io</div>
                </div>
                <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Ticket Intake</span>
              </button>

              <button
                type="button"
                onClick={() => quickLogin('alex.r@fsms.io', 'Engineer123!')}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">Field Service Engineer</div>
                  <div className="text-xs text-slate-500">Alex Rivera &bull; alex.r@fsms.io</div>
                </div>
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Mobile &amp; Visits</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

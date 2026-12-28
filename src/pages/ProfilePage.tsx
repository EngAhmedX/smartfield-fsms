import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { RoleBadge, ServiceTypeBadge } from '../components/ui/Badges';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import type { ServiceType } from '../types';
import { User as UserIcon, Mail, Phone, MessageSquare, Briefcase, CheckCircle2, Lock, ExternalLink, Star, Camera, Trash2, Languages } from 'lucide-react';

export const ProfilePage: React.FC = () => {
  const { user, setUser, visits, refreshAll, showToast, language, setLanguage, tx } = useAuth();
  if (!user) return null;

  const [fullName, setFullName] = useState(user.full_name || '');
  const [email, setEmail] = useState(user.email || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [whatsappOptIn, setWhatsappOptIn] = useState(user.whatsapp_opt_in ?? true);
  const [jobTitle, setJobTitle] = useState(user.job_title || '');
  const [department, setDepartment] = useState(user.department || 'Field Operations');
  const [specialization, setSpecialization] = useState<ServiceType>(
    (user.specialization === 'Both' ? 'SW and HW' : user.specialization || 'SW and HW') as ServiceType
  );
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const updated = await api.uploadProfileAvatar(file);
      setUser(updated);
      await refreshAll();
      showToast('Profile photo updated');
    } catch (err: any) {
      showToast(err.message || 'Failed to upload photo', 'error');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleRemovePhoto = async () => {
    setUploadingPhoto(true);
    try {
      const updated = await api.deleteProfileAvatar();
      setUser(updated);
      await refreshAll();
      showToast('Profile photo removed', 'info');
    } catch (err: any) {
      showToast(err.message || 'Failed to remove photo', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const personalStats = useMemo(() => {
    const myVisits = visits.filter((v) => v.assigned_engineer_id === user.id);
    const completed = myVisits.filter((v) => v.status === 'Completed').length;
    const inProgress = myVisits.filter((v) => v.status === 'In Progress' || v.status === 'On the Way').length;
    const pending = myVisits.filter((v) => v.status === 'Pending').length;
    const csats = myVisits.map((v) => v.csat_rating).filter((c): c is number => typeof c === 'number');
    const avgCsat = csats.length ? (csats.reduce((a, b) => a + b, 0) / csats.length).toFixed(2) : '—';
    return { total: myVisits.length, completed, inProgress, pending, avgCsat };
  }, [visits, user.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.updateProfile({
        full_name: fullName,
        email,
        phone,
        whatsapp_opt_in: whatsappOptIn,
        job_title: jobTitle,
        department,
        specialization,
        ...(password.trim() ? { password: password.trim() } : {}),
      });
      setUser(updated);
      setPhone(updated.phone || '');
      setPassword('');
      await refreshAll();
      showToast('Employee profile & WhatsApp settings saved');
    } catch (err: any) {
      showToast(err.message || 'Failed to update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const cleanWaDigits = phone.replace(/[^\d]/g, '');
  const previewText = encodeURIComponent(
    `Hi ${fullName || user.full_name}, you have been ASSIGNED to visit VIS-2026-1025 at Apex Banking Corp - HQ on 2026-12-13 (09:00 - 11:00). Service: SW + HW | Priority: High.`
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight">{tx('My Employee Profile', 'ملفي الشخصي للموظف')}</h2>
        <p className="text-xs text-slate-500">
          {tx(
            'Manage your personal interface language, profile photo, email, and WhatsApp dispatch alerts.',
            'تحكم في لغة واجهتك الشخصية، وصورة الحساب، والبريد الإلكتروني، وإشعارات الواتساب.'
          )}
        </p>
      </div>

      {/* Per-User Interface Language Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center shrink-0">
            <Languages className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm">{tx('Personal Interface Language', 'لغة الواجهة الخاصة بك')}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {tx(
                'Saved strictly to your account. Changing your language never affects any other user.',
                'تُحفظ لحسابك الشخصي فقط. تغيير اللغة لا يؤثر نهائياً على باقي المستخدمين.'
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await setLanguage('en');
              showToast('Language set to English for your account', 'info');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition ${
              language === 'en'
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
            }`}
          >
            English (LTR)
          </button>
          <button
            type="button"
            onClick={async () => {
              await setLanguage('ar');
              showToast('تم ضبط اللغة العربية لحسابك الشخصي', 'info');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition ${
              language === 'ar'
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700'
            }`}
          >
            العربية (RTL)
          </button>
        </div>
      </div>

      {/* Summary Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative group shrink-0">
            {user.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shadow-sm"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-bold text-xl shadow-sm">
                {user.full_name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
              </div>
            )}
            <label
              className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 shadow flex items-center justify-center cursor-pointer hover:border-blue-600 transition"
              title="Upload profile photo"
            >
              <Camera className="w-3.5 h-3.5 text-blue-600" />
              <input
                type="file"
                accept="image/*"
                disabled={uploadingPhoto}
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold">{user.full_name}</h3>
              <RoleBadge role={user.role} />
              <ServiceTypeBadge type={user.specialization} />
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {jobTitle || 'Field Service Team Member'} &bull; {department || 'Field Operations'}
            </div>
            <div className="flex items-center gap-3 mt-1.5">
              <label className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer inline-flex items-center gap-1">
                <Camera className="w-3 h-3" /> {uploadingPhoto ? 'Uploading...' : 'Upload Photo'}
                <input type="file" accept="image/*" disabled={uploadingPhoto} onChange={handlePhotoUpload} className="hidden" />
              </label>
              {user.avatar_url && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={handleRemovePhoto}
                  className="text-[11px] font-medium text-rose-600 hover:underline cursor-pointer inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-5 text-center">
          <div>
            <div className="text-lg font-bold">{personalStats.total}</div>
            <div className="text-[11px] text-slate-500">Assigned</div>
          </div>
          <div>
            <div className="text-lg font-bold text-emerald-600">{personalStats.completed}</div>
            <div className="text-[11px] text-slate-500">Completed</div>
          </div>
          <div>
            <div className="text-lg font-bold text-amber-600 flex items-center justify-center gap-1">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" /> {personalStats.avgCsat}
            </div>
            <div className="text-[11px] text-slate-500">CSAT</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Editable Profile Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4"
        >
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-blue-600" /> {tx('Contact & WhatsApp Dispatch Details', 'بيانات التواصل وتنبيهات الواتساب')}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{tx('Full Name *', 'الاسم الكامل *')}</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Work Email *</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                WhatsApp Phone Number (E.164) *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+201012345678 or +15550201"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Include country code with <code className="font-mono">+</code> (e.g., <code className="font-mono">+2010...</code> or <code className="font-mono">+1555...</code>).
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Service Specialization</label>
              <DynamicSelect
                categoryCode="technical_specialization"
                value={specialization}
                onChange={(val) => setSpecialization(val as ServiceType)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Job Title</label>
              <div className="relative">
                <Briefcase className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Senior Field Engineer"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Department</label>
              <DynamicSelect
                categoryCode="engineer_department"
                value={department}
                onChange={setDepartment}
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MessageSquare className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                  Receive Automated WhatsApp Alerts
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Notify me via Meta WhatsApp Cloud API when assigned, rescheduled, or cancelled.
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={whatsappOptIn}
              onChange={(e) => setWhatsappOptIn(e.target.checked)}
              className="w-4 h-4 accent-emerald-600 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              New Password (leave blank to keep current)
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? tx('Saving...', 'جاري الحفظ...') : tx('Save Profile', 'حفظ الملف الشخصي')}
            </button>
          </div>
        </form>

        {/* Live WhatsApp Message Preview */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4 h-fit">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <MessageSquare className="w-4 h-4 text-emerald-600" />
            WhatsApp Alert Preview
          </div>
          <div className="p-4 rounded-2xl bg-[#efeae2] dark:bg-slate-800 space-y-2">
            <div className="bg-white dark:bg-slate-900 rounded-xl p-3 shadow-sm text-xs leading-relaxed text-slate-800 dark:text-slate-200">
              Hi <strong>{fullName || user.full_name}</strong>, you have been <strong>ASSIGNED</strong> to visit{' '}
              <span className="font-mono text-blue-600">VIS-2026-1025</span> at{' '}
              <strong>Apex Banking Corp - HQ</strong> on <strong>2026-12-13 (09:00 - 11:00)</strong>. Service: SW + HW | Priority: High.
              <div className="text-[10px] text-slate-400 text-right mt-1">SmartField Meta Cloud API &bull; ✓✓</div>
            </div>
          </div>
          <div className="text-[11px] text-slate-500">
            Triggers automatically on <strong>Assigned</strong>, <strong>Rescheduled</strong>, and <strong>Cancelled</strong> visits when opted in.
          </div>
          {cleanWaDigits.length >= 7 && (
            <a
              href={`https://wa.me/${cleanWaDigits}?text=${previewText}`}
              target="_blank"
              rel="noreferrer"
              className="w-full py-2 px-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-emerald-100 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Test Open in WhatsApp (wa.me)
            </a>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PriorityBadge, ServiceTypeBadge, SettlementStatusBadge, StatusBadge } from '../components/ui/Badges';
import { VisitDetailModal } from '../components/visits/VisitDetailModal';
import type { Visit } from '../types';
import { MapPin, Clock, Phone, ChevronRight, Smartphone, CheckCircle2, Calendar, AlertCircle, Wallet } from 'lucide-react';

type MobileTab = 'assigned' | 'today' | 'upcoming' | 'completed' | 'pending';

export const MobileEngineerPage: React.FC = () => {
  const { visits, user, tx } = useAuth();
  const [tab, setTab] = useState<MobileTab>('today');
  const [activeVisit, setActiveVisit] = useState<Visit | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const myVisits = useMemo(() => {
    if (!user) return [];
    return user.role === 'engineer'
      ? visits.filter((v) => v.assigned_engineer_id === user.id)
      : visits;
  }, [visits, user]);

  const categorized = useMemo(() => ({
    assigned: myVisits.filter((v) => !['Completed', 'Cancelled'].includes(v.status)),
    today: myVisits.filter((v) => v.visit_date === today && v.status !== 'Cancelled'),
    upcoming: myVisits.filter((v) => v.visit_date > today && v.status !== 'Cancelled'),
    completed: myVisits.filter((v) => v.status === 'Completed'),
    pending: myVisits.filter((v) => v.status === 'Pending'),
  }), [myVisits, today]);

  const list = categorized[tab];

  const tabs: { id: MobileTab; label: string; count: number }[] = [
    { id: 'today', label: tx("Today's", 'اليوم'), count: categorized.today.length },
    { id: 'assigned', label: tx('My Assigned', 'المكلف بها'), count: categorized.assigned.length },
    { id: 'upcoming', label: tx('Upcoming', 'القادمة'), count: categorized.upcoming.length },
    { id: 'pending', label: tx('Pending', 'المعلقة'), count: categorized.pending.length },
    { id: 'completed', label: tx('Completed', 'المكتملة'), count: categorized.completed.length },
  ];

  return (
    <div className="max-w-xl mx-auto space-y-4 pb-10">
      {/* Mobile Header Card */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-600 rounded-2xl p-5 text-white shadow-lg">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs text-blue-100 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" /> {tx('Field Engineer Workspace', 'مساحة عمل المهندس الميداني')}
            </div>
            <h2 className="text-xl font-bold mt-1">{user?.full_name}</h2>
          </div>
          <div className="text-end">
            <div className="text-2xl font-bold">{categorized.today.length}</div>
            <div className="text-[11px] text-blue-100">{tx('Visits Today', 'زيارات اليوم')}</div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center bg-white/10 rounded-xl p-2.5 text-xs">
          <div>
            <div className="font-bold text-base">{categorized.assigned.length}</div>
            <div className="text-blue-100">{tx('Active', 'نشطة')}</div>
          </div>
          <div>
            <div className="font-bold text-base">{categorized.completed.length}</div>
            <div className="text-blue-100">{tx('Completed', 'مكتملة')}</div>
          </div>
          <div>
            <div className="font-bold text-base">{categorized.pending.length}</div>
            <div className="text-blue-100">{tx('Pending', 'معلقة')}</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
              tab === t.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {t.label}
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${
              tab === t.id ? 'bg-white/20 text-white dark:bg-slate-900/20 dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800'
            }`}>
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {/* Visit Cards */}
      <div className="space-y-3">
        {list.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
            No visits in this category.
          </div>
        ) : (
          list.map((v) => (
            <div
              key={v.id}
              onClick={() => setActiveVisit(v)}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm active:scale-[0.99] transition cursor-pointer space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs font-bold text-blue-600">{v.reference_number}</span>
                  <ServiceTypeBadge type={v.service_type} />
                  <PriorityBadge priority={v.priority} />
                </div>
                <StatusBadge status={v.status} overdue={v.is_overdue} />
              </div>

              <div>
                <h3 className="font-semibold text-sm text-slate-900 dark:text-white">{v.purpose}</h3>
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                  {v.client_name} &bull; {v.site_name}
                </div>
              </div>

              <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{v.site_address}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" /> {v.visit_date}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> {v.scheduled_start_time} – {v.scheduled_end_time}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" /> {v.contact_person} ({v.contact_phone})
                </div>
                {(v.cash_custody?.cash_received || v.cash_custody?.total_expenses || (v.expenses?.length ?? 0) > 0 || v.cash_custody?.doc_request_note) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                    <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 font-medium">
                      <Wallet className="w-3.5 h-3.5 text-blue-600" />
                      Cash: ${(v.cash_custody?.cash_received ?? 0).toFixed(2)} &bull; Spent: ${(v.cash_custody?.total_expenses ?? 0).toFixed(2)}
                    </span>
                    <SettlementStatusBadge status={v.cash_custody?.settlement_status || 'Not Submitted'} />
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                {v.check_in_at ? (
                  <span className="text-emerald-600 font-medium flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Checked in {new Date(v.check_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                ) : (
                  <span className="text-blue-600 font-medium flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Tap to Check In &amp; Report
                  </span>
                )}
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </div>
          ))
        )}
      </div>

      {activeVisit && (
        <VisitDetailModal visit={activeVisit} onClose={() => setActiveVisit(null)} />
      )}
    </div>
  );
};

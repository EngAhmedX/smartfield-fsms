import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { ServiceTypeBadge, SettlementStatusBadge, StatusBadge, PriorityBadge } from '../components/ui/Badges';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import { AssignTicketModal } from '../components/tickets/AssignTicketModal';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell, LineChart, Line, Legend,
} from 'recharts';
import {
  CalendarCheck, CheckCircle2, Clock, CalendarClock, XCircle,
  AlertTriangle, PauseCircle, Users, Building2, Trophy, Star, Filter, RotateCcw,
  Wallet, Receipt, PiggyBank, TrendingUp, ClipboardCheck,
} from 'lucide-react';
import type { ServiceType, Ticket } from '../types';

const SERVICE_COLORS: Record<string, string> = {
  SW: '#7c3aed',
  HW: '#0891b2',
  'SW and HW': '#0d9488',
  Both: '#0d9488',
};

export const DashboardPage: React.FC<{ onOpenVisit?: (visitId: string) => void; onOpenTickets?: () => void }> = ({
  onOpenVisit,
  onOpenTickets,
}) => {
  const { visits, tickets, clients, users, weights, user, tx } = useAuth();
  const [assigningTicket, setAssigningTicket] = useState<Ticket | null>(null);

  // Interactive Filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [engineerId, setEngineerId] = useState('');
  const [clientId, setClientId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [serviceType, setServiceType] = useState<'' | ServiceType>('');
  const [trendGranularity, setTrendGranularity] = useState<'month' | 'week'>('month');

  const engineers = useMemo(() => users.filter((u) => u.role === 'engineer' && u.is_active), [users]);
  const availableSites = useMemo(() => {
    if (!clientId) return clients.flatMap((c) => c.sites);
    return clients.find((c) => c.id === clientId)?.sites || [];
  }, [clients, clientId]);

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      if (dateFrom && v.visit_date < dateFrom) return false;
      if (dateTo && v.visit_date > dateTo) return false;
      if (engineerId && v.assigned_engineer_id !== engineerId) return false;
      if (clientId && v.client_id !== clientId) return false;
      if (siteId && v.site_id !== siteId) return false;
      if (serviceType && v.service_type !== serviceType) return false;
      return true;
    });
  }, [visits, dateFrom, dateTo, engineerId, clientId, siteId, serviceType]);

  // 9 Core KPIs
  const kpis = useMemo(() => {
    const total = filteredVisits.length;
    const completed = filteredVisits.filter((v) => v.status === 'Completed').length;
    const inProgress = filteredVisits.filter((v) => v.status === 'In Progress' || v.status === 'On the Way').length;
    const scheduled = filteredVisits.filter((v) => v.status === 'Scheduled' || v.status === 'Assigned').length;
    const cancelled = filteredVisits.filter((v) => v.status === 'Cancelled').length;
    const overdue = filteredVisits.filter((v) => v.is_overdue).length;
    const pending = filteredVisits.filter((v) => v.status === 'Pending').length;
    const activeClients = clients.filter((c) => c.account_status === 'Active').length;
    const totalSites = clients.reduce((acc, c) => acc + c.sites.length, 0);

    return {
      total, completed, inProgress, scheduled, cancelled, overdue, pending,
      activeEngineers: engineers.length,
      activeClients,
      totalSites,
      completionRate: total ? Math.round((completed / total) * 100) : 0,
    };
  }, [filteredVisits, clients, engineers]);

  // Service Type Breakdown
  const serviceBreakdown = useMemo(() => {
    const sw = filteredVisits.filter((v) => v.service_type === 'SW').length;
    const hw = filteredVisits.filter((v) => v.service_type === 'HW').length;
    const combined = filteredVisits.filter((v) => v.service_type === 'SW and HW' || v.service_type === 'Both').length;
    return [
      { name: 'Software (SW)', key: 'SW' as ServiceType, value: sw, color: SERVICE_COLORS.SW },
      { name: 'Hardware (HW)', key: 'HW' as ServiceType, value: hw, color: SERVICE_COLORS.HW },
      { name: 'SW and HW', key: 'SW and HW' as ServiceType, value: combined, color: SERVICE_COLORS['SW and HW'] },
    ];
  }, [filteredVisits]);

  // Visits by Month / Week & CSAT Trends
  const trendData = useMemo(() => {
    const map: Record<string, { period: string; total: number; completed: number; csatSum: number; csatCount: number }> = {};
    for (const v of filteredVisits) {
      const d = new Date(v.visit_date + 'T00:00:00');
      let key = v.visit_date.slice(0, 7); // YYYY-MM
      if (trendGranularity === 'week') {
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d.setDate(diff));
        key = monday.toISOString().slice(0, 10);
      }
      if (!map[key]) map[key] = { period: key, total: 0, completed: 0, csatSum: 0, csatCount: 0 };
      map[key].total += 1;
      if (v.status === 'Completed') map[key].completed += 1;
      if (v.csat_rating) {
        map[key].csatSum += v.csat_rating;
        map[key].csatCount += 1;
      }
    }
    return Object.values(map)
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((item) => ({
        period: item.period,
        total: item.total,
        completed: item.completed,
        completionRate: item.total ? Math.round((item.completed / item.total) * 100) : 0,
        avgCsat: item.csatCount ? Number((item.csatSum / item.csatCount).toFixed(2)) : 0,
      }));
  }, [filteredVisits, trendGranularity]);

  // Visits by Client
  const clientChartData = useMemo(() => {
    const map: Record<string, { name: string; SW: number; HW: number; 'SW and HW': number; total: number }> = {};
    for (const v of filteredVisits) {
      if (!map[v.client_name]) map[v.client_name] = { name: v.client_name, SW: 0, HW: 0, 'SW and HW': 0, total: 0 };
      const key = v.service_type === 'Both' ? 'SW and HW' : (v.service_type as 'SW' | 'HW' | 'SW and HW');
      map[v.client_name][key] = (map[v.client_name][key] || 0) + 1;
      map[v.client_name].total += 1;
    }
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [filteredVisits]);

  // Engineer Performance Leaderboard
  const leaderboard = useMemo(() => {
    const targetEngineers = user?.role === 'engineer'
      ? engineers.filter((e) => e.id === user.id)
      : engineers;

    const rows = targetEngineers.map((eng) => {
      const ev = filteredVisits.filter((v) => v.assigned_engineer_id === eng.id);
      const total = ev.length;
      const completed = ev.filter((v) => v.status === 'Completed').length;
      const pending = ev.filter((v) => v.status === 'Pending').length;
      const durations = ev.map((v) => v.actual_duration_minutes).filter((d): d is number => typeof d === 'number' && d > 0);
      const avgTime = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
      const csats = ev.map((v) => v.csat_rating).filter((c): c is number => typeof c === 'number');
      const avgCsat = csats.length ? Number((csats.reduce((a, b) => a + b, 0) / csats.length).toFixed(2)) : 0;
      const resolvedIssues = ev.reduce((acc, v) => acc + (v.report?.issues_resolved_count || 0), 0);
      const followUps = ev.filter((v) => Boolean(v.report?.follow_up_needed) || v.status === 'Pending').length;
      const completionRate = total ? (completed / total) * 100 : 0;

      // Configurable weighted score (0 - 100)
      const totalWeight = (weights.completion_rate + weights.csat + weights.resolved_issues + weights.on_time_speed) || 100;
      const speedScore = avgTime > 0 ? Math.max(0, 100 - Math.max(0, avgTime - 90) * 0.5) : 75;
      const issueScore = Math.min(100, resolvedIssues * 15);
      const csatScore = (avgCsat / 5) * 100;

      const score = total === 0 ? 0 : Math.round(
        (completionRate * weights.completion_rate +
          csatScore * weights.csat +
          issueScore * weights.resolved_issues +
          speedScore * weights.on_time_speed) / totalWeight
      );

      return {
        id: eng.id,
        name: eng.full_name,
        specialization: eng.specialization,
        total,
        completed,
        pending,
        avgTime,
        avgCsat,
        resolvedIssues,
        followUps,
        score,
      };
    });

    return rows.sort((a, b) => b.score - a.score || b.completed - a.completed);
  }, [engineers, filteredVisits, weights, user]);

  // Overdue & Unresolved Issues
  const attentionVisits = useMemo(
    () => filteredVisits.filter((v) => v.is_overdue || v.status === 'Pending' || (v.priority === 'Critical' && v.status !== 'Completed')),
    [filteredVisits]
  );

  // Financial KPIs: Cash Custody & Visit Expenses
  const financialKpis = useMemo(() => {
    let distributed = 0;
    let expenses = 0;
    let remaining = 0;
    let additional = 0;
    let pendingApprovals = 0;
    const categoryTotals: Record<string, number> = {};

    for (const v of filteredVisits) {
      const c = v.cash_custody;
      if (c) {
        distributed += Number(c.cash_received) || 0;
        expenses += Number(c.total_expenses) || 0;
        remaining += Number(c.remaining_balance) || 0;
        additional += Number(c.additional_spent) || 0;
        if (c.settlement_status === 'Submitted' || c.settlement_status === 'Under Review') {
          pendingApprovals += 1;
        }
      }
      for (const line of v.expenses || []) {
        categoryTotals[line.category] = (categoryTotals[line.category] || 0) + (Number(line.amount) || 0);
      }
    }

    const r = (n: number) => Math.round(n * 100) / 100;
    return {
      distributed: r(distributed),
      expenses: r(expenses),
      remaining: r(remaining),
      additional: r(additional),
      pendingApprovals,
      byCategory: Object.entries(categoryTotals)
        .map(([category, amount]) => ({ category, amount: r(amount) }))
        .sort((a, b) => b.amount - a.amount),
    };
  }, [filteredVisits]);

  const pendingExpenseVisits = useMemo(
    () =>
      filteredVisits.filter(
        (v) =>
          v.cash_custody?.settlement_status === 'Submitted' ||
          v.cash_custody?.settlement_status === 'Under Review'
      ),
    [filteredVisits]
  );

  const waitingTickets = useMemo(
    () => tickets.filter((t) => t.status === 'Waiting for Assignment' || t.status === 'New'),
    [tickets]
  );

  const canAssignTickets = user?.role === 'admin' || user?.role === 'manager';

  const resetFilters = () => {
    setDateFrom('');
    setDateTo('');
    setEngineerId('');
    setClientId('');
    setSiteId('');
    setServiceType('');
  };

  const kpiCards = [
    { label: tx('Total Visits', 'إجمالي الزيارات'), value: kpis.total, icon: CalendarCheck, color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-400' },
    { label: tx('Completed', 'المكتملة'), value: `${kpis.completed} (${kpis.completionRate}%)`, icon: CheckCircle2, color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400' },
    { label: tx('In Progress', 'قيد التنفيذ'), value: kpis.inProgress, icon: Clock, color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400' },
    { label: tx('Scheduled / Assigned', 'مجدولة / معينة'), value: kpis.scheduled, icon: CalendarClock, color: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-400' },
    { label: tx('Pending Follow-up', 'بانتظار المتابعة'), value: kpis.pending, icon: PauseCircle, color: 'text-orange-600 bg-orange-50 dark:bg-orange-950/60 dark:text-orange-400' },
    { label: tx('Overdue Visits', 'زيارات متأخرة'), value: kpis.overdue, icon: AlertTriangle, color: 'text-red-600 bg-red-50 dark:bg-red-950/60 dark:text-red-400' },
    { label: tx('Cancelled', 'الملغاة'), value: kpis.cancelled, icon: XCircle, color: 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-400' },
    { label: tx('Active Engineers', 'المهندسون النشطون'), value: kpis.activeEngineers, icon: Users, color: 'text-violet-600 bg-violet-50 dark:bg-violet-950/60 dark:text-violet-400' },
    { label: tx('Clients / Sites', 'العملاء / المواقع'), value: `${kpis.activeClients} / ${kpis.totalSites}`, icon: Building2, color: 'text-teal-600 bg-teal-50 dark:bg-teal-950/60 dark:text-teal-400' },
  ];

  return (
    <div className="space-y-6">
      {/* Interactive Filter Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <Filter className="w-4 h-4 text-blue-600" />
            {tx('Real-Time Operational Filters', 'فلاتر العمليات الفورية')}
          </div>
          <button
            onClick={resetFilters}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> {tx('Reset Filters', 'إعادة ضبط الفلاتر')}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            aria-label="Date from"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            aria-label="Date to"
          />
          <select
            value={engineerId}
            onChange={(e) => setEngineerId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            <option value="">{tx('All Engineers', 'جميع المهندسين')}</option>
            {engineers.map((e) => (
              <option key={e.id} value={e.id}>{e.full_name} ({e.specialization})</option>
            ))}
          </select>
          <select
            value={clientId}
            onChange={(e) => { setClientId(e.target.value); setSiteId(''); }}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            <option value="">{tx('All Clients', 'جميع العملاء')}</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            <option value="">{tx('All Sites', 'جميع المواقع')}</option>
            {availableSites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <DynamicSelect
            categoryCode="service_type"
            value={serviceType}
            onChange={(val) => setServiceType(val as '' | ServiceType)}
            allOptionLabel={tx('All Service Types', 'جميع أنواع الخدمات')}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
          />
        </div>
      </div>

      {/* Incoming Tickets Waiting for Assignment (Field Service Head Dispatch Banner) */}
      {canAssignTickets && waitingTickets.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-300 dark:border-amber-800 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-amber-50/70 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800 flex items-center justify-between gap-3">
            <div className="text-sm font-bold text-amber-900 dark:text-amber-200">
              Incoming Call Center Tickets Waiting for Assignment ({waitingTickets.length})
            </div>
            <button
              onClick={onOpenTickets}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Open Ticket Queue &rarr;
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {waitingTickets.map((t) => (
              <div key={t.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-blue-600">{t.reference_number}</span>
                  <ServiceTypeBadge type={t.service_type} />
                  <PriorityBadge priority={t.priority} />
                  <span className="font-semibold text-slate-800 dark:text-slate-100">{t.client_name} &bull; {t.site_name}</span>
                  <span className="text-slate-500">({t.requested_visit_date} {t.preferred_visit_time}–{t.preferred_end_time})</span>
                </div>
                <button
                  onClick={() => setAssigningTicket(t)}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                >
                  Assign Engineer
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between"
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${k.color}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="mt-3">
                <div className="text-lg font-bold tracking-tight">{k.value}</div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">{k.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Cash Custody & Visit Expenses Financial KPIs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-blue-600" />
              {tx('Cash Custody & Visit Expense Financial Overview', 'ملخص العهد النقدية ومصاريف الزيارات')}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {tx('Live cash distributed to engineers, field expenses, balances, and approvals', 'العهد المسلمة للمهندسين والمصاريف الفعلية والأرصدة والاعتمادات')}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">{tx('Total Cash Distributed', 'إجمالي العهد الموزعة')}</span>
              <Wallet className="w-4 h-4 text-blue-600 shrink-0" />
            </div>
            <div className="text-lg font-bold mt-2">${financialKpis.distributed.toFixed(2)}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500">{tx('Total Expenses', 'إجمالي المصروفات')}</span>
              <Receipt className="w-4 h-4 text-indigo-600 shrink-0" />
            </div>
            <div className="text-lg font-bold text-indigo-600 dark:text-indigo-400 mt-2">${financialKpis.expenses.toFixed(2)}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">{tx('Total Remaining Cash', 'إجمالي الرصيد المتبقي')}</span>
              <PiggyBank className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
            <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300 mt-2">${financialKpis.remaining.toFixed(2)}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400">{tx('Additional Amount Spent', 'إجمالي المصروف الإضافي')}</span>
              <TrendingUp className="w-4 h-4 text-rose-600 shrink-0" />
            </div>
            <div className="text-lg font-bold text-rose-700 dark:text-rose-300 mt-2">${financialKpis.additional.toFixed(2)}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300">{tx('Pending Expense Approvals', 'موافقات مصاريف معلقة')}</span>
              <ClipboardCheck className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <div className="text-lg font-bold text-amber-800 dark:text-amber-300 mt-2">{financialKpis.pendingApprovals}</div>
          </div>
        </div>

        {(financialKpis.byCategory.length > 0 || pendingExpenseVisits.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
            {financialKpis.byCategory.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">Expenses by Category ($)</div>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={financialKpis.byCategory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: any) => `$${Number(val).toFixed(2)}`} />
                      <Bar dataKey="amount" name="Expenses ($)" fill="#0F94A4" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Pending Expense Reviews ({pendingExpenseVisits.length})
              </div>
              {pendingExpenseVisits.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-500">
                  No submitted or under-review expense reports pending approval.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                  {pendingExpenseVisits.map((v) => (
                    <div
                      key={v.id}
                      onClick={() => onOpenVisit?.(v.id)}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-blue-600 mr-2">{v.reference_number}</span>
                        <span className="font-medium">{v.engineer_name}</span>
                        <span className="text-slate-500 ml-1.5">({v.client_name})</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold">${(v.cash_custody?.total_expenses ?? 0).toFixed(2)}</span>
                        <SettlementStatusBadge status={v.cash_custody?.settlement_status || 'Not Submitted'} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Service Type Analytics & Visit Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Service Type Breakdown */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-100">Service Type Analytics</h3>
          <p className="text-xs text-slate-500 mt-0.5">SW vs HW vs Combined (SW + HW)</p>
          <div className="h-56 mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={serviceBreakdown}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={4}
                >
                  {serviceBreakdown.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2 mt-2">
            {serviceBreakdown.map((s) => (
              <div key={s.key} className="flex items-center justify-between text-xs">
                <ServiceTypeBadge type={s.key} />
                <span className="font-semibold">
                  {s.value} visits ({kpis.total ? Math.round((s.value / kpis.total) * 100) : 0}%)
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Visit & Completion Trends */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-100">Visit Volume &amp; Completion Trends</h3>
              <p className="text-xs text-slate-500 mt-0.5">Total vs completed visits &amp; CSAT score</p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
              {(['month', 'week'] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => setTrendGranularity(g)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                    trendGranularity === g
                      ? 'bg-white dark:bg-slate-900 shadow-sm text-blue-600'
                      : 'text-slate-500'
                  }`}
                >
                  By {g}
                </button>
              ))}
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="total" name="Total Visits" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="completed" name="Completed" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Visits by Client/Site & Engineer Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-100">Visits by Client &amp; Service Type</h3>
          <p className="text-xs text-slate-500 mt-0.5">Stacked service support distribution</p>
          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clientChartData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="name" type="category" width={130} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="SW" stackId="a" fill={SERVICE_COLORS.SW} radius={[0, 0, 0, 0]} />
                <Bar dataKey="HW" stackId="a" fill={SERVICE_COLORS.HW} />
                <Bar dataKey="SW and HW" stackId="a" fill={SERVICE_COLORS['SW and HW']} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h3 className="font-semibold text-sm text-slate-800 dark:text-slate-100">Engineer Workload Distribution</h3>
          <p className="text-xs text-slate-500 mt-0.5">Total vs completed vs pending visits per engineer</p>
          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leaderboard}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" interval={0} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" name="Pending" fill="#f97316" radius={[4, 4, 0, 0]} />
                <Bar dataKey="total" name="Total Assigned" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Engineer Performance Leaderboard */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-500" />
            <div>
              <h3 className="font-semibold text-sm">{tx('Engineer Performance Leaderboard', 'ترتيب أداء المهندسين')}</h3>
              <p className="text-xs text-slate-500">
                {tx(
                  `Weighted score: Completion ${weights.completion_rate}% • CSAT ${weights.csat}% • Issues Resolved ${weights.resolved_issues}% • Speed ${weights.on_time_speed}%`,
                  `التقييم الموزون: الإنجاز ${weights.completion_rate}% • رضا العملاء ${weights.csat}% • حل المشاكل ${weights.resolved_issues}% • السرعة ${weights.on_time_speed}%`
                )}
              </p>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-start">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">{tx('Rank', 'الترتيب')}</th>
                <th className="px-4 py-3">{tx('Engineer', 'المهندس')}</th>
                <th className="px-4 py-3">{tx('Specialty', 'التخصص')}</th>
                <th className="px-4 py-3 text-end">{tx('Total', 'الإجمالي')}</th>
                <th className="px-4 py-3 text-end">{tx('Completed', 'المكتملة')}</th>
                <th className="px-4 py-3 text-end">{tx('Pending', 'المعلقة')}</th>
                <th className="px-4 py-3 text-end">{tx('Avg Time', 'متوسط المدة')}</th>
                <th className="px-4 py-3 text-end">{tx('CSAT', 'التقييم')}</th>
                <th className="px-4 py-3 text-end">{tx('Resolved', 'تم الحل')}</th>
                <th className="px-4 py-3 text-end">{tx('Follow-ups', 'المتابعات')}</th>
                <th className="px-4 py-3 text-end">{tx('Score', 'النقاط')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {leaderboard.map((row, idx) => (
                <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-bold text-slate-500">#{idx + 1}</td>
                  <td className="px-4 py-3 font-semibold">{row.name}</td>
                  <td className="px-4 py-3"><ServiceTypeBadge type={row.specialization} /></td>
                  <td className="px-4 py-3 text-right">{row.total}</td>
                  <td className="px-4 py-3 text-right text-emerald-600 font-medium">{row.completed}</td>
                  <td className="px-4 py-3 text-right text-orange-600">{row.pending}</td>
                  <td className="px-4 py-3 text-right">{row.avgTime ? `${row.avgTime}m` : '—'}</td>
                  <td className="px-4 py-3 text-right">
                    {row.avgCsat ? (
                      <span className="inline-flex items-center gap-1 font-medium text-amber-600">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {row.avgCsat}
                      </span>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">{row.resolvedIssues}</td>
                  <td className="px-4 py-3 text-right">{row.followUps}</td>
                  <td className="px-4 py-3 text-right">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                      {row.score}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Overdue & Unresolved Issues */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500" />
            Overdue, Pending &amp; Critical Visits Requiring Attention ({attentionVisits.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Ref #</th>
                <th className="px-4 py-3">Client / Site</th>
                <th className="px-4 py-3">Engineer</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Reason / Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {attentionVisits.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    All visits are on track. No overdue or pending escalations.
                  </td>
                </tr>
              ) : (
                attentionVisits.map((v) => (
                  <tr
                    key={v.id}
                    onClick={() => onOpenVisit?.(v.id)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-600">{v.reference_number}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{v.client_name}</div>
                      <div className="text-xs text-slate-500">{v.site_name}</div>
                    </td>
                    <td className="px-4 py-3">{v.engineer_name}</td>
                    <td className="px-4 py-3 text-xs">{v.visit_date}</td>
                    <td className="px-4 py-3"><ServiceTypeBadge type={v.service_type} /></td>
                    <td className="px-4 py-3"><StatusBadge status={v.status} overdue={v.is_overdue} /></td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400 max-w-xs truncate">
                      {v.pending_reason || v.purpose}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {assigningTicket && <AssignTicketModal ticket={assigningTicket} onClose={() => setAssigningTicket(null)} />}
    </div>
  );
};

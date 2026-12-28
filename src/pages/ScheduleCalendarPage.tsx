import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { ServiceTypeBadge, StatusBadge } from '../components/ui/Badges';
import { DynamicSelect } from '../components/ui/DynamicSelect';
import { AssignTicketModal } from '../components/tickets/AssignTicketModal';
import type { ServiceType, Ticket, Visit } from '../types';
import { Calendar, ChevronLeft, ChevronRight, AlertTriangle, Ticket as TicketIcon, Clock } from 'lucide-react';

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function getMonday(dateStr: string): Date {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(d.setDate(diff));
}

const HOURS = Array.from({ length: 14 }, (_, i) => i + 7); // 07:00 .. 20:00
const TIMELINE_START = 7 * 60;
const TIMELINE_SPAN = 13 * 60; // 07:00 - 20:00

const VISIT_BLOCK_COLORS: Record<string, string> = {
  SW: 'bg-violet-600/90 border-violet-700 text-white',
  HW: 'bg-cyan-600/90 border-cyan-700 text-white',
  'SW and HW': 'bg-teal-600/90 border-teal-700 text-white',
  Both: 'bg-teal-600/90 border-teal-700 text-white',
};

export const ScheduleCalendarPage: React.FC<{ onOpenVisit?: (visitId: string) => void }> = ({ onOpenVisit }) => {
  const { visits, users, clients, tickets, tx } = useAuth();
  const [viewMode, setViewMode] = useState<'daily' | 'weekly'>('daily');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [engineerFilter, setEngineerFilter] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [siteFilter, setSiteFilter] = useState('');
  const [serviceFilter, setServiceFilter] = useState<'' | ServiceType>('');
  const [assigningTicket, setAssigningTicket] = useState<Ticket | null>(null);

  const engineers = useMemo(
    () =>
      users
        .filter((u) => u.role === 'engineer' && u.is_active)
        .filter((u) => !engineerFilter || u.id === engineerFilter),
    [users, engineerFilter]
  );

  const sites = useMemo(() => {
    if (!clientFilter) return clients.flatMap((c) => c.sites);
    return clients.find((c) => c.id === clientFilter)?.sites || [];
  }, [clients, clientFilter]);

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      if (v.status === 'Cancelled') return false;
      if (engineerFilter && v.assigned_engineer_id !== engineerFilter) return false;
      if (clientFilter && v.client_id !== clientFilter) return false;
      if (siteFilter && v.site_id !== siteFilter) return false;
      if (serviceFilter && v.service_type !== serviceFilter) return false;
      return true;
    });
  }, [visits, engineerFilter, clientFilter, siteFilter, serviceFilter]);

  const weekDays = useMemo(() => {
    const mon = getMonday(selectedDate);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      return d.toISOString().slice(0, 10);
    });
  }, [selectedDate]);

  const waitingTickets = useMemo(
    () => tickets.filter((t) => t.status === 'Waiting for Assignment' || t.status === 'New'),
    [tickets]
  );

  const shiftDate = (deltaDays: number) => {
    const d = new Date(selectedDate + 'T00:00:00');
    d.setDate(d.getDate() + (viewMode === 'weekly' ? deltaDays * 7 : deltaDays));
    setSelectedDate(d.toISOString().slice(0, 10));
  };

  const hasOverlapInList = (visit: Visit, list: Visit[]) => {
    const s1 = timeToMinutes(visit.scheduled_start_time);
    const e1 = timeToMinutes(visit.scheduled_end_time);
    return list.some((other) => {
      if (other.id === visit.id) return false;
      const s2 = timeToMinutes(other.scheduled_start_time);
      const e2 = timeToMinutes(other.scheduled_end_time);
      return s2 < e1 && e2 > s1;
    });
  };

  return (
    <div className="space-y-6">
      {/* Header & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Calendar className="w-5 h-5 text-blue-600" />
            {tx('Engineer Schedule Calendar', 'جدول مواعيد المهندسين')}
          </h2>
          <p className="text-xs text-slate-500">
            {tx(
              "Visual timeline of all field engineers' visits, free slots, and overlapping schedules.",
              'عرض زمني مرئي لزيارات كل المهندسين الميدانيين والأوقات المتاحة والتعارضات.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900">
            {(['daily', 'weekly'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  viewMode === m ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {m === 'daily' ? tx('Daily View', 'عرض يومي') : tx('Weekly View', 'عرض أسبوعي')}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-1">
            <button onClick={() => shiftDate(-1)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="text-xs font-semibold bg-transparent px-1 outline-none"
            />
            <button
              onClick={() => setSelectedDate(new Date().toISOString().slice(0, 10))}
              className="px-2 py-1 rounded-lg text-xs font-medium text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950 cursor-pointer"
            >
              {tx('Today', 'اليوم')}
            </button>
            <button onClick={() => shiftDate(1)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <select
          value={engineerFilter}
          onChange={(e) => setEngineerFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        >
          <option value="">{tx('All Engineers', 'كل المهندسين')}</option>
          {users.filter((u) => u.role === 'engineer').map((e) => (
            <option key={e.id} value={e.id}>{e.full_name} ({e.specialization})</option>
          ))}
        </select>
        <select
          value={clientFilter}
          onChange={(e) => { setClientFilter(e.target.value); setSiteFilter(''); }}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        >
          <option value="">All Clients</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select
          value={siteFilter}
          onChange={(e) => setSiteFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        >
          <option value="">All Sites</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <DynamicSelect
          categoryCode="service_type"
          value={serviceFilter}
          onChange={(val) => setServiceFilter(val as '' | ServiceType)}
          allOptionLabel="All Service Types"
          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
        />
      </div>

      {/* Waiting Tickets Quick Assignment Bar */}
      {waitingTickets.length > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/20 rounded-2xl border border-amber-200 dark:border-amber-800 p-4 space-y-2.5">
          <div className="text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
            <TicketIcon className="w-4 h-4" />
            Incoming Tickets Waiting for Assignment ({waitingTickets.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {waitingTickets.map((t) => (
              <button
                key={t.id}
                onClick={() => setAssigningTicket(t)}
                className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 hover:border-blue-500 text-left text-xs shadow-sm transition cursor-pointer"
              >
                <div className="font-mono font-bold text-blue-600">{t.reference_number} &bull; {t.service_type}</div>
                <div className="font-medium text-slate-800 dark:text-slate-200">{t.client_name} ({t.site_name})</div>
                <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                  <Clock className="w-3 h-3" /> {t.requested_visit_date} {t.preferred_visit_time}–{t.preferred_end_time}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* DAILY TIMELINE VIEW */}
      {viewMode === 'daily' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
          <div className="min-w-[900px]">
            {/* Time Header */}
            <div className="flex border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500">
              <div className="w-52 shrink-0 px-4 py-3 border-r border-slate-200 dark:border-slate-800">
                Engineer ({selectedDate})
              </div>
              <div className="flex-1 grid" style={{ gridTemplateColumns: 'repeat(13, minmax(0, 1fr))' }}>
                {HOURS.slice(0, 13).map((h) => (
                  <div key={h} className="px-1 py-3 border-r border-slate-200/70 dark:border-slate-800 text-center">
                    {String(h).padStart(2, '0')}:00
                  </div>
                ))}
              </div>
            </div>

            {/* Engineer Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {engineers.map((eng) => {
                const engVisits = filteredVisits.filter(
                  (v) => v.assigned_engineer_id === eng.id && v.visit_date === selectedDate
                );
                return (
                  <div key={eng.id} className="flex items-stretch min-h-[76px]">
                    <div className="w-52 shrink-0 px-4 py-3 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-center">
                      <div className="font-semibold text-sm">{eng.full_name}</div>
                      <div className="flex items-center gap-2 mt-1">
                        <ServiceTypeBadge type={eng.specialization} />
                        <span className="text-[11px] text-slate-500">{engVisits.length} visit(s)</span>
                      </div>
                    </div>

                    <div className="flex-1 relative bg-slate-50/40 dark:bg-slate-950/30">
                      {/* Hour grid background */}
                      <div className="absolute inset-0 grid pointer-events-none" style={{ gridTemplateColumns: 'repeat(13, minmax(0, 1fr))' }}>
                        {HOURS.slice(0, 13).map((h) => (
                          <div key={h} className="border-r border-slate-200/50 dark:border-slate-800/70 h-full" />
                        ))}
                      </div>

                      {/* Visit Blocks */}
                      {engVisits.length === 0 ? (
                        <div className="h-full flex items-center justify-center text-xs text-emerald-600/80 font-medium">
                          Free all day &mdash; available for dispatch
                        </div>
                      ) : (
                        engVisits.map((v, idx) => {
                          const startM = Math.max(TIMELINE_START, timeToMinutes(v.scheduled_start_time));
                          const endM = Math.min(TIMELINE_START + TIMELINE_SPAN, Math.max(startM + 30, timeToMinutes(v.scheduled_end_time)));
                          const leftPct = ((startM - TIMELINE_START) / TIMELINE_SPAN) * 100;
                          const widthPct = Math.max(6, ((endM - startM) / TIMELINE_SPAN) * 100);
                          const overlap = hasOverlapInList(v, engVisits);

                          return (
                            <button
                              key={v.id}
                              onClick={() => onOpenVisit?.(v.id)}
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                top: overlap && idx % 2 === 1 ? '38px' : '8px',
                              }}
                              className={`absolute rounded-xl border px-2.5 py-1.5 text-left shadow-sm transition hover:brightness-110 cursor-pointer overflow-hidden ${
                                VISIT_BLOCK_COLORS[v.service_type]
                              } ${overlap ? 'ring-2 ring-red-400' : ''}`}
                              title={`${v.reference_number}: ${v.client_name} (${v.site_name}) ${v.scheduled_start_time}–${v.scheduled_end_time}`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                                <span className="truncate">{v.scheduled_start_time}–{v.scheduled_end_time}</span>
                                {overlap && <AlertTriangle className="w-3 h-3 text-yellow-200 shrink-0" />}
                              </div>
                              <div className="text-[11px] font-semibold truncate">{v.client_name}</div>
                              <div className="text-[10px] opacity-90 truncate">{v.site_name} &bull; {v.status}</div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* WEEKLY GRID VIEW */}
      {viewMode === 'weekly' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[960px]">
            <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 w-48">Engineer</th>
                {weekDays.map((day) => (
                  <th key={day} className="px-3 py-3 text-center">
                    <div>{new Date(day + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' })}</div>
                    <div className="font-mono text-[11px]">{day}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {engineers.map((eng) => (
                <tr key={eng.id}>
                  <td className="px-4 py-3 align-top">
                    <div className="font-semibold text-sm">{eng.full_name}</div>
                    <div className="mt-1"><ServiceTypeBadge type={eng.specialization} /></div>
                  </td>
                  {weekDays.map((day) => {
                    const dayVisits = filteredVisits.filter(
                      (v) => v.assigned_engineer_id === eng.id && v.visit_date === day
                    );
                    return (
                      <td key={day} className="px-2 py-2 align-top border-l border-slate-100 dark:border-slate-800 min-w-[130px]">
                        {dayVisits.length === 0 ? (
                          <div className="p-2 rounded-lg bg-emerald-50/40 dark:bg-emerald-950/10 text-[10px] text-emerald-700 dark:text-emerald-400 text-center">
                            Free
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {dayVisits.map((v) => {
                              const overlap = hasOverlapInList(v, dayVisits);
                              return (
                                <button
                                  key={v.id}
                                  onClick={() => onOpenVisit?.(v.id)}
                                  className={`w-full text-left p-2 rounded-lg border text-[11px] transition hover:border-blue-500 cursor-pointer ${
                                    overlap
                                      ? 'bg-red-50 border-red-300 dark:bg-red-950/40 dark:border-red-700'
                                      : 'bg-slate-50 border-slate-200 dark:bg-slate-800/70 dark:border-slate-700'
                                  }`}
                                >
                                  <div className="font-mono font-bold text-blue-600 flex items-center justify-between">
                                    <span>{v.scheduled_start_time}–{v.scheduled_end_time}</span>
                                    {overlap && <AlertTriangle className="w-3 h-3 text-red-600" />}
                                  </div>
                                  <div className="font-semibold truncate">{v.client_name}</div>
                                  <div className="text-[10px] text-slate-500 truncate">{v.site_name}</div>
                                  <div className="mt-1"><StatusBadge status={v.status} /></div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {assigningTicket && <AssignTicketModal ticket={assigningTicket} onClose={() => setAssigningTicket(null)} />}
    </div>
  );
};

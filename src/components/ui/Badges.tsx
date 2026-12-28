import React from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  translatePriority,
  translateRole,
  translateServiceType,
  translateSettlementStatus,
  translateTicketStatus,
  translateVisitStatus,
} from '../../lib/i18n';
import type { AvailabilityColor, ServiceType, SettlementStatus, TicketStatus, UserRole, VisitPriority, VisitStatus } from '../../types';
import { Cpu, Code2, Layers } from 'lucide-react';

const STATUS_STYLES: Record<VisitStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  Scheduled: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  Assigned: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  'On the Way': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  'In Progress': 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  Pending: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  Cancelled: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
};

export const StatusBadge: React.FC<{ status: VisitStatus; overdue?: boolean }> = ({ status, overdue }) => {
  const { language, tx } = useAuth();
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium border ${STATUS_STYLES[status]}`}>
        <span className="w-1.5 h-1.5 rounded-full bg-current mx-1.5 shrink-0" />
        {translateVisitStatus(status, language)}
      </span>
      {overdue && (
        <span className="inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-100 text-red-700 border border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800">
          {tx('Overdue', 'متأخرة')}
        </span>
      )}
    </span>
  );
};

const PRIORITY_STYLES: Record<VisitPriority, string> = {
  Low: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  Medium: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
  High: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  Critical: 'bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-800',
};

export const PriorityBadge: React.FC<{ priority: VisitPriority }> = ({ priority }) => {
  const { language } = useAuth();
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${PRIORITY_STYLES[priority]}`}>
      {translatePriority(priority, language)}
    </span>
  );
};

export const ServiceTypeBadge: React.FC<{ type: ServiceType }> = ({ type }) => {
  const { language } = useAuth();
  if (type === 'SW') {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-md text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800">
        <Code2 className="w-3.5 h-3.5 shrink-0" /> {translateServiceType('SW', language)}
      </span>
    );
  }
  if (type === 'HW') {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-md text-xs font-semibold bg-cyan-50 text-cyan-700 border border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800">
        <Cpu className="w-3.5 h-3.5 shrink-0" /> {translateServiceType('HW', language)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-0.5 rounded-md text-xs font-semibold bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800">
      <Layers className="w-3.5 h-3.5 shrink-0" /> {translateServiceType('SW and HW', language)}
    </span>
  );
};

export const RoleBadge: React.FC<{ role: UserRole }> = ({ role }) => {
  const { language } = useAuth();
  const styles: Record<UserRole, string> = {
    admin: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
    manager: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    call_center: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    engineer: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  };
  return (
    <span className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-full text-xs font-medium border ${styles[role]}`}>
      {translateRole(role, language)}
    </span>
  );
};

const TICKET_STYLES: Record<TicketStatus, string> = {
  New: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  'Waiting for Assignment': 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  Assigned: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
  Scheduled: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  'On the Way': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  'In Progress': 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  Pending: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
  Cancelled: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
};

export const TicketStatusBadge: React.FC<{ status: TicketStatus }> = ({ status }) => {
  const { language } = useAuth();
  return (
    <span className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium border ${TICKET_STYLES[status]}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current mx-1.5 shrink-0" />
      {translateTicketStatus(status, language)}
    </span>
  );
};

const AVAIL_STYLES: Record<AvailabilityColor, string> = {
  GREEN: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  BLUE: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  YELLOW: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  RED: 'bg-red-50 text-red-700 border-red-300 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
};

const AVAIL_DOT: Record<AvailabilityColor, string> = {
  GREEN: 'bg-emerald-500',
  BLUE: 'bg-blue-500',
  YELLOW: 'bg-amber-400',
  RED: 'bg-red-500',
};

export const AvailabilityBadge: React.FC<{ color: AvailabilityColor; label: string }> = ({ color, label }) => (
  <span className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-semibold border ${AVAIL_STYLES[color]}`}>
    <span className={`w-2 h-2 rounded-full shrink-0 ${AVAIL_DOT[color]}`} />
    {label}
  </span>
);

const SETTLEMENT_STYLES: Record<SettlementStatus, string> = {
  'Not Submitted': 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  Submitted: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  'Under Review': 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  Settled: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
};

export const SettlementStatusBadge: React.FC<{ status: SettlementStatus | string }> = ({ status }) => {
  const { language } = useAuth();
  const style = SETTLEMENT_STYLES[status as SettlementStatus] || SETTLEMENT_STYLES['Not Submitted'];
  return (
    <span className={`inline-flex items-center whitespace-nowrap px-2.5 py-0.5 rounded-full text-xs font-medium border ${style}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current mx-1.5 shrink-0" />
      {translateSettlementStatus(status, language)}
    </span>
  );
};

export const DemoBadge: React.FC = () => {
  const { tx } = useAuth();
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
      {tx('Demo', 'تجريبي')}
    </span>
  );
};

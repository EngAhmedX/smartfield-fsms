import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { PriorityBadge, ServiceTypeBadge, SettlementStatusBadge, StatusBadge } from '../ui/Badges';
import { DynamicSelect } from '../ui/DynamicSelect';
import { VisitCashCustodySection } from './VisitCashCustodySection';
import type { Visit } from '../../types';
import {
  X, MapPin, Phone, User as UserIcon, Clock, CheckCircle2, LogIn, LogOut,
  Upload, FileText, Trash2, ShieldCheck, AlertTriangle, Navigation, Wallet,
} from 'lucide-react';

interface VisitDetailModalProps {
  visit: Visit;
  onClose: () => void;
}

export const VisitDetailModal: React.FC<VisitDetailModalProps> = ({ visit: initialVisit, onClose }) => {
  const { user, visits, refreshAll, showToast, tx } = useAuth();
  // Always read latest hydrated visit from context
  const visit = visits.find((v) => v.id === initialVisit.id) || initialVisit;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const [tab, setTab] = useState<'overview' | 'report' | 'custody' | 'attachments'>('overview');
  const [busy, setBusy] = useState(false);

  // Pending modal state
  const [showPendingBox, setShowPendingBox] = useState(false);
  const [pendingReason, setPendingReason] = useState(visit.pending_reason || '');
  const [followUpReq, setFollowUpReq] = useState(visit.follow_up_required || '');

  // Report state
  const [workPerformed, setWorkPerformed] = useState(visit.report?.work_performed || '');
  const [swActivities, setSwActivities] = useState(visit.report?.software_activities || '');
  const [hwActivities, setHwActivities] = useState(visit.report?.hardware_activities || '');
  const [issuesIdentified, setIssuesIdentified] = useState(visit.report?.issues_identified || '');
  const [actionsTaken, setActionsTaken] = useState(visit.report?.actions_taken || '');
  const [pendingRequirements, setPendingRequirements] = useState(visit.report?.pending_requirements || '');
  const [recommendations, setRecommendations] = useState(visit.report?.recommendations || '');
  const [additionalNotes, setAdditionalNotes] = useState(visit.report?.additional_notes || '');
  const [issuesResolvedCount, setIssuesResolvedCount] = useState(visit.report?.issues_resolved_count ?? 1);
  const [followUpNeeded, setFollowUpNeeded] = useState(Boolean(visit.report?.follow_up_needed));
  const [isCriticalIssue, setIsCriticalIssue] = useState(false);
  const [csatRating, setCsatRating] = useState<number>(visit.csat_rating || 5);

  const canManage = user?.role === 'admin' || user?.role === 'manager';
  const canWork = canManage || user?.id === visit.assigned_engineer_id;

  const getGpsCoords = (): Promise<{ lat: number; lng: number } | undefined> =>
    new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(undefined);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: Number(pos.coords.latitude.toFixed(5)), lng: Number(pos.coords.longitude.toFixed(5)) }),
        () => resolve(undefined),
        { timeout: 4000 }
      );
    });

  const handleCheckIn = async () => {
    setBusy(true);
    try {
      const coords = await getGpsCoords();
      await api.checkInVisit(visit.id, coords);
      await refreshAll();
      showToast('Checked in successfully');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async (complete: boolean) => {
    setBusy(true);
    try {
      const coords = await getGpsCoords();
      await api.checkOutVisit(visit.id, { ...coords, complete });
      await refreshAll();
      showToast(complete ? 'Visit checked out and completed!' : 'Checked out successfully');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (status: string) => {
    setBusy(true);
    try {
      await api.updateVisit(visit.id, { status });
      await refreshAll();
      showToast(`Status updated to ${status}`);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPending = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingReason.trim()) {
      showToast('Pending reason is required', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.updateVisit(visit.id, {
        status: 'Pending',
        pending_reason: pendingReason.trim(),
        follow_up_required: followUpReq.trim(),
      });
      await refreshAll();
      setShowPendingBox(false);
      showToast('Visit marked as Pending');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    setBusy(true);
    try {
      await api.approveVisit(visit.id);
      await refreshAll();
      showToast('Visit approved');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.submitReport(visit.id, {
        work_performed: workPerformed,
        software_activities: swActivities,
        hardware_activities: hwActivities,
        issues_identified: issuesIdentified,
        actions_taken: actionsTaken,
        pending_requirements: pendingRequirements,
        recommendations,
        additional_notes: additionalNotes,
        issues_resolved_count: issuesResolvedCount,
        follow_up_needed: followUpNeeded,
        is_critical_issue: isCriticalIssue,
        csat_rating: csatRating,
      });
      await refreshAll();
      showToast('Visit report saved');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    setBusy(true);
    try {
      await api.uploadAttachments(visit.id, e.target.files);
      await refreshAll();
      showToast('Files uploaded');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleDeleteAttachment = async (attId: string) => {
    setBusy(true);
    try {
      await api.deleteAttachment(attId);
      await refreshAll();
      showToast('Attachment removed', 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteVisit = async () => {
    if (!confirm(`Permanently delete visit ${visit.reference_number}? This will remove its report, attachments, and cash custody/expenses.`)) return;
    setBusy(true);
    try {
      await api.deleteVisit(visit.id);
      await refreshAll();
      showToast(`Visit ${visit.reference_number} deleted`, 'info');
      onClose();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-blue-600">{visit.reference_number}</span>
              <ServiceTypeBadge type={visit.service_type} />
              <PriorityBadge priority={visit.priority} />
              <StatusBadge status={visit.status} overdue={visit.is_overdue} />
              {visit.manager_approved && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" /> Manager Approved
                </span>
              )}
            </div>
            <h2 className="font-bold text-lg mt-1">{visit.purpose}</h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {user?.role === 'admin' && (
              <button
                onClick={handleDeleteVisit}
                disabled={busy}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                title="Delete Visit (Admin)"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-6 border-b border-slate-200 dark:border-slate-800 flex gap-5 overflow-x-auto text-sm font-medium">
          {[
            { id: 'overview', label: tx('Overview & Check-In', 'نظرة عامة وتسجيل الحضور') },
            { id: 'report', label: `${tx('Visit Report', 'تقرير الزيارة')} ${visit.report ? '✓' : ''}` },
            { id: 'custody', label: `${tx('Cash Custody & Expenses', 'العهدة النقدية والمصاريف')} (${visit.expenses?.length || 0})` },
            { id: 'attachments', label: `${tx('Attachments', 'المرفقات')} (${visit.attachments.length})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`py-3 border-b-2 transition cursor-pointer ${
                tab === t.id
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-sm">
                  <div className="text-xs font-semibold uppercase text-slate-400">Client &amp; Site</div>
                  <div className="font-semibold text-base">{visit.client_name} &mdash; {visit.site_name}</div>
                  <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <MapPin className="w-4 h-4 shrink-0 text-slate-400 mt-0.5" />
                    <span>{visit.site_address}</span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                    <span className="flex items-center gap-1"><UserIcon className="w-3.5 h-3.5" /> {visit.contact_person}</span>
                    <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" /> {visit.contact_phone}</span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 text-sm">
                  <div className="text-xs font-semibold uppercase text-slate-400">Schedule &amp; Engineer</div>
                  <div className="font-semibold text-base">{visit.engineer_name}</div>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <Clock className="w-4 h-4 text-slate-400" />
                    <span>{visit.visit_date} &bull; {visit.scheduled_start_time} – {visit.scheduled_end_time}</span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {visit.check_in_at ? (
                      <div>
                        <strong>Checked In:</strong> {new Date(visit.check_in_at).toLocaleString()}
                        {visit.check_in_lat && ` (${visit.check_in_lat}, ${visit.check_in_lng})`}
                      </div>
                    ) : (
                      <span className="text-slate-400">Not checked in yet</span>
                    )}
                    {visit.check_out_at && (
                      <div className="mt-0.5">
                        <strong>Checked Out:</strong> {new Date(visit.check_out_at).toLocaleString()} ({visit.actual_duration_minutes} mins)
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {visit.description && (
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-sm">
                  <div className="text-xs font-semibold uppercase text-slate-400 mb-1">Scope &amp; Description</div>
                  <p className="text-slate-700 dark:text-slate-300">{visit.description}</p>
                </div>
              )}

              {/* Quick Cash Custody & Expense Summary Banner */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    <Wallet className="w-4 h-4 text-blue-600" /> Cash Custody:
                  </span>
                  <span>Received: <strong>${(visit.cash_custody?.cash_received ?? 0).toFixed(2)}</strong></span>
                  <span>Expenses: <strong>${(visit.cash_custody?.total_expenses ?? 0).toFixed(2)}</strong></span>
                  <span>
                    {(visit.cash_custody?.additional_spent ?? 0) > 0 ? (
                      <span className="text-rose-600 font-semibold">
                        Add&apos;l Spent: ${(visit.cash_custody?.additional_spent ?? 0).toFixed(2)}
                      </span>
                    ) : (
                      <span className="text-emerald-600 font-semibold">
                        Balance: ${(visit.cash_custody?.remaining_balance ?? 0).toFixed(2)}
                      </span>
                    )}
                  </span>
                  <SettlementStatusBadge status={visit.cash_custody?.settlement_status || 'Not Submitted'} />
                </div>
                <button
                  type="button"
                  onClick={() => setTab('custody')}
                  className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  Open Cash Custody &amp; Expenses &rarr;
                </button>
              </div>

              {visit.status === 'Pending' && visit.pending_reason && (
                <div className="p-4 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 text-sm">
                  <div className="font-semibold text-orange-800 dark:text-orange-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Pending Reason
                  </div>
                  <p className="text-xs text-orange-700 dark:text-orange-200 mt-1">{visit.pending_reason}</p>
                  {visit.follow_up_required && (
                    <p className="text-xs text-orange-700 dark:text-orange-200 mt-1">
                      <strong>Follow-up Required:</strong> {visit.follow_up_required}
                    </p>
                  )}
                </div>
              )}

              {/* Action Bar */}
              {canWork && visit.status !== 'Cancelled' && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap gap-2.5">
                  {['Assigned', 'Scheduled'].includes(visit.status) && (
                    <button
                      disabled={busy}
                      onClick={() => handleStatusChange('On the Way')}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5" /> {tx('On the Way', 'في الطريق')}
                    </button>
                  )}
                  {!visit.check_in_at && visit.status !== 'Completed' && (
                    <button
                      disabled={busy}
                      onClick={handleCheckIn}
                      className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" /> {tx('Check In (GPS)', 'تسجيل حضور (GPS)')}
                    </button>
                  )}
                  {visit.check_in_at && !visit.check_out_at && (
                    <button
                      disabled={busy}
                      onClick={() => handleCheckOut(true)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" /> {tx('Check Out & Complete', 'انصراف وإتمام الزيارة')}
                    </button>
                  )}
                  {visit.status !== 'Completed' && (
                    <button
                      disabled={busy}
                      onClick={() => setShowPendingBox((s) => !s)}
                      className="px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Mark Pending
                    </button>
                  )}
                  {canManage && visit.status === 'Completed' && !visit.manager_approved && (
                    <button
                      disabled={busy}
                      onClick={handleApprove}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve Completed Visit
                    </button>
                  )}
                  {canManage && visit.status !== 'Completed' && (
                    <button
                      disabled={busy}
                      onClick={() => handleStatusChange('Cancelled')}
                      className="px-3.5 py-2 rounded-xl border border-rose-300 text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer ml-auto"
                    >
                      Cancel Visit
                    </button>
                  )}
                </div>
              )}

              {showPendingBox && (
                <form onSubmit={handleMarkPending} className="p-4 rounded-xl border border-orange-200 bg-orange-50/50 dark:bg-orange-950/20 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Pending Reason (Configurable List) *</label>
                    <DynamicSelect
                      categoryCode="pending_reasons"
                      value={pendingReason}
                      onChange={setPendingReason}
                    />
                    <input
                      type="text"
                      required
                      value={pendingReason}
                      onChange={(e) => setPendingReason(e.target.value)}
                      placeholder="Or customize pending reason details..."
                      className="mt-2 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Follow-up Requirements (Configurable List)</label>
                    <DynamicSelect
                      categoryCode="follow_up_reasons"
                      value={followUpReq}
                      onChange={setFollowUpReq}
                      allOptionLabel="Select or type follow-up reason..."
                    />
                    <input
                      type="text"
                      value={followUpReq}
                      onChange={(e) => setFollowUpReq(e.target.value)}
                      placeholder="e.g., Re-schedule visit once RMA arrives"
                      className="mt-2 w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowPendingBox(false)} className="px-3 py-1.5 text-xs rounded-lg border cursor-pointer">Cancel</button>
                    <button type="submit" disabled={busy} className="px-3 py-1.5 text-xs rounded-lg bg-orange-600 text-white font-semibold cursor-pointer">Save Pending Status</button>
                  </div>
                </form>
              )}
            </>
          )}

          {tab === 'report' && (
            <form onSubmit={handleSaveReport} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Work Performed *</label>
                <textarea
                  rows={2}
                  required
                  value={workPerformed}
                  onChange={(e) => setWorkPerformed(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  placeholder="Summary of work completed on site..."
                />
              </div>

              {(visit.service_type === 'SW' || visit.service_type === 'SW and HW' || visit.service_type === 'Both') && (
                <div>
                  <label className="block text-xs font-semibold mb-1 text-violet-700 dark:text-violet-300">
                    Software (SW) Activities {visit.service_type === 'SW and HW' || visit.service_type === 'Both' ? '*' : ''}
                  </label>
                  <textarea
                    rows={2}
                    required={visit.service_type === 'SW and HW' || visit.service_type === 'Both'}
                    value={swActivities}
                    onChange={(e) => setSwActivities(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-violet-200 dark:border-violet-800 bg-violet-50/30 dark:bg-violet-950/20 text-sm"
                    placeholder="Patches applied, config changes, DB checks, service restarts..."
                  />
                </div>
              )}

              {(visit.service_type === 'HW' || visit.service_type === 'SW and HW' || visit.service_type === 'Both') && (
                <div>
                  <label className="block text-xs font-semibold mb-1 text-cyan-700 dark:text-cyan-300">
                    Hardware (HW) Activities {visit.service_type === 'SW and HW' || visit.service_type === 'Both' ? '*' : ''}
                  </label>
                  <textarea
                    rows={2}
                    required={visit.service_type === 'SW and HW' || visit.service_type === 'Both'}
                    value={hwActivities}
                    onChange={(e) => setHwActivities(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-cyan-200 dark:border-cyan-800 bg-cyan-50/30 dark:bg-cyan-950/20 text-sm"
                    placeholder="Parts replaced, cabling, firmware flashes, diagnostics..."
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Issues Identified</label>
                  <textarea
                    rows={2}
                    value={issuesIdentified}
                    onChange={(e) => setIssuesIdentified(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Actions Taken *</label>
                  <textarea
                    rows={2}
                    required
                    value={actionsTaken}
                    onChange={(e) => setActionsTaken(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Pending Requirements</label>
                  <input
                    type="text"
                    value={pendingRequirements}
                    onChange={(e) => setPendingRequirements(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Recommendations</label>
                  <input
                    type="text"
                    value={recommendations}
                    onChange={(e) => setRecommendations(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                <div>
                  <label className="block text-xs font-semibold mb-1">Issues Resolved Count</label>
                  <input
                    type="number"
                    min={0}
                    value={issuesResolvedCount}
                    onChange={(e) => setIssuesResolvedCount(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Customer Satisfaction (1-5)</label>
                  <select
                    value={csatRating}
                    onChange={(e) => setCsatRating(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} Star{n > 1 ? 's' : ''}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5 pt-4">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input type="checkbox" checked={followUpNeeded} onChange={(e) => setFollowUpNeeded(e.target.checked)} />
                    Follow-up visit needed
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-red-600 cursor-pointer">
                    <input type="checkbox" checked={isCriticalIssue} onChange={(e) => setIsCriticalIssue(e.target.checked)} />
                    Flag critical issue alert
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Additional Notes</label>
                <input
                  type="text"
                  value={additionalNotes}
                  onChange={(e) => setAdditionalNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>

              {canWork && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {busy ? tx('Saving...', 'جاري الحفظ...') : tx('Submit Visit Report', 'إرسال تقرير الزيارة')}
                  </button>
                </div>
              )}
            </form>
          )}

          {tab === 'custody' && (
            <VisitCashCustodySection visit={visit} canWork={canWork} canManage={canManage} />
          )}

          {tab === 'attachments' && (
            <div className="space-y-4">
              {canWork && (
                <label className="flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 cursor-pointer transition bg-slate-50/50 dark:bg-slate-800/30">
                  <Upload className="w-7 h-7 text-blue-600 mb-2" />
                  <span className="text-sm font-semibold">Upload Site Photos, PDFs, or Supporting Docs</span>
                  <span className="text-xs text-slate-500 mt-1">Multiple files supported (up to 15MB each)</span>
                  <input type="file" multiple accept="image/*,.pdf,.doc,.docx,.txt,.csv" onChange={handleFileUpload} className="hidden" />
                </label>
              )}

              {visit.attachments.length === 0 ? (
                <div className="text-center py-8 text-sm text-slate-500">No attachments uploaded for this visit yet.</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {visit.attachments.map((att) => (
                    <div key={att.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {att.file_type.startsWith('image/') ? (
                          <img src={att.storage_path} alt={att.file_name} className="w-12 h-12 rounded-lg object-cover border" />
                        ) : (
                          <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                            <FileText className="w-6 h-6 text-blue-600" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <a
                            href={att.storage_path}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm font-medium text-blue-600 hover:underline truncate block"
                          >
                            {att.file_name}
                          </a>
                          <div className="text-xs text-slate-500">{(att.file_size / 1024).toFixed(1)} KB</div>
                        </div>
                      </div>
                      {canWork && (
                        <button
                          onClick={() => handleDeleteAttachment(att.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Delete attachment"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

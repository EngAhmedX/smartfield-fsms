import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { AvailabilityBadge, PriorityBadge, ServiceTypeBadge, StatusBadge } from '../ui/Badges';
import type { AvailabilityResponse, EngineerAvailability, EngineerDayVisitSummary, Ticket } from '../../types';
import {
  X, MapPin, Calendar, Clock, Sparkles, Navigation, AlertTriangle,
  CheckCircle2, ShieldAlert, UserCheck, CalendarClock,
} from 'lucide-react';

interface AssignTicketModalProps {
  ticket: Ticket;
  onClose: () => void;
}

export const AssignTicketModal: React.FC<AssignTicketModalProps> = ({ ticket, onClose }) => {
  const { refreshAll, showToast } = useAuth();
  const [visitDate, setVisitDate] = useState(ticket.requested_visit_date);
  const [startTime, setStartTime] = useState(ticket.preferred_visit_time);
  const [endTime, setEndTime] = useState(ticket.preferred_end_time || '16:00');
  const [loading, setLoading] = useState(true);
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [selectedEngineerId, setSelectedEngineerId] = useState<string>(
    ticket.linked_visit?.assigned_engineer_id || ''
  );
  const [overrideConflict, setOverrideConflict] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inline existing visit reschedule
  const [reschedulingVisit, setReschedulingVisit] = useState<EngineerDayVisitSummary | null>(null);
  const [reschedDate, setReschedDate] = useState(visitDate);
  const [reschedStart, setReschedStart] = useState('');
  const [reschedEnd, setReschedEnd] = useState('');

  const fetchAvailability = async () => {
    setLoading(true);
    try {
      const res = await api.getScheduleAvailability({
        date: visitDate,
        start_time: startTime,
        end_time: endTime,
        site_id: ticket.site_id,
        service_type: ticket.service_type,
        exclude_visit_id: ticket.linked_visit_id || undefined,
      });
      setAvailability(res);
      if (!selectedEngineerId && res.engineers.length > 0) {
        const bestFree = res.engineers.find((e: EngineerAvailability) => !e.has_overlap);
        setSelectedEngineerId((bestFree || res.engineers[0]).engineer.id);
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to load engineer availability', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAvailability();
  }, [visitDate, startTime, endTime, ticket.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectedEval = availability?.engineers.find((e) => e.engineer.id === selectedEngineerId) || null;

  const handleConfirmAssignment = async () => {
    if (!selectedEngineerId) return;
    setSubmitting(true);
    try {
      const updated = await api.assignTicket(ticket.id, {
        engineer_id: selectedEngineerId,
        visit_date: visitDate,
        start_time: startTime,
        end_time: endTime,
        override_conflict: overrideConflict,
        override_reason: overrideReason,
        notes,
      });
      await refreshAll();
      showToast(
        `${updated.reference_number} assigned to ${selectedEval?.engineer.full_name} (Linked Visit ${updated.linked_visit?.reference_number})`
      );
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Assignment failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRescheduleExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reschedulingVisit) return;
    try {
      await api.updateVisit(reschedulingVisit.id, {
        visit_date: reschedDate,
        scheduled_start_time: reschedStart,
        scheduled_end_time: reschedEnd,
      });
      setReschedulingVisit(null);
      await refreshAll();
      await fetchAvailability();
      showToast(`Rescheduled ${reschedulingVisit.reference_number}`);
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-blue-600">{ticket.reference_number}</span>
              <ServiceTypeBadge type={ticket.service_type} />
              <PriorityBadge priority={ticket.priority} />
            </div>
            <h2 className="font-bold text-lg mt-1">
              Field Service Head &mdash; Smart Engineer Availability &amp; Assignment
            </h2>
            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-3">
              <span><strong>Client:</strong> {ticket.client_name} &bull; {ticket.site_name}</span>
              <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {ticket.site_address}</span>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Date/Time Slot Controls + Legend */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Calendar className="w-4 h-4 text-blue-600" />
              <input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Clock className="w-4 h-4 text-blue-600" />
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <span>to</span>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <AvailabilityBadge color="GREEN" label="Free" />
            <AvailabilityBadge color="BLUE" label="Slot Open" />
            <AvailabilityBadge color="YELLOW" label="On-Site Now" />
            <AvailabilityBadge color="RED" label="Busy / Overlap" />
          </div>
        </div>

        {/* Body: All Engineers Table + Confirmation Summary */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Calculating engineer time slots, travel distances, and recommendations...
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-3">Select</th>
                      <th className="px-3 py-3">Engineer &amp; Match</th>
                      <th className="px-3 py-3">Availability Indicator</th>
                      <th className="px-3 py-3">Existing Visits on {visitDate}</th>
                      <th className="px-3 py-3">Proximity &amp; Travel</th>
                      <th className="px-3 py-3 text-center">Day Visits</th>
                      <th className="px-3 py-3">Next Free</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {availability?.engineers.map((item, idx) => {
                      const isSelected = selectedEngineerId === item.engineer.id;
                      return (
                        <tr
                          key={item.engineer.id}
                          onClick={() => {
                            setSelectedEngineerId(item.engineer.id);
                            setOverrideConflict(false);
                          }}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/40'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="px-3 py-3">
                            <input
                              type="radio"
                              name="selectedEngineer"
                              checked={isSelected}
                              onChange={() => setSelectedEngineerId(item.engineer.id)}
                              className="w-4 h-4 accent-blue-600 cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-sm text-slate-900 dark:text-white">
                                {item.engineer.full_name}
                              </span>
                              <ServiceTypeBadge type={item.engineer.specialization} />
                              {idx === 0 && !item.has_overlap && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200">
                                  <Sparkles className="w-3 h-3" /> Top Match ({item.recommendation_score})
                                </span>
                              )}
                              {item.is_nearby_candidate && idx !== 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-200">
                                  <Navigation className="w-3 h-3" /> Nearby Candidate
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                              Score: <strong>{item.recommendation_score}/100</strong> &bull; {item.recommendation_reasons.join(' • ')}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <AvailabilityBadge color={item.availability_color} label={item.availability_label} />
                            {item.travel_warning && (
                              <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-1 max-w-[220px]">
                                {item.travel_warning}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 min-w-[250px]">
                            {item.day_visits.length === 0 ? (
                              <span className="text-slate-400 italic">No visits scheduled on {visitDate}</span>
                            ) : (
                              <div className="space-y-1.5">
                                {item.day_visits.map((dv) => {
                                  const isConflict = item.overlapping_visits.some((ov) => ov.id === dv.id);
                                  return (
                                    <div
                                      key={dv.id}
                                      onClick={(e) => e.stopPropagation()}
                                      className={`p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                                        isConflict
                                          ? 'border-red-300 bg-red-50/70 dark:border-red-800 dark:bg-red-950/30'
                                          : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60'
                                      }`}
                                    >
                                      <div>
                                        <div className="font-semibold">
                                          {dv.scheduled_start_time}–{dv.scheduled_end_time} &bull; {dv.client_name}
                                        </div>
                                        <div className="text-slate-500">
                                          {dv.site_name} &bull; <StatusBadge status={dv.status} />
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReschedulingVisit(dv);
                                          setReschedDate(visitDate);
                                          setReschedStart(dv.scheduled_start_time);
                                          setReschedEnd(dv.scheduled_end_time);
                                        }}
                                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-600 hover:bg-white dark:hover:bg-slate-700 text-[10px] font-semibold shrink-0 cursor-pointer"
                                        title="Reschedule existing visit"
                                      >
                                        Reschedule
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            {item.distance_km !== null ? (
                              <div>
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {item.distance_km} km &bull; ~{item.estimated_travel_minutes} mins
                                </div>
                                <div className="text-[11px] text-slate-500 max-w-[180px] truncate" title={item.anchor_site_name || ''}>
                                  From: {item.anchor_site_name}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">No prior site on date</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center font-bold text-sm">{item.assigned_count_today}</td>
                          <td className="px-3 py-3 font-mono font-semibold text-blue-600 whitespace-nowrap">
                            {item.next_available_time}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Inline Reschedule Existing Visit Box */}
          {reschedulingVisit && (
            <form
              onSubmit={handleRescheduleExisting}
              className="p-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 flex flex-wrap items-end gap-3"
            >
              <div className="flex-1 min-w-[200px]">
                <div className="text-xs font-bold text-blue-800 dark:text-blue-200 flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4" /> Reschedule Existing Visit {reschedulingVisit.reference_number}
                </div>
                <div className="text-[11px] text-slate-500">
                  {reschedulingVisit.client_name} ({reschedulingVisit.site_name})
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">New Date</label>
                <input type="date" required value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} className="px-2.5 py-1.5 rounded-lg border text-xs dark:bg-slate-800 dark:border-slate-700" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Start</label>
                <input type="time" required value={reschedStart} onChange={(e) => setReschedStart(e.target.value)} className="px-2.5 py-1.5 rounded-lg border text-xs dark:bg-slate-800 dark:border-slate-700" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">End</label>
                <input type="time" required value={reschedEnd} onChange={(e) => setReschedEnd(e.target.value)} className="px-2.5 py-1.5 rounded-lg border text-xs dark:bg-slate-800 dark:border-slate-700" />
              </div>
              <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer">
                Save Reschedule
              </button>
              <button type="button" onClick={() => setReschedulingVisit(null)} className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer">
                Cancel
              </button>
            </form>
          )}

          {/* Confirmation Summary */}
          {selectedEval && (
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                  Pre-Assignment Confirmation Summary
                </h3>
                <AvailabilityBadge color={selectedEval.availability_color} label={selectedEval.availability_label} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-400 font-semibold uppercase text-[10px]">Selected Engineer</div>
                  <div className="font-bold text-sm mt-0.5">{selectedEval.engineer.full_name}</div>
                  <div className="text-slate-500">{selectedEval.assigned_count_today} visit(s) on {visitDate}</div>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-400 font-semibold uppercase text-[10px]">Ticket Details</div>
                  <div className="font-bold text-sm mt-0.5">{ticket.reference_number}</div>
                  <div className="text-slate-500 truncate">{ticket.client_name} &bull; {ticket.service_type}</div>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-400 font-semibold uppercase text-[10px]">Scheduled Date &amp; Time</div>
                  <div className="font-bold text-sm mt-0.5">{visitDate}</div>
                  <div className="text-slate-500">{startTime} – {endTime}</div>
                </div>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="text-slate-400 font-semibold uppercase text-[10px]">Estimated Travel</div>
                  <div className="font-bold text-sm mt-0.5">
                    {selectedEval.estimated_travel_minutes !== null
                      ? `~${selectedEval.estimated_travel_minutes} mins (${selectedEval.distance_km} km)`
                      : 'N/A (First visit)'}
                  </div>
                  <div className="text-slate-500 truncate">
                    {selectedEval.anchor_site_name || 'No prior site'}
                  </div>
                </div>
              </div>

              {selectedEval.has_overlap && (
                <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 space-y-2.5">
                  <div className="text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Schedule Conflict Detected: Overlaps {selectedEval.overlapping_visits.map((ov) => `${ov.reference_number} (${ov.scheduled_start_time}–${ov.scheduled_end_time})`).join(', ')}
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-red-800 dark:text-red-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overrideConflict}
                      onChange={(e) => setOverrideConflict(e.target.checked)}
                      className="accent-red-600"
                    />
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Authorized Manager Override: Assign despite overlapping schedule
                  </label>
                  {overrideConflict && (
                    <input
                      type="text"
                      required
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Mandatory override justification (audited)..."
                      className="w-full px-3 py-2 rounded-xl border border-red-300 dark:border-red-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional dispatch notes for assignment history..."
                  className="flex-1 min-w-[240px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
                <div className="flex items-center gap-2">
                  <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border text-xs font-medium cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submitting || (selectedEval.has_overlap && (!overrideConflict || !overrideReason.trim()))}
                    onClick={handleConfirmAssignment}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {submitting ? 'Assigning...' : 'Confirm Assignment & Notify Engineer'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

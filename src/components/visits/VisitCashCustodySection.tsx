import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { DynamicSelect } from '../ui/DynamicSelect';
import { SettlementStatusBadge } from '../ui/Badges';
import type { Visit, VisitExpense } from '../../types';
import {
  Wallet, Plus, Trash2, Upload, FileText, Image as ImageIcon,
  CheckCircle2, XCircle, Clock, Lock, Unlock, MessageSquareWarning,
  Send, BadgeCheck, Pencil, Check, X, History, AlertCircle,
} from 'lucide-react';

interface Props {
  visit: Visit;
  canWork: boolean;
  canManage: boolean;
}

const fmt = (n: number | undefined | null) => `$${(Number(n) || 0).toFixed(2)}`;

export const VisitCashCustodySection: React.FC<Props> = ({ visit, canWork, canManage }) => {
  const { refreshAll, showToast, getDefaultOptionName, tx } = useAuth();
  const custody = visit.cash_custody || {
    id: null,
    visit_id: visit.id,
    cash_received: 0,
    total_expenses: 0,
    remaining_balance: 0,
    additional_spent: 0,
    settlement_status: 'Not Submitted' as const,
    submitted_by: null,
    submitted_at: null,
    reviewed_by: null,
    reviewed_by_name: null,
    reviewed_at: null,
    manager_comment: '',
    doc_request_note: '',
    reopened_by: null,
    reopened_at: null,
    reopen_reason: '',
    settled_by: null,
    settled_at: null,
  };
  const expenses = visit.expenses || [];
  const history = visit.expense_history || [];

  const isLocked = custody.settlement_status === 'Approved' || custody.settlement_status === 'Settled';
  const canEditFinancials = canWork && !isLocked;

  const [busy, setBusy] = useState(false);
  const [cashInput, setCashInput] = useState(String(custody.cash_received ?? 0));

  useEffect(() => {
    setCashInput(String(custody.cash_received ?? 0));
  }, [custody.cash_received, visit.id]);

  // Add Line state
  const defaultCat = getDefaultOptionName('expense_category', 'Transportation');
  const [newCategory, setNewCategory] = useState(defaultCat);
  const [newDescription, setNewDescription] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newDate, setNewDate] = useState(visit.visit_date || new Date().toISOString().slice(0, 10));
  const [newReceiptFile, setNewReceiptFile] = useState<File | null>(null);

  // Edit Line state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editDate, setEditDate] = useState('');

  // Manager Review / Submit state
  const [submitNote, setSubmitNote] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  // Live financial preview (uses cashInput if valid while editing, else stored cash_received)
  const preview = useMemo(() => {
    const parsedCash = Number(cashInput);
    const effectiveCash = Number.isFinite(parsedCash) && parsedCash >= 0 ? parsedCash : custody.cash_received;
    const totalExp = expenses.reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
    const diff = effectiveCash - totalExp;
    return {
      cash: Math.round(effectiveCash * 100) / 100,
      total: Math.round(totalExp * 100) / 100,
      remaining: diff >= 0 ? Math.round(diff * 100) / 100 : 0,
      additional: diff < 0 ? Math.round(Math.abs(diff) * 100) / 100 : 0,
      unsavedCash: Math.abs(effectiveCash - custody.cash_received) > 0.001,
    };
  }, [cashInput, custody.cash_received, expenses]);

  const handleSaveCash = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(cashInput);
    if (!Number.isFinite(val) || val < 0) {
      showToast('Cash Received must be 0 or a positive number.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.updateCashCustody(visit.id, val);
      await refreshAll();
      showToast('Cash custody updated');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddLine = async (e: React.FormEvent) => {
    e.preventDefault();
    const desc = newDescription.trim();
    const amt = Number(newAmount);
    if (!desc) {
      showToast('Expense description is required.', 'error');
      return;
    }
    if (!Number.isFinite(amt) || amt < 0 || newAmount === '') {
      showToast('Please enter a valid expense amount (0 or greater).', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.addVisitExpense(visit.id, {
        category: newCategory || defaultCat,
        description: desc,
        amount: amt,
        expense_date: newDate || visit.visit_date,
      });
      if (newReceiptFile && res?.expense_id) {
        await api.uploadExpenseReceipt(visit.id, res.expense_id, newReceiptFile);
      }
      await refreshAll();
      setNewDescription('');
      setNewAmount('');
      setNewReceiptFile(null);
      showToast('Expense line added');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (exp: VisitExpense) => {
    setEditingId(exp.id);
    setEditCategory(exp.category);
    setEditDescription(exp.description);
    setEditAmount(String(exp.amount));
    setEditDate(exp.expense_date);
  };

  const handleSaveEdit = async (expenseId: string) => {
    if (!editDescription.trim()) {
      showToast('Expense description is required.', 'error');
      return;
    }
    const amt = Number(editAmount);
    if (!Number.isFinite(amt) || amt < 0) {
      showToast('Expense amount must be 0 or greater.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.updateVisitExpense(visit.id, expenseId, {
        category: editCategory,
        description: editDescription.trim(),
        amount: amt,
        expense_date: editDate,
      });
      await refreshAll();
      setEditingId(null);
      showToast('Expense line updated');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLine = async (expenseId: string) => {
    setBusy(true);
    try {
      await api.deleteVisitExpense(visit.id, expenseId);
      await refreshAll();
      showToast('Expense line removed', 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadReceipt = async (expenseId: string, file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await api.uploadExpenseReceipt(visit.id, expenseId, file);
      await refreshAll();
      showToast('Receipt uploaded');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReceipt = async (expenseId: string) => {
    setBusy(true);
    try {
      await api.deleteExpenseReceipt(visit.id, expenseId);
      await refreshAll();
      showToast('Receipt removed', 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReport = async () => {
    setBusy(true);
    try {
      await api.submitVisitExpenses(visit.id, submitNote.trim() || undefined);
      await refreshAll();
      setSubmitNote('');
      showToast('Cash custody & expenses submitted for review');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewAction = async (
    action: 'under_review' | 'request_docs' | 'approve' | 'reject' | 'settle' | 'reopen'
  ) => {
    if ((action === 'reject' || action === 'request_docs' || action === 'reopen') && !reviewComment.trim()) {
      showToast(
        action === 'reopen'
          ? 'Please enter an authorized reopening reason.'
          : action === 'request_docs'
          ? 'Please describe which additional documentation is required.'
          : 'Please provide a rejection reason.',
        'error'
      );
      return;
    }
    setBusy(true);
    try {
      await api.reviewVisitExpenses(visit.id, { action, comment: reviewComment.trim() || undefined });
      await refreshAll();
      setReviewComment('');
      const labels: Record<typeof action, string> = {
        under_review: 'Marked Under Review',
        request_docs: 'Additional documentation requested',
        approve: 'Expense report approved & locked',
        reject: 'Expense report rejected',
        settle: 'Expense report marked as Settled',
        reopen: 'Expense report reopened for editing',
      };
      showToast(labels[action]);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Status & Lock / Alert Banners */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet className="w-5 h-5 text-blue-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tx('Cash Custody & Visit Expenses', 'العهدة النقدية ومصاريف الزيارة')}</h3>
            <p className="text-xs text-slate-500">
              {tx('Track company cash given, itemized expenses, receipts, and settlement approval', 'متابعة العهدة النقدية والمصاريف المفصلة والإيصالات وحالة التسوية')}
            </p>
          </div>
        </div>
        <SettlementStatusBadge status={custody.settlement_status} />
      </div>

      {isLocked && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">
              Expense Report {custody.settlement_status} — Editing Locked
            </div>
            <div>
              {custody.reviewed_by_name ? `Reviewed by ${custody.reviewed_by_name}. ` : ''}
              Modifications are blocked until an authorized manager reopens this expense report.
            </div>
          </div>
        </div>
      )}

      {custody.doc_request_note && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <MessageSquareWarning className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Additional Documentation Requested</div>
            <div>{custody.doc_request_note}</div>
          </div>
        </div>
      )}

      {custody.manager_comment && !custody.doc_request_note && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
            custody.settlement_status === 'Rejected'
              ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
              : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Manager Comment{custody.reviewed_by_name ? ` (${custody.reviewed_by_name})` : ''}: </span>
            {custody.manager_comment}
          </div>
        </div>
      )}

      {/* Automatic Financial Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-[11px] font-semibold uppercase text-slate-400">{tx('Cash Received', 'العهدة المستلمة')}</div>
          <div className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">{fmt(preview.cash)}</div>
          {preview.unsavedCash && <div className="text-[10px] text-amber-600 font-medium">{tx('Unsaved preview', 'معاينة غير محفوظة')}</div>}
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <div className="text-[11px] font-semibold uppercase text-slate-400">{tx('Total Expenses', 'إجمالي المصروفات')} ({expenses.length})</div>
          <div className="text-lg font-bold text-blue-600 dark:text-blue-400 mt-0.5">{fmt(preview.total)}</div>
        </div>
        <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
          <div className="text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">{tx('Remaining Balance', 'الرصيد المتبقي')}</div>
          <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">{fmt(preview.remaining)}</div>
        </div>
        <div
          className={`p-3.5 rounded-xl border ${
            preview.additional > 0
              ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
              : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
          }`}
        >
          <div
            className={`text-[11px] font-semibold uppercase ${
              preview.additional > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-400'
            }`}
          >
            {tx('Additional Spent', 'المصروف الإضافي')}
          </div>
          <div
            className={`text-lg font-bold mt-0.5 ${
              preview.additional > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-500'
            }`}
          >
            {fmt(preview.additional)}
          </div>
        </div>
      </div>

      {/* Cash Custody Received Input */}
      <form
        onSubmit={handleSaveCash}
        className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
            Cash Received from Company ($)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            disabled={!canEditFinancials || busy}
            value={cashInput}
            onChange={(e) => setCashInput(e.target.value)}
            placeholder="0.00"
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold disabled:opacity-60"
          />
        </div>
        {canEditFinancials && (
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            Save Cash Custody
          </button>
        )}
      </form>

      {/* Expense Lines List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900">
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
          <span className="text-xs font-bold uppercase text-slate-600 dark:text-slate-300">
            Expense Entries ({expenses.length})
          </span>
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Sum: {fmt(preview.total)}
          </span>
        </div>

        {expenses.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No expenses recorded for this visit yet. Visits with zero cash custody or zero expenses are fully supported.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {expenses.map((exp) => {
              const isEditing = editingId === exp.id;
              return (
                <div key={exp.id} className="p-3.5 text-xs space-y-2 hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  {isEditing ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-3">
                        <DynamicSelect
                          categoryCode="expense_category"
                          value={editCategory}
                          onChange={setEditCategory}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                          placeholder="Expense description"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-1 flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(exp.id)}
                          disabled={busy}
                          className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                          title="Save"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800">
                            {exp.category}
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-slate-100">{exp.description}</span>
                          <span className="text-slate-400">&bull; {exp.expense_date}</span>
                        </div>

                        {/* Receipt link or uploader */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {exp.receipt_storage_path ? (
                            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                              {exp.receipt_file_type?.startsWith('image/') ? (
                                <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <FileText className="w-3.5 h-3.5 text-blue-600" />
                              )}
                              <a
                                href={exp.receipt_storage_path}
                                target="_blank"
                                rel="noreferrer"
                                className="text-blue-600 hover:underline font-medium max-w-[200px] truncate"
                              >
                                {exp.receipt_file_name || 'View Receipt'}
                              </a>
                              {canEditFinancials && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteReceipt(exp.id)}
                                  className="text-slate-400 hover:text-red-600 ml-1 cursor-pointer"
                                  title="Remove receipt"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ) : canEditFinancials ? (
                            <label className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer">
                              <Upload className="w-3 h-3" /> Attach Receipt (Image/PDF)
                              <input
                                type="file"
                                accept="image/*,.pdf"
                                className="hidden"
                                onChange={(e) => {
                                  handleUploadReceipt(exp.id, e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          ) : (
                            <span className="text-[11px] text-slate-400">No receipt attached</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{fmt(exp.amount)}</span>
                        {canEditFinancials && (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(exp)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                              title="Edit expense"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLine(exp.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              title="Delete expense"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Add Line Form */}
        {canEditFinancials && (
          <form
            onSubmit={handleAddLine}
            className="p-4 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-700 space-y-3"
          >
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-blue-600" /> Add Expense Line
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Category *</label>
                <DynamicSelect
                  categoryCode="expense_category"
                  value={newCategory}
                  onChange={setNewCategory}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Description *</label>
                <input
                  type="text"
                  required
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="e.g. Fuel for highway trip, client parking..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Amount ($) *</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={newAmount}
                  onChange={(e) => setNewAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Expense Date *</label>
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs cursor-pointer hover:border-blue-500">
                <Upload className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="truncate max-w-xs">
                  {newReceiptFile ? newReceiptFile.name : 'Attach Receipt (Image / PDF, Optional)'}
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    setNewReceiptFile(e.target.files?.[0] || null);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
            <Plus className="w-3.5 h-3.5" /> {tx('Add Line', 'إضافة بند')}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Engineer Submit Section */}
      {canEditFinancials && (
        <div className="p-4 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex-1 min-w-[200px]">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">Submit Expense Report for Approval</div>
            <input
              type="text"
              value={submitNote}
              onChange={(e) => setSubmitNote(e.target.value)}
              placeholder="Optional note for manager (e.g. Zero expenses incurred on this visit)..."
              className="mt-1.5 w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleSubmitReport}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            {custody.settlement_status === 'Rejected'
              ? tx('Resubmit Expense Report', 'إعادة تقديم تقرير المصاريف')
              : tx('Submit Expense Report', 'تقديم تقرير المصاريف')}
          </button>
        </div>
      )}

      {/* Manager Review & Settlement Controls */}
      {canManage && (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
          <div className="text-xs font-bold uppercase text-slate-500">Manager Review &amp; Settlement Controls</div>
          <textarea
            rows={2}
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder="Manager comment, documentation request, rejection reason, or authorized reopen reason..."
            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
          <div className="flex flex-wrap gap-2">
            {!isLocked && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReviewAction('under_review')}
                  className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" /> Mark Under Review
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReviewAction('request_docs')}
                  className="px-3 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquareWarning className="w-3.5 h-3.5" /> Request Additional Docs
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReviewAction('approve')}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve Expenses
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleReviewAction('reject')}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" /> Reject
                </button>
              </>
            )}

            {custody.settlement_status !== 'Settled' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReviewAction('settle')}
                className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <BadgeCheck className="w-3.5 h-3.5" /> Mark Settled
              </button>
            )}

            {isLocked && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleReviewAction('reopen')}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" /> Authorized Reopen
              </button>
            )}
          </div>
        </div>
      )}

      {/* Financial Change & Approval History */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowHistory(!showHistory)}
          className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <History className="w-4 h-4 text-slate-500" /> Financial Change &amp; Approval History ({history.length})
          </span>
          <span className="text-blue-600">{showHistory ? 'Hide' : 'View History'}</span>
        </button>

        {showHistory && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto bg-white dark:bg-slate-900">
            {history.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">No financial changes recorded yet.</div>
            ) : (
              history.map((h) => (
                <div key={h.id} className="p-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {h.action} &bull; <span className="font-normal text-slate-500">{h.actor_name} ({h.actor_role})</span>
                    </span>
                    <span className="text-[11px] text-slate-400">{new Date(h.created_at).toLocaleString()}</span>
                  </div>
                  {h.comment && <div className="text-slate-600 dark:text-slate-300">{h.comment}</div>}
                  <div className="text-[11px] text-slate-400">
                    Status: <strong className="text-slate-600 dark:text-slate-300">{h.new_status}</strong> &bull;
                    Cash: {fmt(h.cash_received)} &bull; Expenses: {fmt(h.total_expenses)} &bull;
                    Balance: {fmt(h.remaining_balance)} &bull; Add&apos;l: {fmt(h.additional_spent)}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import api from '../api/client';
import { formatCurrency, formatDate, toBanglaDigits } from '../lib/format';
import { HandCoins, Plus, Trash2, X, RefreshCw } from 'lucide-react';

const today = () => new Date().toISOString().split('T')[0];
const DURATIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const NOTE_OPTIONS = ['ব্যবসা', 'ব্যক্তিগত'];
const DAYS_PER_MONTH = 30;
const bnMonths = (m) => `${toBanglaDigits(m)} মাস`;

// সদস্যের ঋণ: মোট ঋণ / পরিশোধিত কিস্তি / বাকি, ঋণ প্রদানের তালিকা, আর (এডমিনের জন্য) নতুন ঋণ দেওয়া
export default function MemberLoans({ memberId, isAdmin, onChanged }) {
  const [loans, setLoans] = useState([]);
  const EMPTY = { total_loan: 0, paid_kisti: 0, due: 0, daily_kisti: 0, overdue_days: 0 };
  const [summary, setSummary] = useState(EMPTY);
  const [loading, setLoading] = useState(true);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [repayAmount, setRepayAmount] = useState('');
  const [repayTouched, setRepayTouched] = useState(false);
  const [months, setMonths] = useState('');
  const [givenAt, setGivenAt] = useState(today());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchLoans = async () => {
    try {
      const res = await api.get(`/members/${memberId}/loans`);
      setLoans(res.data.loans || []);
      setSummary(res.data.summary || EMPTY);
    } catch (err) {
      console.error('Failed to fetch loans:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchLoans();
  }, [memberId]);

  const openForm = () => {
    setAmount('');
    setRepayAmount('');
    setRepayTouched(false);
    setMonths('');
    setGivenAt(today());
    setNote('');
    setError('');
    setIsFormOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!(Number(amount) > 0)) {
      setError('ঋণের পরিমাণ 0-এর বেশি দিন');
      return;
    }
    if (Number(repayAmount) < Number(amount)) {
      setError('পরিশোধের পরিমাণ ঋণের পরিমাণের চেয়ে কম হতে পারে না');
      return;
    }
    if (!months) {
      setError('ঋণের মেয়াদ বাছাই করুন');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/members/${memberId}/loans`, {
        amount,
        repay_amount: repayAmount,
        duration_months: months,
        given_at: givenAt,
        note,
      });
      setIsFormOpen(false);
      await fetchLoans();
      onChanged?.();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'ঋণ সংরক্ষণ করতে সমস্যা হয়েছে');
    } finally {
      setSaving(false);
    }
  };

  const hasActiveLoan = summary.due > 0;
  // সর্বশেষ (চলতি) ঋণের সারিতেই মেয়াদ পার হওয়ার হিসাব দেখানো হয়
  const currentLoanId = loans[0]?.id;
  const previewKisti = months && Number(repayAmount) > 0
    ? Math.ceil(Number(repayAmount) / (Number(months) * DAYS_PER_MONTH))
    : 0;
  const extra = Math.max(Number(repayAmount) - Number(amount), 0);

  const handleDelete = async (loan) => {
    if (!window.confirm(`${formatDate(loan.given_at)} তারিখের ${formatCurrency(loan.amount)} ঋণের রেকর্ডটি মুছে ফেলবেন?`)) return;
    try {
      await api.delete(`/members/${memberId}/loans/${loan.id}`);
      await fetchLoans();
      onChanged?.();
    } catch (err) {
      alert(err.response?.data?.error?.message || 'ঋণের রেকর্ড মুছতে সমস্যা হয়েছে');
    }
  };

  return (
    <div className="bg-white border border-line rounded-card p-6 no-print space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-line gap-3">
        <div className="flex items-center gap-2.5">
          <HandCoins className="w-5 h-5 text-forest" />
          <h2 className="font-serif-bn font-bold text-lg text-ink">ঋণ</h2>
        </div>
        {isAdmin && (
          <div className="flex flex-col items-start sm:items-end gap-1">
            <button
              type="button"
              onClick={openForm}
              disabled={loading || hasActiveLoan}
              title={hasActiveLoan ? 'আগের ঋণ পরিশোধ না হওয়া পর্যন্ত নতুন ঋণ দেওয়া যাবে না' : undefined}
              className="h-btn px-4 bg-forest text-white rounded-btn text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ঋণ দিন</span>
            </button>
            {hasActiveLoan && (
              <span className="text-[11px] text-ink-muted">আগের ঋণ পরিশোধ হলে নতুন ঋণ দেওয়া যাবে</span>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 bg-paper/60 border border-line rounded-card">
          <div className="text-xs font-semibold text-ink-muted">মোট পরিশোধযোগ্য</div>
          <div className="text-xl font-bold font-mono-num text-ink mt-1">{formatCurrency(summary.total_loan)}</div>
        </div>
        <div className="p-4 bg-paper/60 border border-line rounded-card">
          <div className="text-xs font-semibold text-ink-muted">পরিশোধিত কিস্তি</div>
          <div className="text-xl font-bold font-mono-num text-forest mt-1">{formatCurrency(summary.paid_kisti)}</div>
        </div>
        <div className="p-4 bg-paper/60 border border-line rounded-card">
          <div className="text-xs font-semibold text-ink-muted">বাকি ঋণ</div>
          <div className="text-xl font-bold font-mono-num text-brick mt-1">{formatCurrency(summary.due)}</div>
        </div>
        <div className="p-4 bg-paper/60 border border-line rounded-card">
          <div className="text-xs font-semibold text-ink-muted">দৈনিক কিস্তি</div>
          <div className="text-xl font-bold font-mono-num text-ink mt-1">{formatCurrency(summary.daily_kisti)}</div>
        </div>
      </div>

      <div className="overflow-x-auto border border-line rounded-lg">
        <table className="w-full text-sm">
          <thead className="bg-paper text-xs text-ink-light">
            <tr>
              <th className="text-left font-semibold px-4 py-2.5">তারিখ</th>
              <th className="text-right font-semibold px-4 py-2.5">ঋণ</th>
              <th className="text-right font-semibold px-4 py-2.5">পরিশোধযোগ্য</th>
              <th className="text-left font-semibold px-4 py-2.5">মেয়াদ</th>
              <th className="text-right font-semibold px-4 py-2.5">দৈনিক কিস্তি</th>
              <th className="text-left font-semibold px-4 py-2.5">মন্তব্য</th>
              <th className="text-left font-semibold px-4 py-2.5">যিনি দিয়েছেন</th>
              {isAdmin && <th className="px-4 py-2.5" />}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={isAdmin ? 8 : 7} className="px-4 py-6 text-center text-ink-muted text-xs">
                  <RefreshCw className="w-4 h-4 animate-spin inline mr-1.5" /> লোড হচ্ছে...
                </td>
              </tr>
            ) : loans.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 8 : 7} className="px-4 py-6 text-center text-ink-muted text-xs">
                  এই সদস্যকে এখনো কোনো ঋণ দেওয়া হয়নি।
                </td>
              </tr>
            ) : (
              loans.map((l) => (
                <tr
                  key={l.id}
                  className={`border-t border-line ${
                    l.id === currentLoanId && summary.overdue_days > 0 ? 'bg-brick/5' : ''
                  }`}
                >
                  <td className="px-4 py-2.5 text-ink">{formatDate(l.given_at)}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num text-ink">{formatCurrency(l.amount)}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-ink">{formatCurrency(l.repay_amount)}</td>
                  <td className="px-4 py-2.5 text-ink-light whitespace-nowrap">
                    {l.duration_months ? (
                      <>
                        {bnMonths(l.duration_months)}
                        {l.due_date && <span className="block text-[11px] text-ink-muted">শেষ: {formatDate(l.due_date)}</span>}
                        {l.id === currentLoanId && summary.overdue_days > 0 && (
                          <span className="inline-block mt-1 text-[11px] px-1.5 py-0.5 rounded bg-brick text-white font-semibold">
                            {toBanglaDigits(summary.overdue_days)} দিন পার হয়েছে
                          </span>
                        )}
                      </>
                    ) : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-num text-ink">
                    {l.daily_kisti > 0 ? formatCurrency(l.daily_kisti) : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-ink-light">{l.note || '—'}</td>
                  <td className="px-4 py-2.5 text-ink-light">{l.created_by_name || '—'}</td>
                  {isAdmin && (
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(l)}
                        title="ভুল এন্ট্রি মুছুন"
                        className="p-1.5 rounded-btn text-ink-muted hover:text-brick hover:bg-paper"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white rounded-card w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif-bn font-bold text-lg text-ink">ঋণ দিন</h3>
              <button type="button" onClick={() => setIsFormOpen(false)} className="p-1 text-ink-muted hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-card bg-brick/10 text-brick text-xs">{error}</div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink-light mb-1">
                ঋণের পরিমাণ <span className="text-brick">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted">৳</span>
                <input
                  type="number"
                  min="1"
                  step="any"
                  required
                  autoFocus
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (!repayTouched) setRepayAmount(e.target.value);
                  }}
                  className="w-full h-input pl-8 pr-3 bg-paper border border-line rounded-input text-sm font-mono-num font-semibold text-ink focus:outline-none focus:border-forest"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-light mb-1">
                  পরিশোধের পরিমাণ <span className="text-brick">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted">৳</span>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    value={repayAmount}
                    onChange={(e) => {
                      setRepayAmount(e.target.value);
                      setRepayTouched(true);
                    }}
                    className="w-full h-input pl-8 pr-3 bg-paper border border-line rounded-input text-sm font-mono-num font-semibold text-ink focus:outline-none focus:border-forest"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-light mb-1">
                  ঋণের মেয়াদ <span className="text-brick">*</span>
                </label>
                <select
                  required
                  value={months}
                  onChange={(e) => setMonths(e.target.value)}
                  className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
                >
                  <option value="">বাছাই করুন</option>
                  {DURATIONS.map((m) => (
                    <option key={m} value={m}>{bnMonths(m)}</option>
                  ))}
                </select>
              </div>
            </div>

            {previewKisti > 0 && (
              <div className="p-3 rounded-card bg-mint/50 border border-forest/20 text-xs text-ink-light space-y-0.5">
                <div>
                  দৈনিক কিস্তি: <b className="text-forest font-mono-num">{formatCurrency(previewKisti)}</b>{' '}
                  ({bnMonths(months)} × {toBanglaDigits(DAYS_PER_MONTH)} দিন = {toBanglaDigits(Number(months) * DAYS_PER_MONTH)} কিস্তি)
                </div>
                {extra > 0 && (
                  <div>অতিরিক্ত (সার্ভিস চার্জ/মুনাফা): <b className="font-mono-num">{formatCurrency(extra)}</b></div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink-light mb-1">
                ঋণের তারিখ <span className="text-brick">*</span>
              </label>
              <input
                type="date"
                required
                value={givenAt}
                onChange={(e) => setGivenAt(e.target.value)}
                className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm font-mono-num text-ink focus:outline-none focus:border-forest"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-light mb-1">মন্তব্য</label>
              <select
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
              >
                <option value="">বাছাই করুন</option>
                {NOTE_OPTIONS.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>

            <p className="text-[11px] text-ink-muted">
              পরিশোধের পরিমাণ সদস্যের মোট ঋণে যোগ হবে, আর দৈনিক কিস্তিটা কালেকশন শিটে নির্ধারিত কিস্তি হিসেবে দেখাবে।
            </p>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="h-btn px-4 border border-line text-ink rounded-btn text-xs"
              >
                বাতিল
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-btn px-4 bg-forest text-white rounded-btn text-xs font-medium disabled:opacity-60"
              >
                {saving ? 'সংরক্ষণ হচ্ছে...' : 'ঋণ দিন'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

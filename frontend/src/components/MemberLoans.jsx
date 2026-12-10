import React, { useEffect, useState } from 'react';
import api from '../api/client';
import { formatCurrency, formatDate } from '../lib/format';
import { HandCoins, Plus, Trash2, X, RefreshCw } from 'lucide-react';

const today = () => new Date().toISOString().split('T')[0];

// সদস্যের ঋণ: মোট ঋণ / পরিশোধিত কিস্তি / বাকি, ঋণ প্রদানের তালিকা, আর (এডমিনের জন্য) নতুন ঋণ দেওয়া
export default function MemberLoans({ memberId, isAdmin, onChanged }) {
  const [loans, setLoans] = useState([]);
  const [summary, setSummary] = useState({ total_loan: 0, paid_kisti: 0, due: 0 });
  const [loading, setLoading] = useState(true);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [givenAt, setGivenAt] = useState(today());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchLoans = async () => {
    try {
      const res = await api.get(`/members/${memberId}/loans`);
      setLoans(res.data.loans || []);
      setSummary(res.data.summary || { total_loan: 0, paid_kisti: 0, due: 0 });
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
    setGivenAt(today());
    setNote('');
    setError('');
    setIsFormOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!(Number(amount) > 0)) {
      setError('ঋণের পরিমাণ ০-এর বেশি দিন');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/members/${memberId}/loans`, { amount, given_at: givenAt, note });
      setIsFormOpen(false);
      await fetchLoans();
      onChanged?.();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'ঋণ সংরক্ষণ করতে সমস্যা হয়েছে');
    } finally {
      setSaving(false);
    }
  };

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
          <button
            type="button"
            onClick={openForm}
            className="h-btn px-4 bg-forest text-white rounded-btn text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ঋণ দিন</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 bg-paper/60 border border-line rounded-card">
          <div className="text-xs font-semibold text-ink-muted">মোট ঋণ</div>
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
      </div>

      <div className="overflow-x-auto border border-line rounded-lg">
        <table className="w-full text-sm">
          <thead className="bg-paper text-xs text-ink-light">
            <tr>
              <th className="text-left font-semibold px-4 py-2.5">তারিখ</th>
              <th className="text-right font-semibold px-4 py-2.5">পরিমাণ</th>
              <th className="text-left font-semibold px-4 py-2.5">মন্তব্য</th>
              <th className="text-left font-semibold px-4 py-2.5">যিনি দিয়েছেন</th>
              {isAdmin && <th className="px-4 py-2.5" />}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={isAdmin ? 5 : 4} className="px-4 py-6 text-center text-ink-muted text-xs">
                  <RefreshCw className="w-4 h-4 animate-spin inline mr-1.5" /> লোড হচ্ছে...
                </td>
              </tr>
            ) : loans.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 5 : 4} className="px-4 py-6 text-center text-ink-muted text-xs">
                  এই সদস্যকে এখনো কোনো ঋণ দেওয়া হয়নি।
                </td>
              </tr>
            ) : (
              loans.map((l) => (
                <tr key={l.id} className="border-t border-line">
                  <td className="px-4 py-2.5 text-ink">{formatDate(l.given_at)}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-ink">{formatCurrency(l.amount)}</td>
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
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full h-input pl-8 pr-3 bg-paper border border-line rounded-input text-sm font-mono-num font-semibold text-ink focus:outline-none focus:border-forest"
                />
              </div>
            </div>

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
              <input
                type="text"
                maxLength={255}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="যেমন: ব্যবসার জন্য"
                className="w-full h-input px-3 bg-paper border border-line rounded-input text-sm text-ink focus:outline-none focus:border-forest"
              />
            </div>

            <p className="text-[11px] text-ink-muted">
              এই টাকা সদস্যের মোট ঋণে যোগ হবে। কিস্তি আগের মতো দৈনিক কালেকশনে নেওয়া হবে।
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

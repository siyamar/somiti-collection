import React, { useState, useEffect } from 'react';
import api from '../api/client';
import { formatCurrency, formatTime, formatDate } from '../lib/format';
import { X, History, User, Clock, CheckCircle2, AlertCircle } from 'lucide-react';

export default function CollectionHistoryModal({ isOpen, onClose, dayId, member }) {
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen && dayId && member?.member_id) {
      fetchHistory();
    }
  }, [isOpen, dayId, member]);

  const fetchHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get(`/days/${dayId}/members/${member.member_id}/history`);
      setHistory(res.data.history || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'ইতিহাস লোড করতে ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !member) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-sheet-line max-w-lg w-full overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-sheet-line flex items-center justify-between bg-sheet-header">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-forest/10 flex items-center justify-center text-forest">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif-bn font-bold text-lg text-ink">
                কালেকশন অডিট ও হিস্ট্রি
              </h3>
              <p className="text-xs text-ink-muted">
                {member.member_name} ({member.member_code})
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-sheet-light transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {loading ? (
            <div className="py-12 text-center text-ink-muted text-sm flex flex-col items-center gap-2">
              <div className="w-6 h-6 border-2 border-forest border-t-transparent rounded-full animate-spin"></div>
              <span>ইতিহাস লোড হচ্ছে...</span>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-danger-light text-danger text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : history.length === 0 ? (
            <div className="py-12 text-center text-ink-muted text-sm">
              এই সদস্যের আজকের কোনো কালেকশন হিস্ট্রি রেকর্ড পাওয়া যায়নি।
            </div>
          ) : (
            <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-sheet-line">
              {history.map((item, index) => {
                const isLatest = item.is_latest === 1;
                const isSubmitted = item.status === 'submitted';
                const isEdited = item.status === 'edited';
                // ref_id দিয়ে আগের ভার্সন খোঁজা — "আগে কত ছিল → এখন কত"
                const prev = item.ref_id ? history.find((h) => h.id === item.ref_id) : null;
                const changedByOther = item.updated_by_id && item.updated_by_id !== item.collector_id;

                return (
                  <div key={item.id} className="relative">
                    {/* Timeline bullet */}
                    <div
                      className={`absolute -left-6 top-1.5 w-5 h-5 rounded-full border-2 bg-white flex items-center justify-center ${
                        isLatest
                          ? isSubmitted
                            ? 'border-forest text-forest'
                            : 'border-blue-500 text-blue-500'
                          : isEdited
                          ? 'border-amber-500 text-amber-500'
                          : 'border-sheet-line text-ink-muted'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isLatest
                            ? isSubmitted
                              ? 'bg-forest'
                              : 'bg-blue-500'
                            : isEdited
                            ? 'bg-amber-500'
                            : 'bg-sheet-line'
                        }`}
                      ></span>
                    </div>

                    {/* Card */}
                    <div
                      className={`p-3.5 rounded-xl border transition ${
                        isLatest
                          ? 'border-forest/30 bg-mint/30 shadow-sm'
                          : isEdited
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-sheet-line bg-sheet-light/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-base font-bold text-ink">
                            {formatCurrency(item.amount)}
                          </span>

                          {isLatest && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-forest text-white uppercase tracking-wider">
                              সর্বশেষ
                            </span>
                          )}

                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${
                              isSubmitted
                                ? 'bg-mint text-ok'
                                : isEdited
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}
                          >
                            {isSubmitted ? 'জমা নিশ্চিত' : isEdited ? 'সংশোধিত (পূর্বের)' : 'খসড়া'}
                          </span>
                        </div>

                        <span className="text-[11px] text-ink-muted flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3" />
                          {formatTime(item.created_at)}
                        </span>
                      </div>

                      {/* Kisti & Savings Breakdown */}
                      <div className="flex items-center gap-2 mt-1.5 text-xs font-mono text-ink-muted">
                        <span>কিস্তি: <strong className="text-ink">{formatCurrency(item.kisti_amount ?? 0)}</strong></span>
                        <span>·</span>
                        <span>সঞ্চয়: <strong className="text-ink">{formatCurrency(item.savings_amount ?? 0)}</strong></span>
                      </div>

                      {prev && (
                        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-2 text-xs text-ink-muted space-y-0.5">
                          <div>
                            কিস্তি: {formatCurrency(prev.kisti_amount ?? 0)} →{' '}
                            <strong className="text-ink">{formatCurrency(item.kisti_amount ?? 0)}</strong>
                            {' · '}সঞ্চয়: {formatCurrency(prev.savings_amount ?? 0)} →{' '}
                            <strong className="text-ink">{formatCurrency(item.savings_amount ?? 0)}</strong>
                          </div>
                          {item.reason && (
                            <div>
                              কারণ: <strong className="text-ink">{item.reason}</strong>
                            </div>
                          )}
                          <div className="font-mono text-[11px]">
                            #{item.id} ← আগের রেকর্ড #{item.ref_id}
                          </div>
                        </div>
                      )}

                      <div className="mt-2 pt-2 border-t border-sheet-line/60 flex items-center justify-between text-xs text-ink-muted">
                        <div className="flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-forest" />
                          <span>
                            সংগ্রাহক:{' '}
                            <strong className="text-ink">
                              {item.collector_name || 'মাঠকর্মী'}
                            </strong>{' '}
                            {item.collector_id && (
                              <span className="font-mono text-[11px]">
                                (ID: #{item.collector_id})
                              </span>
                            )}
                          </span>
                        </div>

                        {item.note && (
                          <span className="text-ink-light italic truncate max-w-[140px]">
                            "{item.note}"
                          </span>
                        )}
                      </div>

                      {item.ref_id && changedByOther && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-muted">
                          <User className="w-3.5 h-3.5 text-amber-600" />
                          <span>
                            পরিবর্তন করেছেন: <strong className="text-ink">{item.updated_by_name || 'অ্যাডমিন'}</strong>
                            {' · '}
                            <span className="font-mono">{formatTime(item.updated_at)}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-sheet-line bg-sheet-light flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-white border border-sheet-line text-ink hover:bg-sheet-header transition"
          >
            বন্ধ করুন
          </button>
        </div>
      </div>
    </div>
  );
}

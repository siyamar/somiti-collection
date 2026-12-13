import React, { useState, useEffect, useCallback } from 'react';
import api from '../api/client';
import { toBanglaDigits } from '../lib/format';
import {
  Send,
  RotateCw,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

const BATCH_SIZES = [10, 20, 50];
const PAGE_SIZE = 20;

/**
 * mode = 'pending' → দিনের হিসাব জমা দেওয়ার পর কিউতে থাকা SMS, বাটন চেপে পাঠাতে হয়
 * mode = 'failed'  → যেগুলো যায়নি, এখান থেকে আবার পাঠানো যায়
 */
export default function SmsPage({ mode = 'pending' }) {
  const isFailed = mode === 'failed';

  const [summary, setSummary] = useState({ pending: 0, failed: 0, sent: 0, sending: 0 });
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const [batchSize, setBatchSize] = useState(10);
  const [sending, setSending] = useState(false);
  const [retryingId, setRetryingId] = useState(null);
  const [notice, setNotice] = useState(null); // { type: 'success' | 'error', text }

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [sumRes, listRes] = await Promise.all([
        api.get('/sms/summary'),
        api.get('/sms', { params: { status: mode, page, limit: PAGE_SIZE } }),
      ]);
      setSummary(sumRes.data);
      setItems(listRes.data.items || []);
      setTotalPages(listRes.data.pagination?.totalPages || 1);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.response?.data?.error?.message || 'SMS তালিকা লোড করা যায়নি।',
      });
    } finally {
      setLoading(false);
    }
  }, [mode, page]);

  useEffect(() => {
    load();
  }, [load]);

  // অন্য মেনুতে গেলে পুরোনো বার্তা আর পাতা মুছে দেই
  useEffect(() => {
    setNotice(null);
    setPage(1);
  }, [mode]);

  const handleSendBatch = async () => {
    try {
      setSending(true);
      setNotice(null);
      const res = await api.post('/sms/send', { status: mode, limit: batchSize });
      setNotice({
        type: res.data.failed > 0 ? 'error' : 'success',
        text: res.data.message,
      });
      setPage(1);
      await load();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.response?.data?.error?.message || 'SMS পাঠাতে সমস্যা হয়েছে।',
      });
    } finally {
      setSending(false);
    }
  };

  const handleRetryOne = async (id) => {
    try {
      setRetryingId(id);
      setNotice(null);
      const res = await api.post(`/sms/${id}/retry`);
      setNotice({ type: res.data.success ? 'success' : 'error', text: res.data.message });
      await load();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.response?.data?.error?.message || 'আবার পাঠাতে সমস্যা হয়েছে।',
      });
    } finally {
      setRetryingId(null);
    }
  };

  const listCount = isFailed ? summary.failed : summary.pending;
  const busy = sending || retryingId !== null;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif-bn text-xl font-bold text-ink">
            {isFailed ? 'ব্যর্থ SMS' : 'SMS পাঠান'}
          </h1>
          <p className="text-xs text-ink-light mt-1">
            {isFailed
              ? 'যে SMS যায়নি সেগুলো এখানে থাকে। কারণ দেখে আবার পাঠান।'
              : 'দিনের হিসাব জমা দিলে SMS এখানে জমা হয়। বাটন চাপলে নির্দিষ্ট সংখ্যক SMS যাবে।'}
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="p-2 bg-white hover:bg-paper border border-line rounded-btn transition-colors"
          title="রিফ্রেশ"
        >
          <RotateCw className={`w-4 h-4 text-forest ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Counts */}
      <div className="grid grid-cols-3 gap-3">
        <CountCard label="অপেক্ষমাণ" value={summary.pending} icon={Clock} tone="text-yellow-700" />
        <CountCard label="ব্যর্থ" value={summary.failed} icon={AlertCircle} tone="text-wine" />
        <CountCard label="পাঠানো" value={summary.sent} icon={CheckCircle2} tone="text-forest" />
      </div>

      {/* Send controls */}
      <div className="bg-white border border-line rounded-card p-4 flex flex-wrap items-center gap-3">
        <span className="text-sm text-ink font-medium">প্রতি ক্লিকে:</span>
        <div className="flex bg-paper border border-line rounded-btn p-0.5">
          {BATCH_SIZES.map((n) => (
            <button
              key={n}
              onClick={() => setBatchSize(n)}
              disabled={busy}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${
                batchSize === n ? 'bg-forest text-white' : 'text-ink-light hover:text-ink'
              }`}
            >
              {toBanglaDigits(n)}টি
            </button>
          ))}
        </div>

        <button
          onClick={handleSendBatch}
          disabled={busy || listCount === 0}
          className="ml-auto inline-flex items-center gap-2 px-4 py-2 bg-forest hover:bg-forest-light disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-btn transition-colors"
        >
          {sending ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : isFailed ? (
            <RotateCw className="w-4 h-4" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          {sending
            ? 'পাঠানো হচ্ছে...'
            : `${toBanglaDigits(Math.min(batchSize, listCount))}টি ${isFailed ? 'আবার পাঠান' : 'SMS পাঠান'}`}
        </button>
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2 px-4 py-3 rounded-card text-sm border ${
            notice.type === 'success'
              ? 'bg-mint/15 text-forest border-mint/30'
              : 'bg-wine/10 text-wine border-wine/30'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* List */}
      <div className="bg-white border border-line rounded-card overflow-hidden">
        {loading && items.length === 0 ? (
          <div className="p-10 text-center text-ink-light text-sm">
            <RefreshCw className="w-6 h-6 animate-spin text-forest mx-auto mb-2" />
            লোড হচ্ছে...
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-ink-light text-sm">
            {isFailed ? 'কোনো ব্যর্থ SMS নেই।' : 'পাঠানোর মতো কোনো SMS নেই।'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-paper border-b border-line text-ink-muted font-medium">
                  <th className="py-2.5 px-4">সদস্য</th>
                  <th className="py-2.5 px-4">মোবাইল</th>
                  <th className="py-2.5 px-4">বার্তা</th>
                  {isFailed && <th className="py-2.5 px-4">কারণ</th>}
                  <th className="py-2.5 px-4">তারিখ</th>
                  {isFailed && <th className="py-2.5 px-4 text-right">অ্যাকশন</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((log) => (
                  <tr key={log.id} className="hover:bg-paper/40 transition-colors">
                    <td className="py-3 px-4">
                      {log.member_name ? (
                        <div>
                          <span className="font-semibold text-ink">{log.member_name}</span>
                          <span className="text-[10px] text-ink-light block font-mono">
                            {log.member_code}
                          </span>
                        </div>
                      ) : (
                        <span className="text-ink-light">টেস্ট প্রাপক</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-ink">{log.phone}</td>
                    <td
                      className="py-3 px-4 max-w-xs truncate text-ink font-serif-bn"
                      title={log.message}
                    >
                      {log.message}
                    </td>
                    {isFailed && (
                      <td
                        className="py-3 px-4 max-w-[14rem] truncate text-wine"
                        title={log.gateway_response || ''}
                      >
                        {log.gateway_response || '—'}
                        {log.attempts > 1 && (
                          <span className="block text-[10px] text-ink-light">
                            {toBanglaDigits(log.attempts)} বার চেষ্টা হয়েছে
                          </span>
                        )}
                      </td>
                    )}
                    <td className="py-3 px-4 text-ink-light whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString('bn-BD-u-nu-latn', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    {isFailed && (
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleRetryOne(log.id)}
                          disabled={busy}
                          className="px-2.5 py-1 bg-paper hover:bg-forest/10 hover:border-forest text-forest border border-line rounded-btn font-medium transition-colors disabled:opacity-50"
                        >
                          {retryingId === log.id ? 'পাঠানো হচ্ছে...' : 'আবার পাঠান'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-2.5 border-t border-line text-xs text-ink-light">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1 || loading}
              className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-paper disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> আগের
            </button>
            <span>
              পাতা {toBanglaDigits(page)} / {toBanglaDigits(totalPages)}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages || loading}
              className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-paper disabled:opacity-40"
            >
              পরের <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CountCard({ label, value, icon: Icon, tone }) {
  return (
    <div className="bg-white border border-line rounded-card p-3.5">
      <div className={`flex items-center gap-1.5 text-xs font-medium ${tone}`}>
        <Icon className="w-3.5 h-3.5" />
        {label}
      </div>
      <div className="font-mono-num text-xl font-bold text-ink mt-1">
        {toBanglaDigits(value || 0)}
      </div>
    </div>
  );
}

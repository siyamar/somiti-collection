// সঞ্চয় হিসাব — সঞ্চয়কারী সদস্যদের তালিকা (শুরুর তারিখ, মোট জমা/উত্তোলন, ব্যালেন্স); সারিতে ক্লিক করলে পাসবই popup
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, Printer, RefreshCw, AlertCircle, PiggyBank, ChevronRight } from 'lucide-react';
import api from '../api/client';
import { formatCurrency, formatDate, formatShortDate, toBanglaDigits } from '../lib/format';
import { DOC_CSS, docHeader, printHtml } from '../lib/printDoc';
import SavingsLedgerModal from '../components/SavingsLedgerModal';

const IDLE_WARN_DAYS = 7;

const SORTS = {
  code: { label: 'সদস্য কোড', fn: (a, b) => String(a.member_code).localeCompare(String(b.member_code), 'en', { numeric: true }) },
  balance: { label: 'ব্যালেন্স (বেশি → কম)', fn: (a, b) => b.balance - a.balance },
  start: { label: 'সঞ্চয় শুরু (পুরোনো → নতুন)', fn: (a, b) => String(a.start_date || '9').localeCompare(String(b.start_date || '9')) },
  idle: { label: 'জমা নেই (বেশি দিন আগে)', fn: (a, b) => (b.idle_days ?? -1) - (a.idle_days ?? -1) },
};

export default function SavingsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [sort, setSort] = useState('code');
  const [openId, setOpenId] = useState(null);
  const sheetRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await api.get('/savings', { params: { status } });
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'তালিকা লোড করা যায়নি');
    }
  }, [status]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const items = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    const list = term
      ? data.items.filter((m) =>
          [m.name, m.member_code, m.phone].some((v) => String(v || '').toLowerCase().includes(term))
        )
      : data.items;
    return [...list].sort(SORTS[sort].fn);
  }, [data, q, sort]);

  const shownBalance = items.reduce((s, m) => s + m.balance, 0);
  const s = data?.summary;

  const handlePrint = () => sheetRef.current && printHtml(sheetRef.current.outerHTML, 'savings-print-root');

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif-bn font-bold text-xl text-ink flex items-center gap-2">
            <PiggyBank className="w-5 h-5 text-forest" /> সঞ্চয় হিসাব
          </h1>
          <p className="text-xs text-ink-light">সারিতে ক্লিক করলে সদস্যের পাসবই (জমা ও উত্তোলনের ইতিহাস) খুলবে</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={load} className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-line bg-white hover:bg-paper text-ink">
            <RefreshCw className="w-4 h-4" /> রিফ্রেশ
          </button>
          <button
            onClick={handlePrint}
            disabled={!data || items.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-forest text-white font-medium hover:opacity-90 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" /> প্রিন্ট
          </button>
        </div>
      </div>

      {/* summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card label="সমিতির মোট সঞ্চয় ব্যালেন্স" value={s ? formatCurrency(s.total_balance) : '…'} accent />
        <Card label="এই মাসে সঞ্চয় জমা" value={s ? formatCurrency(s.month_deposit) : '…'} />
        <Card label="এই মাসে উত্তোলন" value={s ? formatCurrency(s.month_withdrawn) : '…'} />
        <Card label="সঞ্চয়কারী সদস্য" value={s ? `${toBanglaDigits(s.members)} জন` : '…'} />
      </div>

      {error && (
        <div className="p-3 rounded-card text-sm flex items-center gap-2 bg-brick-light text-brick border border-brick/30">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      <div className="bg-white border border-line rounded-card shadow-sm overflow-hidden">
        {/* filters */}
        <div className="px-4 py-3 border-b border-line flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="নাম, কোড বা মোবাইল…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-line focus:border-forest focus:outline-none"
            />
          </div>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-line bg-white">
            <option value="active">সক্রিয় সদস্য</option>
            <option value="inactive">নিষ্ক্রিয় সদস্য</option>
            <option value="all">সব সদস্য</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="px-3 py-2 text-sm rounded-lg border border-line bg-white">
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>সাজান: {v.label}</option>
            ))}
          </select>
          <span className="ml-auto text-xs text-ink-light">
            {toBanglaDigits(items.length)} জন · ব্যালেন্স <b className="text-ink">{formatCurrency(shownBalance)}</b>
          </span>
        </div>

        {!data && !error ? (
          <div className="py-16 flex flex-col items-center text-ink-light text-sm">
            <RefreshCw className="w-6 h-6 animate-spin mb-2 text-forest" /> লোড হচ্ছে...
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-ink-light text-sm">কোনো সঞ্চয়কারী সদস্য পাওয়া যায়নি</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-paper border-b border-line text-ink-muted text-xs font-medium whitespace-nowrap">
                  <th className="py-3 px-4">ক্রম</th>
                  <th className="py-3 px-4">সদস্য</th>
                  <th className="py-3 px-4 text-right">দৈনিক সঞ্চয়</th>
                  <th className="py-3 px-4">সঞ্চয় শুরু</th>
                  <th className="py-3 px-4">শেষ জমা</th>
                  <th className="py-3 px-4 text-right">মোট জমা</th>
                  <th className="py-3 px-4 text-right">মোট উত্তোলন</th>
                  <th className="py-3 px-4 text-right">বর্তমান ব্যালেন্স</th>
                  <th className="py-3 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((m, i) => (
                  <tr key={m.id} onClick={() => setOpenId(m.id)} className="cursor-pointer hover:bg-mint/40 transition-colors">
                    <td className="py-3 px-4 font-mono text-ink-light">{i + 1}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-ink">{m.name}</div>
                      <div className="font-mono text-xs text-ink-muted">
                        {m.member_code}
                        {m.status === 'inactive' && <span className="ml-2 text-brick">নিষ্ক্রিয়</span>}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatCurrency(m.daily_savings)}</td>
                    <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">{m.start_date ? formatShortDate(m.start_date) : '—'}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono text-xs">{m.last_deposit_date ? formatShortDate(m.last_deposit_date) : '—'}</span>
                      {m.idle_days >= IDLE_WARN_DAYS && (
                        <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded-full bg-brick-light text-brick text-[11px] font-semibold">
                          {toBanglaDigits(m.idle_days)} দিন জমা নেই
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums">{formatCurrency(m.total_deposit)}</td>
                    <td className={`py-3 px-4 text-right tabular-nums ${m.total_withdrawn ? 'text-brick' : 'text-ink-muted'}`}>
                      {formatCurrency(m.total_withdrawn)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-bold text-forest">{formatCurrency(m.balance)}</td>
                    <td className="py-3 px-2 text-ink-muted"><ChevronRight className="w-4 h-4" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openId && <SavingsLedgerModal memberId={openId} onClose={() => setOpenId(null)} onChanged={load} />}

      {/* প্রিন্ট শিট — স্ক্রিনে লুকানো */}
      {data && (
        <div style={{ display: 'none' }}>
          <div ref={sheetRef} className="pd">
            <style>{DOC_CSS}</style>
            <div dangerouslySetInnerHTML={{ __html: docHeader({ org: data.org, title: 'সঞ্চয় হিসাব তালিকা', origin: window.location.origin }) }} />
            <div className="pd-meta">
              <span>তারিখ: {formatDate(data.today)}</span>
              <span>মোট: {toBanglaDigits(items.length)} জন · ব্যালেন্স {formatCurrency(shownBalance)}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th className="pd-c">ক্রম</th>
                  <th>সদস্য আইডি</th>
                  <th>সদস্যের নাম</th>
                  <th className="pd-r">দৈনিক</th>
                  <th>সঞ্চয় শুরু</th>
                  <th>শেষ জমা</th>
                  <th className="pd-r">মোট জমা</th>
                  <th className="pd-r">উত্তোলন</th>
                  <th className="pd-r">ব্যালেন্স</th>
                </tr>
              </thead>
              <tbody>
                {items.map((m, i) => (
                  <tr key={m.id}>
                    <td className="pd-c pd-num">{i + 1}</td>
                    <td className="pd-num">{m.member_code}</td>
                    <td className="pd-name">{m.name}</td>
                    <td className="pd-r pd-num">{m.daily_savings}</td>
                    <td className="pd-num">{m.start_date ? formatShortDate(m.start_date) : ''}</td>
                    <td className="pd-num">{m.last_deposit_date ? formatShortDate(m.last_deposit_date) : ''}</td>
                    <td className="pd-r pd-num">{m.total_deposit}</td>
                    <td className="pd-r pd-num">{m.total_withdrawn || ''}</td>
                    <td className="pd-r pd-num pd-b">{m.balance}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={6} className="pd-r">সর্বমোট</td>
                  <td className="pd-r pd-num">{items.reduce((t, m) => t + m.total_deposit, 0)}</td>
                  <td className="pd-r pd-num">{items.reduce((t, m) => t + m.total_withdrawn, 0)}</td>
                  <td className="pd-r pd-num">{shownBalance}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ label, value, accent }) {
  return (
    <div className={`rounded-card border p-4 ${accent ? 'border-saffron/40 bg-saffron-light' : 'border-line bg-white'}`}>
      <div className="text-xs text-ink-light">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums text-ink">{value}</div>
    </div>
  );
}

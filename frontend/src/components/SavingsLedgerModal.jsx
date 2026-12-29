// SavingsLedgerModal.jsx — সদস্যের সঞ্চয় পাসবই: জমা/উত্তোলনের ইতিহাস (মাস ধরে), উত্তোলন ও বাতিল (admin)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, Loader2, ExternalLink, Printer, ArrowDownCircle, Ban, AlertCircle } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatShortDate, toBanglaDigits } from '../lib/format';
import { useBusinessToday } from '../lib/businessDay';
import { DOC_CSS, docHeader, printHtml } from '../lib/printDoc';

const MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const monthLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

export const WITHDRAW_TYPES = {
  partial: { label: 'আংশিক উত্তোলন', short: 'উত্তোলন' },
  full: { label: 'সম্পূর্ণ উত্তোলন (সদস্যপদ বন্ধ)', short: 'সম্পূর্ণ উত্তোলন' },
  loan_adjust: { label: 'ঋণে সমন্বয়', short: 'ঋণে সমন্বয়' },
};

const errMsg = (err, fallback) => err.response?.data?.error?.message || err.response?.data?.message || fallback;

export default function SavingsLedgerModal({ memberId, onClose, onChanged }) {
  const { isAdmin } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [cancelId, setCancelId] = useState(null);
  const [notice, setNotice] = useState('');
  const sheetRef = useRef(null);

  const load = useCallback(() => {
    setError('');
    return api
      .get(`/savings/${memberId}/ledger`)
      .then((res) => setData(res.data))
      .catch((err) => setError(errMsg(err, 'পাসবই আনা যায়নি')));
  }, [memberId]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // নতুন থেকে পুরোনো, মাস ধরে গ্রুপ
  const months = useMemo(() => {
    if (!data) return [];
    const groups = new Map();
    for (const e of [...data.entries].reverse()) {
      const ym = e.date.slice(0, 7);
      if (!groups.has(ym)) groups.set(ym, { ym, entries: [], deposit: 0, withdrawn: 0 });
      const g = groups.get(ym);
      g.entries.push(e);
      if (e.kind === 'deposit') g.deposit += e.amount;
      else if (e.status === 'active') g.withdrawn += e.amount;
    }
    return [...groups.values()];
  }, [data]);

  const afterChange = async (message) => {
    setShowForm(false);
    setCancelId(null);
    setNotice(message);
    await load();
    onChanged?.();
  };

  const handlePrint = () => sheetRef.current && printHtml(sheetRef.current.outerHTML, 'savings-passbook-root');

  const m = data?.member;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center md:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label="সঞ্চয় পাসবই"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white text-ink shadow-2xl md:max-w-3xl md:rounded-2xl"
      >
        {/* header */}
        <div className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <div className="font-serif-bn text-lg font-bold">{m?.name || 'সঞ্চয় পাসবই'}</div>
            <div className="font-mono text-xs text-ink-light">
              {m?.member_code} · সঞ্চয় পাসবই
              {m?.status === 'inactive' && <span className="ml-2 rounded-full bg-brick-light px-2 py-0.5 text-brick">নিষ্ক্রিয়</span>}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrint}
              disabled={!data}
              className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:bg-paper disabled:opacity-50"
            >
              <Printer className="h-4 w-4" /> পাসবই প্রিন্ট
            </button>
            <button type="button" onClick={onClose} aria-label="বন্ধ করুন" className="rounded-lg p-1.5 text-ink-light hover:bg-paper hover:text-ink">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {!data && !error && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-light">
            <Loader2 className="h-4 w-4 animate-spin" /> লোড হচ্ছে…
          </div>
        )}
        {error && <div className="py-12 text-center text-sm text-brick">{error}</div>}

        {data && (
          <>
            {/* summary */}
            <div className="grid grid-cols-2 gap-2.5 border-b border-line bg-paper/60 px-5 py-3.5 sm:grid-cols-4">
              <Stat label="সঞ্চয় শুরু" value={m.start_date ? formatShortDate(m.start_date) : '—'} />
              <Stat label="মোট জমা" value={formatCurrency(m.total_deposit)} />
              <Stat label="মোট উত্তোলন" value={formatCurrency(m.total_withdrawn)} />
              <Stat label="বর্তমান ব্যালেন্স" value={formatCurrency(m.balance)} accent />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-5 py-2.5 text-[13px] text-ink-muted">
              <span>দৈনিক সঞ্চয় <b className="text-ink">{formatCurrency(m.daily_savings)}</b></span>
              {m.loan_due > 0 && (
                <span>বাকি ঋণ <b className="text-brick">{formatCurrency(m.loan_due)}</b></span>
              )}
              {isAdmin && m.balance > 0 && !showForm && (
                <button
                  type="button"
                  onClick={() => { setShowForm(true); setNotice(''); }}
                  className="ml-auto flex items-center gap-1.5 rounded-btn bg-forest px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
                >
                  <ArrowDownCircle className="h-4 w-4" /> টাকা উত্তোলন
                </button>
              )}
            </div>

            {notice && (
              <div className="mx-5 mt-3 rounded-lg border border-forest/30 bg-mint px-3 py-2 text-sm text-forest">{notice}</div>
            )}

            {showForm && (
              <WithdrawForm member={m} onCancel={() => setShowForm(false)} onDone={afterChange} />
            )}

            {/* body */}
            <div className="flex-1 overflow-y-auto">
              {months.length === 0 ? (
                <div className="py-12 text-center text-sm text-ink-light">এখনো কোনো নিশ্চিত সঞ্চয় জমা নেই।</div>
              ) : (
                <table className="w-full border-collapse text-[13px]">
                  <thead className="sticky top-0 z-10 bg-white">
                    <tr className="text-xs font-semibold text-ink-muted">
                      <th className="border-b border-line px-4 py-2.5 text-left">তারিখ</th>
                      <th className="border-b border-line px-3 py-2.5 text-left">বিবরণ</th>
                      <th className="border-b border-line px-3 py-2.5 text-right">জমা</th>
                      <th className="border-b border-line px-3 py-2.5 text-right">উত্তোলন</th>
                      <th className="border-b border-line px-4 py-2.5 text-right">ব্যালেন্স</th>
                    </tr>
                  </thead>
                  {months.map((g) => (
                    <tbody key={g.ym}>
                      <tr className="bg-paper text-xs">
                        <td colSpan={2} className="px-4 py-1.5 font-semibold text-ink">{monthLabel(g.ym)}</td>
                        <td className="px-3 py-1.5 text-right font-semibold text-forest tabular-nums">{formatCurrency(g.deposit)}</td>
                        <td className="px-3 py-1.5 text-right font-semibold text-brick tabular-nums">{g.withdrawn ? formatCurrency(g.withdrawn) : ''}</td>
                        <td className="px-4 py-1.5 text-right text-ink-light">{toBanglaDigits(g.entries.length)} টি</td>
                      </tr>
                      {g.entries.map((e) => (
                        <EntryRow
                          key={`${e.kind}-${e.id}`}
                          e={e}
                          canCancel={isAdmin && e.kind === 'withdrawal' && e.status === 'active'}
                          cancelling={cancelId === e.id}
                          onCancelClick={() => { setCancelId(e.id); setNotice(''); }}
                          onCancelAbort={() => setCancelId(null)}
                          onCancelled={afterChange}
                        />
                      ))}
                    </tbody>
                  ))}
                </table>
              )}
            </div>

            <div className="flex items-center border-t border-line px-5 py-3 text-xs text-ink-light">
              শুধু ফাইনাল সাবমিট হওয়া দিনের সঞ্চয় জমা দেখানো হয়
              <Link to={`/members/${m.id}`} className="ml-auto inline-flex items-center gap-1 font-semibold text-forest">
                পূর্ণ প্রোফাইল <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>

            {/* প্রিন্ট পাসবই — স্ক্রিনে লুকানো */}
            <div style={{ display: 'none' }}>
              <div ref={sheetRef} className="pd">
                <style>{DOC_CSS}</style>
                <div dangerouslySetInnerHTML={{ __html: docHeader({ org: data.org, title: 'সঞ্চয় পাসবই', origin: window.location.origin }) }} />
                <div className="pd-meta">
                  <span>{m.name} ({m.member_code})</span>
                  <span>সঞ্চয় শুরু: {m.start_date ? formatShortDate(m.start_date) : '—'}</span>
                </div>
                <div className="pd-meta">
                  <span>মোট জমা: {formatCurrency(m.total_deposit)} · মোট উত্তোলন: {formatCurrency(m.total_withdrawn)}</span>
                  <span>বর্তমান ব্যালেন্স: {formatCurrency(m.balance)}</span>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th className="pd-c">ক্রম</th>
                      <th>তারিখ</th>
                      <th>বিবরণ</th>
                      <th className="pd-r">জমা</th>
                      <th className="pd-r">উত্তোলন</th>
                      <th className="pd-r">ব্যালেন্স</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.entries.filter((e) => e.kind === 'deposit' || e.status === 'active').map((e, i) => (
                      <tr key={`${e.kind}-${e.id}`}>
                        <td className="pd-c pd-num">{i + 1}</td>
                        <td className="pd-num">{formatShortDate(e.date)}</td>
                        <td>{e.kind === 'deposit' ? 'সঞ্চয় জমা' : WITHDRAW_TYPES[e.type]?.short}</td>
                        <td className="pd-r pd-num">{e.kind === 'deposit' ? formatCurrency(e.amount) : ''}</td>
                        <td className="pd-r pd-num">{e.kind === 'withdrawal' ? formatCurrency(e.amount) : ''}</td>
                        <td className="pd-r pd-num">{formatCurrency(e.balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function EntryRow({ e, canCancel, cancelling, onCancelClick, onCancelAbort, onCancelled }) {
  const cancelled = e.kind === 'withdrawal' && e.status === 'cancelled';
  return (
    <>
      <tr className={`border-b border-line/60 ${cancelled ? 'text-ink-light' : ''}`}>
        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs">{formatShortDate(e.date)}</td>
        <td className="px-3 py-2.5">
          {e.kind === 'deposit' ? (
            <span className="text-ink-muted">সঞ্চয় জমা{e.by_name ? ` · ${e.by_name}` : ''}</span>
          ) : (
            <div>
              <span className={`font-medium ${cancelled ? 'line-through' : 'text-brick'}`}>{WITHDRAW_TYPES[e.type]?.short}</span>
              {e.by_name && <span className="text-ink-light"> · {e.by_name}</span>}
              {e.note && <div className="text-xs text-ink-light">{e.note}</div>}
              {cancelled && (
                <div className="text-xs text-brick">বাতিল: {e.cancel_reason}{e.cancelled_by_name ? ` (${e.cancelled_by_name})` : ''}</div>
              )}
              {canCancel && !cancelling && (
                <button type="button" onClick={onCancelClick} className="mt-0.5 inline-flex items-center gap-1 text-xs text-brick hover:underline">
                  <Ban className="h-3 w-3" /> বাতিল করুন
                </button>
              )}
            </div>
          )}
        </td>
        <td className="px-3 py-2.5 text-right tabular-nums">{e.kind === 'deposit' ? formatCurrency(e.amount) : ''}</td>
        <td className={`px-3 py-2.5 text-right tabular-nums ${cancelled ? 'line-through' : 'text-brick'}`}>
          {e.kind === 'withdrawal' ? formatCurrency(e.amount) : ''}
        </td>
        <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatCurrency(e.balance)}</td>
      </tr>
      {cancelling && <CancelRow id={e.id} onAbort={onCancelAbort} onDone={onCancelled} />}
    </>
  );
}

function CancelRow({ id, onAbort, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (ev) => {
    ev.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.post(`/savings/withdrawals/${id}/cancel`, { reason });
      onDone(res.data.message);
    } catch (err) {
      setError(errMsg(err, 'বাতিল করা যায়নি'));
      setBusy(false);
    }
  };
  return (
    <tr className="bg-brick-light/50">
      <td colSpan={5} className="px-4 py-2.5">
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <input
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="বাতিলের কারণ লিখুন"
            className="min-w-[200px] flex-1 rounded-lg border border-line px-3 py-1.5 text-sm focus:border-brick focus:outline-none"
          />
          <button type="submit" disabled={busy || reason.trim().length < 2} className="rounded-btn bg-brick px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">
            {busy ? 'হচ্ছে…' : 'বাতিল নিশ্চিত করুন'}
          </button>
          <button type="button" onClick={onAbort} className="rounded-btn border border-line px-3 py-1.5 text-xs">ফিরে যান</button>
          {error && <span className="w-full text-xs text-brick">{error}</span>}
        </form>
      </td>
    </tr>
  );
}

function WithdrawForm({ member, onCancel, onDone }) {
  const { date: today } = useBusinessToday();
  const [type, setType] = useState('partial');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (today && !date) setDate(today);
  }, [today, date]);

  const max = type === 'loan_adjust' ? Math.min(member.balance, member.loan_due) : member.balance;
  const fullBlocked = type === 'full' && member.loan_due > 0;
  const amt = type === 'full' ? member.balance : Number(amount) || 0;
  const invalid = fullBlocked || amt <= 0 || amt > max || !date;

  const submit = async (ev) => {
    ev.preventDefault();
    if (invalid) return;
    if (type === 'full' && !window.confirm(`${member.name}-এর পুরো ${formatCurrency(member.balance)} উত্তোলন হবে এবং সদস্যপদ নিষ্ক্রিয় হবে। নিশ্চিত?`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.post(`/savings/${member.id}/withdrawals`, {
        type,
        amount: type === 'full' ? 0 : Number(amount),
        withdraw_date: date,
        note,
      });
      onDone(res.data.message);
    } catch (err) {
      setError(errMsg(err, 'উত্তোলন রেকর্ড করা যায়নি'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-5 mt-3 space-y-3 rounded-xl border border-line bg-paper/50 p-4">
      <div className="text-sm font-semibold">সঞ্চয় উত্তোলন</div>
      <div className="flex flex-wrap gap-2">
        {Object.entries(WITHDRAW_TYPES).map(([key, t]) => {
          const disabled = key === 'loan_adjust' && member.loan_due <= 0;
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => { setType(key); setError(''); }}
              className={`rounded-btn border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                type === key ? 'border-forest bg-forest text-white' : 'border-line bg-white hover:border-forest'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-ink-muted">
          টাকার পরিমাণ
          <input
            type="number"
            min="1"
            max={max}
            value={type === 'full' ? member.balance : amount}
            disabled={type === 'full'}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={`সর্বোচ্চ ${max}`}
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink focus:border-forest focus:outline-none disabled:bg-paper"
          />
        </label>
        <label className="text-xs text-ink-muted">
          তারিখ
          <input
            type="date"
            value={date}
            max={today || undefined}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink focus:border-forest focus:outline-none"
          />
        </label>
        <label className="text-xs text-ink-muted">
          মন্তব্য (ঐচ্ছিক)
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={255}
            placeholder="যেমন: চিকিৎসার জন্য"
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink focus:border-forest focus:outline-none"
          />
        </label>
      </div>

      <div className="text-xs text-ink-muted">
        {type === 'partial' && <>ব্যালেন্স {formatCurrency(member.balance)} — এর বেশি তোলা যাবে না।</>}
        {type === 'loan_adjust' && <>সঞ্চয় থেকে কেটে বাকি ঋণে জমা হবে। সর্বোচ্চ {formatCurrency(max)}।</>}
        {type === 'full' && !fullBlocked && <>পুরো ব্যালেন্স {formatCurrency(member.balance)} উত্তোলন হবে এবং সদস্য নিষ্ক্রিয় হবে।</>}
        {amt > 0 && !fullBlocked && amt <= max && (
          <> উত্তোলনের পর ব্যালেন্স হবে <b className="text-ink">{formatCurrency(member.balance - amt)}</b>।</>
        )}
      </div>
      {type === 'partial' && member.loan_due > 0 && (
        <div className="flex items-start gap-2 rounded-lg bg-saffron-light px-3 py-2 text-xs text-ink">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          সদস্যের {formatCurrency(member.loan_due)} ঋণ বাকি আছে — সঞ্চয় ঋণের জামানত হলে "ঋণে সমন্বয়" বিবেচনা করুন।
        </div>
      )}
      {fullBlocked && (
        <div className="rounded-lg bg-brick-light px-3 py-2 text-xs text-brick">
          {formatCurrency(member.loan_due)} ঋণ বাকি থাকায় সম্পূর্ণ উত্তোলন করা যাবে না। আগে "ঋণে সমন্বয়" করুন।
        </div>
      )}
      {amt > max && type !== 'full' && <div className="text-xs text-brick">সর্বোচ্চ {formatCurrency(max)} দেওয়া যাবে।</div>}
      {error && <div className="text-xs text-brick">{error}</div>}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-btn border border-line bg-white px-4 py-2 text-sm">বাতিল</button>
        <button type="submit" disabled={invalid || busy} className="rounded-btn bg-forest px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
          {busy ? 'রেকর্ড হচ্ছে…' : 'উত্তোলন নিশ্চিত করুন'}
        </button>
      </div>
    </form>
  );
}

function Stat({ label, value, accent }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${accent ? 'border-saffron/40 bg-saffron-light' : 'border-line bg-white'}`}>
      <div className="text-[11.5px] text-ink-muted">{label}</div>
      <div className="text-[15px] font-bold tabular-nums">{value}</div>
    </div>
  );
}

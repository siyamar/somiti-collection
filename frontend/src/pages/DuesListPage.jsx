// বকেয়া সদস্য তালিকা (পরপর ৩+ দিন অনাদায়ী) — জামিনদারের নাম/নম্বর সহ, এক পাতায় অনেক সারি, প্রিন্টযোগ্য
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Printer, RefreshCw, AlertCircle, ChevronRight } from 'lucide-react';
import api from '../api/client';
import { formatDate, toBanglaDigits } from '../lib/format';
import { useBusinessToday } from '../lib/businessDay';
import { DOC_CSS, docHeader, printHtml } from '../lib/printDoc';

const ROOT_ID = 'dues-print-root';

// সদস্য কোড অনুযায়ী সাজানো (A-10010126 < A-10020128 ...)
const byCode = (a, b) =>
  String(a.member_code || '').localeCompare(String(b.member_code || ''), 'en', { numeric: true });

export default function DuesListPage() {
  const { date } = useBusinessToday();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const sheetRef = useRef(null);

  const load = async () => {
    try {
      setError(null);
      setData(null);
      const res = await api.get('/reports/dues', { params: { min_days: 3 } });
      setData({ ...res.data, items: [...res.data.items].sort(byCode) });
    } catch (err) {
      setError(err.response?.data?.message || 'তালিকা লোড করা যায়নি');
    }
  };

  useEffect(() => {
    load();
  }, []);

  // শিটটা body-র সরাসরি নিচে বসিয়ে প্রিন্ট — নকশা ও 0.5 ইঞ্চি মার্জিন lib/printDoc.js থেকে (সব প্রিন্টে একই)
  const handlePrint = () => {
    if (!sheetRef.current) return;
    printHtml(sheetRef.current.outerHTML, ROOT_ID);
  };

  const items = data?.items || [];

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/dashboard"
            className="p-2 rounded-lg border border-line bg-white hover:bg-paper text-ink-muted"
            title="ড্যাশবোর্ডে ফিরুন"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="font-serif-bn font-bold text-xl text-ink">বকেয়া সদস্য তালিকা</h1>
            <p className="text-xs text-ink-light">পরপর ৩ বা তার বেশি দিন যারা টাকা দেননি</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg border border-line bg-white hover:bg-paper text-ink"
          >
            <RefreshCw className="w-4 h-4" />
            রিফ্রেশ
          </button>
          <button
            onClick={handlePrint}
            disabled={!data || items.length === 0}
            className="flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-forest text-white font-medium hover:opacity-90 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            প্রিন্ট করুন
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-card text-sm flex items-center gap-2 bg-wine/10 text-wine border border-wine/30">
          <AlertCircle className="w-4 h-4" />
          {error}
        </div>
      )}

      {!data && !error && (
        <div className="py-16 flex flex-col items-center text-ink-light text-sm">
          <RefreshCw className="w-6 h-6 animate-spin mb-2 text-forest" />
          লোড হচ্ছে...
        </div>
      )}

      {data && (
        <div className="bg-white border border-line rounded-card shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-line flex items-center justify-between text-xs text-ink-light">
            <span>তারিখ: {formatDate(date)}</span>
            <span className="font-medium text-wine">মোট {toBanglaDigits(items.length)} জন</span>
          </div>
          {items.length === 0 ? (
            <div className="p-10 text-center text-ink-light text-sm">🎉 কোনো বকেয়া সদস্য নেই</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="bg-paper border-b border-line text-ink-muted text-xs font-medium whitespace-nowrap">
                    <th className="py-3 px-4">ক্রম</th>
                    <th className="py-3 px-4">সদস্য আইডি</th>
                    <th className="py-3 px-4">সদস্যের নাম</th>
                    <th className="py-3 px-4">মোবাইল</th>
                    <th className="py-3 px-4">জামিনদারের নাম</th>
                    <th className="py-3 px-4">জামিনদারের মোবাইল</th>
                    <th className="py-3 px-4 text-center">বকেয়া দিন</th>
                    <th className="py-3 px-4 text-right">বিস্তারিত</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((m, i) => (
                    <tr key={m.id} className="hover:bg-paper/40 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-ink-light">{i + 1}</td>
                      <td className="py-3.5 px-4 font-mono text-ink-light">{m.member_code}</td>
                      <td className="py-3.5 px-4 font-semibold text-ink">{m.name}</td>
                      <td className="py-3.5 px-4 font-mono text-ink">{m.phone || '—'}</td>
                      <td className="py-3.5 px-4 text-ink">{m.guarantor_name || '—'}</td>
                      <td className="py-3.5 px-4 font-mono text-ink">{m.guarantor_phone || '—'}</td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-brick-light text-brick font-mono text-xs font-semibold">
                          {m.missed_days}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Link
                          to={`/members/${m.id}`}
                          className="px-3 py-1.5 bg-paper hover:bg-forest/10 hover:border-forest text-forest border border-line rounded-btn text-xs font-medium transition-colors inline-flex items-center gap-1"
                        >
                          বিস্তারিত <ChevronRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* প্রিন্ট শিট — স্ক্রিনে লুকানো; প্রিন্ট বাটনে এটাই প্রিন্ট হয় (স্টাইল inline <style>-এ) */}
      {data && (
        <div style={{ display: 'none' }}>
          <div ref={sheetRef} className="pd">
            <style>{DOC_CSS}</style>

            <div
              dangerouslySetInnerHTML={{
                __html: docHeader({
                  org: data.org,
                  title: 'বকেয়া সদস্য তালিকা (পরপর ৩+ দিন অনাদায়ী)',
                  origin: window.location.origin,
                }),
              }}
            />
            <div className="pd-meta">
              <span>তারিখ: {formatDate(date)}</span>
              <span>মোট: {toBanglaDigits(items.length)} জন</span>
            </div>

            <table>
              <thead>
                <tr>
                  <th className="pd-c">ক্রম</th>
                  <th>সদস্য আইডি</th>
                  <th>সদস্যের নাম</th>
                  <th>মোবাইল নং</th>
                  <th>জামিনদারের নাম</th>
                  <th>জামিনদারের মোবাইল</th>
                  <th className="pd-c">বকেয়া দিন</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="pd-empty">কোনো বকেয়া সদস্য নেই</td>
                  </tr>
                ) : (
                  items.map((m, i) => (
                    <tr key={m.id}>
                      <td className="pd-c pd-num">{i + 1}</td>
                      <td className="pd-num">{m.member_code}</td>
                      <td className="pd-name">{m.name}</td>
                      <td className="pd-num">{m.phone || ''}</td>
                      <td className="pd-name">{m.guarantor_name || ''}</td>
                      <td className="pd-num">{m.guarantor_phone || ''}</td>
                      <td className="pd-c pd-num">{m.missed_days}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

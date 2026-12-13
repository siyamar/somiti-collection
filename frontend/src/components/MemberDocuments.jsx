import React, { useCallback, useEffect, useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  FilePlus2, FileText, Download, Trash2, X, ChevronLeft, ChevronRight, AlertCircle, Loader2,
} from 'lucide-react';

const MAX_FILES = 10;
const MAX_BYTES = 8 * 1024 * 1024;
const ACCEPT = 'image/png, image/jpeg, image/jpg, image/webp, application/pdf';

const isPdf = (doc) => doc.mime_type === 'application/pdf';

/**
 * সদস্যের কাগজপত্র (NID, দলিল ইত্যাদির স্ক্যান)।
 * - memberId থাকলে (সম্পাদনা): ফাইল বাছাই করলেই সার্ভারে আপলোড হয়।
 * - memberId না থাকলে (নতুন সদস্য): ফাইলগুলো pendingFiles-এ জমা থাকে, সদস্য সেভ হওয়ার পর আপলোড হয়।
 * নাম: <সদস্য কোড>-<নম্বর>, যেমন A10001-1
 */
export default function MemberDocuments({ memberId, memberCode, pendingFiles = [], onPendingChange }) {
  const { isAdmin } = useAuth();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [viewerIndex, setViewerIndex] = useState(null);

  const load = useCallback(async () => {
    if (!memberId) {
      setDocuments([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get(`/members/${memberId}/documents`);
      setDocuments(res.data.documents || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'কাগজপত্র লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  useEffect(() => {
    load();
  }, [load]);

  // নতুন সদস্যের জন্য বাছাই করা ফাইলের প্রিভিউ লিংক
  const [pendingUrls, setPendingUrls] = useState([]);
  useEffect(() => {
    const urls = pendingFiles.map((f) => URL.createObjectURL(f));
    setPendingUrls(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [pendingFiles]);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setError('');

    const tooBig = files.find((f) => f.size > MAX_BYTES);
    if (tooBig) {
      setError(`"${tooBig.name}" ফাইলটি 8 MB-এর বেশি বড়।`);
      return;
    }

    if (!memberId) {
      const next = [...pendingFiles, ...files];
      if (next.length > MAX_FILES) {
        setError(`একবারে সর্বোচ্চ ${MAX_FILES}টি ফাইল যোগ করা যাবে।`);
        return;
      }
      onPendingChange?.(next);
      return;
    }

    if (files.length > MAX_FILES) {
      setError(`একবারে সর্বোচ্চ ${MAX_FILES}টি ফাইল আপলোড করা যাবে।`);
      return;
    }
    const formData = new FormData();
    files.forEach((f) => formData.append('documents', f));
    setUploading(true);
    try {
      const res = await api.post(`/members/${memberId}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setDocuments(res.data.documents || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'আপলোড করতে সমস্যা হয়েছে');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (doc) => {
    if (!window.confirm(`${doc.name} মুছে ফেলবেন? এটি আর ফেরত আনা যাবে না।`)) return;
    setError('');
    try {
      const res = await api.delete(`/members/${memberId}/documents/${doc.id}`);
      setDocuments(res.data.documents || []);
      setViewerIndex(null);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'মুছতে সমস্যা হয়েছে');
    }
  };

  const removePending = (index) => {
    onPendingChange?.(pendingFiles.filter((_, i) => i !== index));
  };

  // গ্যালারিতে দেখানোর জন্য সার্ভারের ও অপেক্ষমাণ সব ফাইল এক তালিকায়
  const code = (memberCode || '').trim() || 'নতুন';
  const items = memberId
    ? documents.map((d) => ({
        key: `d${d.id}`,
        name: d.name.replace(/\.\w+$/, ''), // A10001-1.jpg → A10001-1
        src: d.url,
        pdf: isPdf(d),
        doc: d,
      }))
    : pendingFiles.map((f, i) => ({
        key: `p${i}`,
        name: `${code}-${i + 1}`,
        src: pendingUrls[i],
        pdf: f.type === 'application/pdf',
        pendingIndex: i,
      }));

  return (
    <div className="bg-white border border-line rounded-card p-5">
      <div className="flex items-center justify-between mb-3">
        <label className="block text-xs font-bold text-ink-light uppercase">সদস্যের কাগজপত্র</label>
        {items.length > 0 && (
          <span className="text-[11px] text-ink-muted font-mono-num">{items.length}টি</span>
        )}
      </div>

      <label
        className={`relative border-2 border-dashed border-line rounded-xl px-3 py-4 flex flex-col items-center justify-center text-center hover:border-forest transition-colors group cursor-pointer bg-paper/40 ${uploading ? 'pointer-events-none opacity-60' : ''}`}
      >
        <input type="file" multiple accept={ACCEPT} onChange={handleFiles} className="sr-only" />
        <div className="w-10 h-10 rounded-full bg-mint text-forest flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
          {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <FilePlus2 className="w-5 h-5" />}
        </div>
        <span className="text-xs font-bold text-ink">
          {uploading ? 'আপলোড হচ্ছে...' : 'কাগজপত্র যোগ করুন'}
        </span>
        <span className="text-[11px] text-ink-muted mt-1">
          NID, দলিল ইত্যাদির স্ক্যান · ছবি বা PDF, 8 MB পর্যন্ত
        </span>
      </label>

      {error && (
        <div className="mt-3 p-2.5 bg-brick-light text-brick border border-brick/20 rounded-btn text-[11px] flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <p className="text-[11px] text-ink-muted mt-3 text-center">লোড হচ্ছে...</p>
      ) : items.length > 0 ? (
        <div className="grid grid-cols-3 gap-2 mt-3">
          {items.map((item, i) => (
            <div key={item.key} className="group relative">
              <button
                type="button"
                onClick={() => setViewerIndex(i)}
                title={`${item.name} বড় করে দেখুন`}
                className="block w-full aspect-square rounded-lg border border-line overflow-hidden bg-paper hover:border-forest hover:shadow-sm transition"
              >
                {item.pdf ? (
                  <span className="w-full h-full flex flex-col items-center justify-center text-brick">
                    <FileText className="w-7 h-7" />
                    <span className="text-[10px] font-bold mt-1">PDF</span>
                  </span>
                ) : (
                  <img src={item.src} alt={item.name} loading="lazy" className="w-full h-full object-cover" />
                )}
              </button>
              {item.pendingIndex !== undefined && (
                <button
                  type="button"
                  onClick={() => removePending(item.pendingIndex)}
                  title="বাদ দিন"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-line text-brick flex items-center justify-center shadow-sm"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
              <span className="block text-[10px] text-ink-light text-center mt-1 font-mono-num truncate">
                {item.name}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-ink-muted mt-3 text-center">এখনো কোনো কাগজ যোগ করা হয়নি</p>
      )}

      {!memberId && pendingFiles.length > 0 && (
        <p className="text-[11px] text-ink-muted mt-2">সদস্য সংরক্ষণ করলে কাগজগুলো আপলোড হবে।</p>
      )}

      {viewerIndex !== null && items[viewerIndex] && (
        <DocumentViewer
          items={items}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          onDelete={isAdmin && memberId ? handleDelete : null}
        />
      )}
    </div>
  );
}

export function DocumentViewer({ items, index, onIndexChange, onClose, onDelete }) {
  const item = items[index];
  const hasMany = items.length > 1;
  const prev = useCallback(() => onIndexChange((index - 1 + items.length) % items.length), [index, items.length, onIndexChange]);
  const next = useCallback(() => onIndexChange((index + 1) % items.length), [index, items.length, onIndexChange]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && hasMany) prev();
      else if (e.key === 'ArrowRight' && hasMany) next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, prev, next, hasMany]);

  // সার্ভারের ফাইল ?download=1 দিয়ে নামসহ নামে; অপেক্ষমাণ ফাইল ব্রাউজার থেকেই
  const downloadHref = item.doc ? `${item.src}?download=1` : item.src;
  const downloadName = item.downloadName || (item.doc ? item.doc.name : `${item.name}${item.pdf ? '.pdf' : '.jpg'}`);

  return (
    <div className="fixed inset-0 !m-0 z-[60] bg-black/85 flex flex-col" onClick={onClose}>
      <div className="flex items-center justify-between px-4 py-3 text-white shrink-0" onClick={(e) => e.stopPropagation()}>
        <div className="min-w-0">
          <div className="font-mono-num font-bold text-sm truncate">{item.name}</div>
          {hasMany && (
            <div className="text-[11px] text-white/60 font-mono-num">
              {index + 1} / {items.length}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <a
            href={downloadHref}
            download={downloadName}
            className="h-btn px-3 bg-white text-ink rounded-btn text-xs font-medium flex items-center gap-1.5 hover:bg-mint"
          >
            <Download className="w-4 h-4" /> ডাউনলোড
          </a>
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(item.doc)}
              className="h-btn px-3 bg-brick text-white rounded-btn text-xs font-medium flex items-center gap-1.5 hover:opacity-90"
            >
              <Trash2 className="w-4 h-4" /> মুছুন
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="বন্ধ করুন (Esc)"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex items-center justify-center px-4 pb-4 relative">
        {hasMany && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); prev(); }}
            title="আগেরটি"
            className="absolute left-3 w-10 h-10 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}
        <div className="max-w-full max-h-full w-full h-full flex items-center justify-center">
          {item.pdf ? (
            <iframe src={item.src} title={item.name} onClick={(e) => e.stopPropagation()} className="w-full h-full max-w-4xl bg-white rounded-lg" />
          ) : (
            <img src={item.src} alt={item.name} onClick={(e) => e.stopPropagation()} className="max-w-full max-h-full object-contain rounded-lg shadow-2xl" />
          )}
        </div>
        {hasMany && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); next(); }}
            title="পরেরটি"
            className="absolute right-3 w-10 h-10 rounded-full bg-white/10 hover:bg-white/25 text-white flex items-center justify-center"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>
    </div>
  );
}

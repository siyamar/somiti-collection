// কালেকশন দিন রাত ১২টায় না, বিকাল ৩টায় (settings-এর day_cutoff_hour) বদলায়।
// ১৯ তারিখ বিকাল ৩টা থেকে ২০ তারিখ দুপুর ২:৫৯ পর্যন্ত = ১৯ তারিখের শিট।
// আসল তারিখ সার্ভার (/api/days/today) থেকে আসে, যাতে মোবাইলের ঘড়ি ভুল থাকলেও শিট ঠিক থাকে।
import { useEffect, useRef, useState } from "react";
import api from "../api/client";

const DEFAULT_CUTOFF = 15;
let cached = null; // { date, cutoff_hour, window }
let pending = null;

/** সার্ভার উত্তর দেওয়ার আগ পর্যন্ত ব্রাউজারের ঘড়ি থেকে আন্দাজ (Asia/Dhaka) */
export function localBusinessToday(cutoff = cached?.cutoff_hour ?? DEFAULT_CUTOFF) {
  return new Date(Date.now() + 6 * 3600e3 - cutoff * 3600e3).toISOString().slice(0, 10);
}

export function fetchBusinessToday() {
  if (!pending) {
    pending = api
      .get("/days/today")
      .then((res) => (cached = res.data))
      .catch(() => cached || { date: localBusinessToday(), cutoff_hour: DEFAULT_CUTOFF, window: null })
      .finally(() => setTimeout(() => (pending = null), 60_000)); // ১ মিনিট পর আবার জিজ্ঞেস করবে
  }
  return pending;
}

/** { date, cutoff_hour } — চলতি কালেকশন দিন */
export function useBusinessToday() {
  const [info, setInfo] = useState(
    () => cached || { date: localBusinessToday(), cutoff_hour: DEFAULT_CUTOFF, window: null }
  );
  useEffect(() => {
    let alive = true;
    fetchBusinessToday().then((d) => alive && setInfo(d));
    return () => { alive = false; };
  }, []);
  return info;
}

/**
 * পেজের তারিখ state: শুরুতে চলতি কালেকশন দিন; সার্ভার অন্য তারিখ বললে নিজে ঠিক হয়ে যায়,
 * যদি না ব্যবহারকারী নিজে তারিখ বদলে থাকেন।
 * ফেরত: [date, setDate, today]
 */
export function useBusinessDate() {
  const today = useBusinessToday();
  const [date, setDateState] = useState(today.date);
  const touched = useRef(false);

  useEffect(() => {
    if (!touched.current) setDateState(today.date);
  }, [today.date]);

  const setDate = (d) => {
    touched.current = true;
    setDateState(d);
  };
  return [date, setDate, today];
}

/** "১৯ ডিসেম্বর বিকাল ৩টা থেকে ২০ ডিসেম্বর বিকাল ৩টা" */
export function businessWindowLabel(dateIso, cutoff = DEFAULT_CUTOFF) {
  if (!dateIso) return "";
  const start = new Date(dateIso + "T00:00:00");
  const end = new Date(start.getTime() + 86400e3);
  const dm = (d) => d.toLocaleDateString("bn-BD-u-nu-latn", { day: "numeric", month: "long" });
  const t = hourLabel(cutoff);
  return `${dm(start)} ${t} থেকে ${dm(end)} ${t} পর্যন্ত`;
}

function hourLabel(h) {
  const part = h < 5 ? "রাত" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${part} ${new Intl.NumberFormat("bn-BD-u-nu-latn").format(h12)}টা`;
}

/** জমার আসল সময়, যেমন "২০/১২ দুপুর ১:৪০" */
export function collectedAtLabel(value) {
  if (!value) return "";
  const d = new Date(String(value).replace(" ", "T"));
  if (isNaN(d)) return "";
  const n = new Intl.NumberFormat("bn-BD-u-nu-latn");
  const h = d.getHours();
  const part = h < 5 ? "রাত" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${n.format(d.getDate())}/${n.format(d.getMonth() + 1)} ${part} ${n.format(h12)}:${String(d.getMinutes()).padStart(2, "0")}`;
}

import dayjs from 'dayjs';
import pool from '../db/pool.js';

// কালেকশন দিন রাত ১২টায় না, বিকাল ৩টায় বদলায়।
// ১৯ তারিখ বিকাল ৩টা থেকে ২০ তারিখ দুপুর ২:৫৯ পর্যন্ত যা জমা হয় সব ১৯ তারিখের শিটে যায়।
// কয়টায় বদলাবে সেটা settings টেবিলের `day_cutoff_hour` (0-23), না থাকলে 15।
export const DEFAULT_CUTOFF_HOUR = 15;

let cutoffHour = DEFAULT_CUTOFF_HOUR;

export function parseCutoffHour(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : DEFAULT_CUTOFF_HOUR;
}

export function getCutoffHour() {
  return cutoffHour;
}

export function setCutoffHour(value) {
  cutoffHour = parseCutoffHour(value);
}

/** সার্ভার চালুর সময় ও সেটিংস বদলালে DB থেকে cutoff পড়ে নেয় */
export async function loadCutoffHour() {
  try {
    const [rows] = await pool.query("SELECT `value` FROM settings WHERE `key` = 'day_cutoff_hour'");
    setCutoffHour(rows[0]?.value ?? DEFAULT_CUTOFF_HOUR);
  } catch (err) {
    console.error('❌ day_cutoff_hour পড়া যায়নি, ডিফল্ট ৩টা ধরা হলো:', err.message);
  }
  return cutoffHour;
}

/** এই মুহূর্তে কোন তারিখের কালেকশন শিট চলছে (dayjs, দিনের শুরু) */
export function businessToday(now = dayjs()) {
  return dayjs(now).subtract(cutoffHour, 'hour').startOf('day');
}

export function businessTodayStr(now = dayjs()) {
  return businessToday(now).format('YYYY-MM-DD');
}

/** একটা শিট-তারিখের সময়সীমা: ওই দিন cutoff থেকে পরদিন cutoff পর্যন্ত */
export function businessWindow(dateStr) {
  const start = dayjs(dateStr).startOf('day').add(cutoffHour, 'hour');
  return {
    start: start.format('YYYY-MM-DD HH:mm:ss'),
    end: start.add(1, 'day').format('YYYY-MM-DD HH:mm:ss'),
  };
}

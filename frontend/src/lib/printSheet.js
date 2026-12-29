// printSheet.js — দৈনিক কালেকশন শিট প্রিন্ট (নকশা: lib/printDoc.js, বকেয়া তালিকার মতো)
//
// data আসে GET /api/days/:date/print থেকে:
// { org: { name, address, phone, logo }, date, day: { id, status } | null, collector,
//   rows: [{ member_code, name, loan_amount, expected_installment, collected,
//            installment, savings,            // আজকের জমা; না দিলে null
//            prev_installment, prev_savings }] } // আজকের আগের নিশ্চিত মোট

import { docHeader, esc, printHtml } from "./printDoc";

const num = new Intl.NumberFormat("bn-BD-u-nu-latn", { maximumFractionDigits: 0 });
const n = (v) => num.format(Number(v) || 0);
const digits = (s) => String(s).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));

const MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const DAYS = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];

function dateText(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}, ${DAYS[new Date(y, m - 1, d).getDay()]}`;
}

function nowText() {
  const d = new Date();
  const h = d.getHours() % 12 || 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h}:${mm} ${d.getHours() < 12 ? "AM" : "PM"}`;
}

// টাকা থাকলে দেখাও, না দিলে (বা 0 হলে) ঘর ফাঁকা — হাতে লেখার জায়গা থাকবে
const cell = (v) => (v ? n(v) : "");

// প্রিন্টের তিন রকম তালিকা
export const PRINT_FILTERS = [
  { key: "paid", label: "যারা টাকা দিয়েছেন", hint: "খসড়া/জমায় টাকা আছে এমন সদস্য" },
  { key: "unpaid", label: "যারা টাকা দেননি", hint: "এখনো জমা হয়নি বা 0 জমা" },
  { key: "all", label: "সবার তালিকা", hint: "সব সক্রিয় সদস্য" },
];
const TITLES = {
  all: "দৈনিক কালেকশন শিট",
  paid: "দৈনিক কালেকশন শিট — যারা টাকা দিয়েছেন",
  unpaid: "দৈনিক কালেকশন শিট — যারা টাকা দেননি",
};

export function computeSheet(data, filter = "all") {
  const all = data.rows.map((r) => {
    const inst = r.installment || 0;
    const sav = r.savings || 0;
    return {
      ...r,
      inst,
      sav,
      total: inst + sav,
      paid: inst + sav > 0,
      loanDue: r.loan_amount > 0 ? Math.max(r.loan_amount - r.prev_installment - inst, 0) : null,
      savingsTotal: r.prev_savings + sav,
    };
  });
  const rows = filter === "paid" ? all.filter((r) => r.paid) : filter === "unpaid" ? all.filter((r) => !r.paid) : all;
  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  return {
    rows,
    totals: {
      members: rows.length,
      paid: all.filter((r) => r.paid).length,
      unpaid: all.filter((r) => !r.paid).length,
      expected: sum("expected_installment"),
      inst: sum("inst"),
      sav: sum("sav"),
      total: sum("total"),
      loanDue: sum("loanDue"),
      savingsTotal: sum("savingsTotal"),
    },
  };
}

export function buildSheetHtml(data, { filter = "all", printedBy = "", origin = "" } = {}) {
  const { rows, totals } = computeSheet(data, filter);
  const confirmed = data.day?.status === "confirmed";

  const body = rows.length
    ? rows
        .map(
          (r, i) => `
      <tr>
        <td class="pd-c pd-num">${i + 1}</td>
        <td class="pd-num">${esc(r.member_code)}</td>
        <td class="pd-name">${esc(r.name)}</td>
        <td class="pd-r pd-num">${n(r.expected_installment)}</td>
        <td class="pd-r pd-num">${cell(r.inst)}</td>
        <td class="pd-r pd-num">${cell(r.sav)}</td>
        <td class="pd-r pd-num pd-b">${cell(r.total)}</td>
        <td class="pd-r pd-num">${r.loanDue === null ? "" : n(r.loanDue)}</td>
        <td class="pd-r pd-num">${n(r.savingsTotal)}</td>
        <td style="width:16mm"></td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="10" class="pd-empty">এই তালিকায় কোনো সদস্য নেই</td></tr>`;

  return `
<div class="pd">
  ${docHeader({ org: data.org, title: TITLES[filter] || TITLES.all, origin })}
  <div class="pd-meta">
    <span>তারিখ: ${dateText(data.date)} · ${confirmed ? "চূড়ান্ত" : "খসড়া"}</span>
    ${data.collector ? `<span>মাঠকর্মী: ${esc(data.collector)}</span>` : ""}
    <span>মোট: ${totals.members} জন</span>
  </div>
  <div class="pd-sum">
    টাকা দিয়েছেন ${totals.paid} জন · দেননি ${totals.unpaid} জন ·
    কিস্তি ৳${n(totals.inst)} · সঞ্চয় ৳${n(totals.sav)} · <b>সর্বমোট ৳${n(totals.total)}</b>
  </div>
  <table>
    <thead>
      <tr>
        <th class="pd-c">ক্রম</th><th>সদস্য আইডি</th><th>সদস্যের নাম</th>
        <th class="pd-r">নির্ধারিত কিস্তি</th><th class="pd-r">কিস্তি জমা</th><th class="pd-r">সঞ্চয় জমা</th>
        <th class="pd-r">মোট জমা</th><th class="pd-r">ঋণ বাকি</th><th class="pd-r">মোট সঞ্চয়</th><th>স্বাক্ষর</th>
      </tr>
    </thead>
    <tbody>${body}</tbody>
    <tfoot>
      <tr>
        <td></td><td colspan="2">সর্বমোট (${totals.members} জন)</td>
        <td class="pd-r pd-num">${n(totals.expected)}</td>
        <td class="pd-r pd-num">${n(totals.inst)}</td>
        <td class="pd-r pd-num">${n(totals.sav)}</td>
        <td class="pd-r pd-num">${n(totals.total)}</td>
        <td class="pd-r pd-num">${n(totals.loanDue)}</td>
        <td class="pd-r pd-num">${n(totals.savingsTotal)}</td>
        <td></td>
      </tr>
    </tfoot>
  </table>
  <div class="pd-note">মোট জমা = কিস্তি + সঞ্চয়। ঋণ বাকি ও মোট সঞ্চয় আজকের জমা সহ। ফাঁকা ঘর = আজ টাকা দেননি।</div>
  <div class="pd-sign"><div>মাঠকর্মীর স্বাক্ষর</div><div>ক্যাশিয়ারের স্বাক্ষর</div><div>ব্যবস্থাপকের স্বাক্ষর</div></div>
  <div class="pd-foot">
    <span>${printedBy ? `প্রিন্ট করেছেন: ${esc(printedBy)} · ` : ""}${digits(nowText())}</span>
    <span>${esc(data.org.name)}</span>
  </div>
</div>`;
}

export function printSheet(data, opts = {}) {
  return printHtml(buildSheetHtml(data, { ...opts, origin: window.location.origin }), "print-sheet-root");
}

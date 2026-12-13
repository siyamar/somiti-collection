// printSheet.js — দৈনিক কালেকশন শিট প্রিন্ট ও PDF ডাউনলোড
//
// buildSheetHtml(data) একটি স্বয়ংসম্পূর্ণ HTML অংশ বানায় (নিজস্ব <style> সহ, সব ক্লাস `ps-` দিয়ে শুরু),
// যা দিয়ে প্রিন্ট ও PDF দুটোই হয়। data আসে GET /api/days/:date/print থেকে:
// { org: { name, address, phone, logo }, date, day: { id, status } | null, collector,
//   rows: [{ member_code, name, loan_amount, expected_installment, collected,
//            installment, savings,            // আজকের জমা; না দিলে null
//            prev_installment, prev_savings }] } // আজকের আগের নিশ্চিত মোট

const bnNum = new Intl.NumberFormat("bn-BD-u-nu-latn", { maximumFractionDigits: 0 });
const bn = (n) => bnNum.format(Number(n) || 0);
const taka = (n) => "৳ " + bn(n);
const digits = (s) => String(s).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));

const MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const DAYS = ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"];

function dateParts(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return { date: `${digits(d)} ${MONTHS[m - 1]} ${digits(y)}`, weekday: DAYS[dt.getDay()] };
}

function nowText() {
  const d = new Date();
  const h = d.getHours() % 12 || 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  const p = d.getHours() < 12 ? "AM" : "PM";
  return `${digits(d.getDate())} ${MONTHS[d.getMonth()]} ${digits(d.getFullYear())}, ${digits(h)}:${digits(mm)} ${p}`;
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// টাকা থাকলে দেখাও, না দিলে (বা 0 হলে) ঘর ফাঁকা — হাতে লেখার জায়গা থাকবে
const cell = (n) => (n ? bn(n) : "");

export function computeSheet(data) {
  const rows = data.rows.map((r) => {
    const inst = r.installment || 0;
    const sav = r.savings || 0;
    const hasLoan = r.loan_amount > 0;
    return {
      ...r,
      inst,
      sav,
      total: inst + sav,
      paid: inst + sav > 0,
      loanDue: hasLoan ? Math.max(r.loan_amount - r.prev_installment - inst, 0) : null,
      savingsTotal: r.prev_savings + sav,
    };
  });
  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const paidCount = rows.filter((r) => r.paid).length;
  return {
    rows,
    totals: {
      members: rows.length,
      paid: paidCount,
      unpaid: rows.length - paidCount,
      expected: sum("expected_installment"),
      inst: sum("inst"),
      sav: sum("sav"),
      total: sum("total"),
      loanDue: sum("loanDue"),
      savingsTotal: sum("savingsTotal"),
    },
  };
}

export function buildSheetHtml(data, { printedBy = "", origin = "" } = {}) {
  const { rows, totals } = computeSheet(data);
  const { date, weekday } = dateParts(data.date);
  const confirmed = data.day?.status === "confirmed";
  const logo = /^(https?:|data:)/.test(data.org.logo) ? data.org.logo : origin + data.org.logo;
  const contact = [data.org.address, data.org.phone && `মোবাইল: ${digits(data.org.phone)}`].filter(Boolean).join(" · ");

  const body = rows.length
    ? rows
        .map(
          (r, i) => `
      <tr class="${r.paid ? "" : "ps-unpaid"}">
        <td class="ps-c ps-muted">${bn(i + 1)}</td>
        <td><div class="ps-name">${esc(r.name)}</div><div class="ps-code">${esc(r.member_code)}</div></td>
        <td class="ps-r ps-muted">${bn(r.expected_installment)}</td>
        <td class="ps-r ps-in">${cell(r.inst)}</td>
        <td class="ps-r ps-in">${cell(r.sav)}</td>
        <td class="ps-r ps-in ps-strong">${cell(r.total)}</td>
        <td class="ps-r">${r.loanDue === null ? '<span class="ps-muted">—</span>' : bn(r.loanDue)}</td>
        <td class="ps-r">${bn(r.savingsTotal)}</td>
        <td></td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="9" class="ps-c ps-muted" style="padding:24px">এই তারিখে কোনো সদস্য নেই</td></tr>`;

  return `
<style>
  .ps { font-family: 'Hind Siliguri', 'Noto Sans Bengali', sans-serif; color: #1B2420; background: #fff;
        width: 190mm; margin: 0 auto; font-size: 10.5pt; line-height: 1.35;
        -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .ps * { box-sizing: border-box; }
  .ps-head { display: flex; align-items: center; gap: 14px; padding-bottom: 10px; border-bottom: 2.5px solid #173F31; }
  .ps-logo { width: 62px; height: 62px; object-fit: contain; border-radius: 50%; border: 1px solid #E5DFD2; padding: 3px; background: #fff; }
  .ps-org { flex: 1; min-width: 0; }
  .ps-org h1 { margin: 0; font-family: 'Noto Serif Bengali', serif; font-size: 19pt; font-weight: 700; color: #173F31; line-height: 1.25; }
  .ps-org p { margin: 2px 0 0; font-size: 9.5pt; color: #4E5A54; }
  .ps-date { text-align: right; border: 1px solid #E5DFD2; border-radius: 8px; padding: 6px 12px; background: #FBF9F4; }
  .ps-date .ps-lbl { font-size: 8.5pt; color: #86918B; }
  .ps-date b { display: block; font-size: 12.5pt; color: #1B2420; }
  .ps-date span.ps-wd { display: block; font-size: 10pt; color: #2C6E55; font-weight: 600; }
  .ps-titlebar { display: flex; align-items: center; gap: 10px; margin: 10px 0 8px; }
  .ps-title { font-size: 13pt; font-weight: 700; }
  .ps-chip { display: inline-block; padding: 1px 10px; border-radius: 99px; font-size: 8.5pt; font-weight: 600; }
  .ps-chip.ok { background: #E2F1E7; color: #2D7A4E; }
  .ps-chip.draft { background: #FBF0D9; color: #946207; }
  .ps-meta { margin-left: auto; font-size: 9pt; color: #4E5A54; }
  .ps-kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 10px; }
  .ps-kpi { border: 1px solid #E5DFD2; border-radius: 8px; padding: 5px 9px; }
  .ps-kpi span { display: block; font-size: 8.5pt; color: #4E5A54; }
  .ps-kpi b { font-size: 12pt; }
  .ps-kpi.acc { background: #173F31; border-color: #173F31; }
  .ps-kpi.acc span { color: #BFD0C6; } .ps-kpi.acc b { color: #fff; }
  .ps table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .ps thead { display: table-header-group; }
  .ps tfoot { display: table-row-group; }
  .ps tr { page-break-inside: avoid; break-inside: avoid; }
  .ps th { background: #173F31; color: #fff; font-weight: 600; font-size: 9pt; padding: 6px 5px; border: 1px solid #173F31; line-height: 1.2; }
  .ps td { border: 1px solid #D9D2C3; padding: 4px 6px; height: 30px; vertical-align: middle; font-variant-numeric: tabular-nums; }
  .ps tbody tr:nth-child(even) td { background: #FBF9F4; }
  .ps td.ps-in { background: #fff !important; }
  .ps tr.ps-unpaid td.ps-in { background: #FFFDF8 !important; }
  .ps-c { text-align: center; } .ps-r { text-align: right; }
  .ps-muted { color: #86918B; }
  .ps-strong { font-weight: 700; }
  .ps-name { font-weight: 600; }
  .ps-code { font-family: 'JetBrains Mono', monospace; font-size: 8pt; color: #86918B; }
  .ps tfoot td { background: #F1F6F3 !important; font-weight: 700; border-top: 2px solid #173F31; height: 34px; }
  .ps-note { margin-top: 6px; font-size: 8.5pt; color: #86918B; }
  .ps-sign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 40px; margin-top: 46px; page-break-inside: avoid; }
  .ps-sign div { border-top: 1px solid #4E5A54; padding-top: 4px; text-align: center; font-size: 9.5pt; color: #4E5A54; }
  .ps-foot { margin-top: 14px; display: flex; justify-content: space-between; font-size: 8pt; color: #86918B; }
</style>
<div class="ps">
  <div class="ps-head">
    <img class="ps-logo" src="${esc(logo)}" alt="" crossorigin="anonymous" />
    <div class="ps-org">
      <h1>${esc(data.org.name)}</h1>
      ${contact ? `<p>${esc(contact)}</p>` : ""}
    </div>
    <div class="ps-date">
      <div class="ps-lbl">তারিখ</div>
      <b>${date}</b>
      <span class="ps-wd">${weekday}</span>
    </div>
  </div>

  <div class="ps-titlebar">
    <span class="ps-title">দৈনিক কালেকশন শিট</span>
    <span class="ps-chip ${confirmed ? "ok" : "draft"}">${confirmed ? "চূড়ান্ত" : "খসড়া"}</span>
    <span class="ps-meta">${data.collector ? `মাঠকর্মী: <b>${esc(data.collector)}</b>` : ""}</span>
  </div>

  <div class="ps-kpis">
    <div class="ps-kpi"><span>মোট সদস্য</span><b>${bn(totals.members)} জন</b></div>
    <div class="ps-kpi"><span>টাকা দিয়েছেন / দেননি</span><b>${bn(totals.paid)} / ${bn(totals.unpaid)}</b></div>
    <div class="ps-kpi"><span>কিস্তি জমা</span><b>${taka(totals.inst)}</b></div>
    <div class="ps-kpi"><span>সঞ্চয় জমা</span><b>${taka(totals.sav)}</b></div>
    <div class="ps-kpi acc"><span>আজকের সর্বমোট</span><b>${taka(totals.total)}</b></div>
  </div>

  <table>
    <colgroup>
      <col style="width:8mm" /><col /><col style="width:19mm" /><col style="width:19mm" /><col style="width:19mm" />
      <col style="width:20mm" /><col style="width:21mm" /><col style="width:21mm" /><col style="width:20mm" />
    </colgroup>
    <thead>
      <tr>
        <th>ক্রম</th><th style="text-align:left">সদস্যের নাম ও কোড</th><th>নির্ধারিত কিস্তি</th>
        <th>কিস্তি জমা</th><th>সঞ্চয় জমা</th><th>মোট জমা</th><th>ঋণ বাকি</th><th>মোট সঞ্চয়</th><th>স্বাক্ষর</th>
      </tr>
    </thead>
    <tbody>${body}</tbody>
    <tfoot>
      <tr>
        <td></td><td>সর্বমোট (${bn(totals.members)} জন)</td>
        <td class="ps-r">${bn(totals.expected)}</td>
        <td class="ps-r">${bn(totals.inst)}</td>
        <td class="ps-r">${bn(totals.sav)}</td>
        <td class="ps-r">${bn(totals.total)}</td>
        <td class="ps-r">${bn(totals.loanDue)}</td>
        <td class="ps-r">${bn(totals.savingsTotal)}</td>
        <td></td>
      </tr>
    </tfoot>
  </table>
  <div class="ps-note">মোট জমা = কিস্তি + সঞ্চয়। ঋণ বাকি ও মোট সঞ্চয় আজকের জমা সহ হিসাব করা। ফাঁকা ঘর = আজ টাকা দেননি।</div>

  <div class="ps-sign"><div>মাঠকর্মীর স্বাক্ষর</div><div>ক্যাশিয়ারের স্বাক্ষর</div><div>ব্যবস্থাপকের স্বাক্ষর</div></div>
  <div class="ps-foot">
    <span>${printedBy ? `প্রিন্ট করেছেন: ${esc(printedBy)} · ` : ""}${nowText()}</span>
    <span>${esc(data.org.name)}</span>
  </div>
</div>`;
}

export function sheetFileName(data) {
  return `collection-sheet-${data.date}.pdf`;
}

// ---- browser helpers ----
const ROOT_ID = "print-sheet-root";

async function waitForAssets(el) {
  try { await document.fonts?.ready; } catch { /* ignore */ }
  await Promise.all(
    [...el.querySelectorAll("img")].map((img) =>
      img.complete ? null : new Promise((res) => { img.onload = img.onerror = res; })
    )
  );
}

// অ্যাপের ভেতরেই শিট বসিয়ে প্রিন্ট — অ্যাপের লোড করা বাংলা ফন্ট ব্যবহার হয়, প্রিন্টে শুধু শিট দেখা যায়
export async function printSheet(data, opts = {}) {
  document.getElementById(ROOT_ID)?.remove();
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.innerHTML = `
    <style>
      #${ROOT_ID} { position: fixed; left: -10000px; top: 0; }
      @media print {
        @page { size: A4 portrait; margin: 10mm; }
        body > *:not(#${ROOT_ID}) { display: none !important; }
        html, body { background: #fff !important; }
        #${ROOT_ID} { position: static; left: auto; }
      }
    </style>
    ${buildSheetHtml(data, { ...opts, origin: window.location.origin })}`;
  document.body.appendChild(root);
  await waitForAssets(root);
  const cleanup = () => { root.remove(); window.removeEventListener("afterprint", cleanup); };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

// সরাসরি PDF ফাইল ডাউনলোড (html2pdf.js — দরকার হলেই লোড হয়)
export async function downloadSheetPdf(data, opts = {}) {
  const { default: html2pdf } = await import("html2pdf.js");
  const holder = document.createElement("div");
  holder.style.cssText = "position:fixed;left:-10000px;top:0;width:190mm;background:#fff";
  holder.innerHTML = buildSheetHtml(data, { ...opts, origin: window.location.origin });
  // html2canvas বাংলা লেখা একটু নিচে আঁকে; শেষ লাইন যেন কেটে না যায়
  holder.querySelector(".ps").style.paddingBottom = "6mm";
  document.body.appendChild(holder);
  try {
    await waitForAssets(holder);
    await html2pdf()
      .set({
        margin: 10,
        filename: sheetFileName(data),
        image: { type: "jpeg", quality: 0.96 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["css", "legacy"], avoid: "tr" },
      })
      // fixed wrapper নয়, ভেতরের শিট দাও — নইলে উচ্চতা 0 ধরে ফাঁকা PDF হয়। স্টাইল holder-এ থাকায় ডকুমেন্টে লাগানো থাকে
      .from(holder.querySelector(".ps"))
      .save();
  } finally {
    holder.remove();
  }
}

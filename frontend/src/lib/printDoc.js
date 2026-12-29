// printDoc.js — প্রজেক্টের সব প্রিন্ট/PDF-এর একই নকশা
//
// A4, চারদিকে 0.5 ইঞ্চি মার্জিন, মাঝখানে সমিতির নাম/ঠিকানা/শিরোনাম, তার নিচে তারিখ ও মোট,
// কালো বর্ডারের ঘন টেবিল (এক পাতায় অনেক সারি)। নতুন কোনো প্রিন্ট বানালে এখান থেকেই নিন:
//   <div class="pd"> {docHeader(...)} <table>...</table> </div>  →  printHtml(html)

export const PAGE_MARGIN = "0.5in";
export const PAGE_CSS = `@page { size: A4 portrait; margin: ${PAGE_MARGIN}; }`;

export const DOC_CSS = `
  .pd { color: #000; font-family: 'Hind Siliguri', 'Noto Sans Bengali', sans-serif; font-size: 11px; line-height: 1.2; background: #fff; }
  .pd * { box-sizing: border-box; }
  .pd-head { display: flex; align-items: center; justify-content: center; gap: 8px; margin-bottom: 4px; text-align: center; }
  .pd-logo { width: 34px; height: 34px; object-fit: contain; }
  .pd-org { font-size: 15px; font-weight: 700; color: #173F31; }
  .pd-addr { font-size: 10px; }
  .pd-title { font-size: 13px; font-weight: 700; margin-top: 2px; }
  .pd-meta { display: flex; justify-content: space-between; gap: 8px; font-size: 10px; margin: 4px 0 3px; }
  .pd-sum { font-size: 10px; margin: 0 0 3px; }
  .pd table { width: 100%; border-collapse: collapse; }
  .pd th, .pd td { border: 1px solid #000; padding: 2px 4px; text-align: left; white-space: nowrap; }
  .pd th { background: #173F31; color: #fff; border-color: #173F31; font-weight: 700; font-size: 10.5px; }
  .pd td.pd-name { white-space: normal; }
  .pd .pd-c { text-align: center; }
  .pd .pd-r { text-align: right; }
  .pd .pd-num { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10.5px; }
  .pd .pd-b { font-weight: 700; }
  .pd thead { display: table-header-group; }
  .pd tfoot { display: table-row-group; }
  .pd tfoot td { font-weight: 700; background: #F1F6F3; }
  .pd tr { page-break-inside: avoid; break-inside: avoid; }
  .pd-empty { text-align: center; padding: 16px; }
  .pd-note { font-size: 9px; margin-top: 3px; }
  .pd-sign { display: flex; justify-content: space-between; gap: 30px; margin-top: 34px; page-break-inside: avoid; }
  .pd-sign div { flex: 1; border-top: 1px solid #000; padding-top: 2px; text-align: center; font-size: 10px; }
  .pd-foot { display: flex; justify-content: space-between; font-size: 9px; margin-top: 8px; color: #444; }
  .pd th, .pd tfoot td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
`;

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// মাঝখানে লোগো + সমিতির নাম, নিচে ঠিকানা ও শিরোনাম
export function docHeader({ org = {}, title = "", origin = "" }) {
  const logo = org.logo ? (/^(https?:|data:)/.test(org.logo) ? org.logo : origin + org.logo) : "";
  return `
  <div class="pd-head">
    ${logo ? `<img class="pd-logo" src="${esc(logo)}" data-fallback="${esc(origin)}/logo.png" alt="" />` : ""}
    <div>
      <div class="pd-org">${esc(org.name)}</div>
      ${org.address ? `<div class="pd-addr">${esc(org.address)}</div>` : ""}
      ${title ? `<div class="pd-title">${esc(title)}</div>` : ""}
    </div>
  </div>`;
}

// ছবি লোড হওয়া পর্যন্ত অপেক্ষা; লোগো না পেলে ডিফল্ট লোগো (data-fallback) বসে
function loadImg(img) {
  return new Promise((res) => {
    const done = () => {
      if (img.naturalWidth || !img.dataset.fallback) return res();
      const fb = img.dataset.fallback;
      delete img.dataset.fallback;
      img.onload = img.onerror = res;
      img.src = fb;
    };
    if (img.complete) done();
    else img.onload = img.onerror = done;
  });
}

async function waitForAssets(el) {
  try { await document.fonts?.ready; } catch { /* ignore */ }
  await Promise.all([...el.querySelectorAll("img")].map(loadImg));
}

// HTML-টা body-র সরাসরি নিচে বসিয়ে প্রিন্ট — সাইডবার/হেডার প্রিন্টে আসে না, অ্যাপের বাংলা ফন্ট কাজে লাগে।
// প্রিন্ট ডায়ালগ থেকে "Save as PDF" দিলে একই নকশার PDF হয়।
export async function printHtml(html, rootId = "pd-print-root") {
  document.getElementById(rootId)?.remove();
  const root = document.createElement("div");
  root.id = rootId;
  root.innerHTML = `
    <style>
      #${rootId} { position: fixed; left: -10000px; top: 0; width: 7.27in; }
      ${DOC_CSS}
      @media print {
        ${PAGE_CSS}
        body > *:not(#${rootId}) { display: none !important; }
        html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
        #${rootId} { position: static; left: auto; width: auto; }
      }
    </style>
    ${html}`;
  document.body.appendChild(root);
  await waitForAssets(root);
  const cleanup = () => {
    root.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

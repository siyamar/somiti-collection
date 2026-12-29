// CollectionSheet.jsx — দৈনিক কালেকশন পেজ (design: collection-desktop.png / collection-mobile.png)
//
// এই ফাইলে শুধু ডিজাইন ও পেজের আচরণ আছে। ডাটা আসা-যাওয়ার জন্য নিচের `api` অংশের
// তিনটি ফাংশন প্রজেক্টের আসল API-র সাথে যুক্ত করতে হবে। বাকি কিছু বদলানোর দরকার নেই।
// লাগবে: react, lucide-react, Tailwind CSS (কোনো কাস্টম কনফিগ লাগবে না)।

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CalendarDays, FileText, Search, Loader2, Menu, Printer, ChevronDown } from "lucide-react";
import client from "../api/client";
import { useAuth } from "../context/AuthContext";
import MemberLedgerModal from "../components/MemberLedgerModal";
import { printSheet, PRINT_FILTERS } from "../lib/printSheet";
import { useBusinessDate, businessWindowLabel } from "../lib/businessDay";

/* ------------------------------------------------------------------ *
 *  API ADAPTER — শুধু এই অংশটি প্রজেক্টের আসল API দিয়ে বদলাতে হবে      *
 * ------------------------------------------------------------------ */
export const api = {
  // যে তারিখের শিট দরকার, তার তথ্য ফেরত দেবে।
  // ফেরত: {
  //   day:   { id, status: "draft" | "confirmed" },
  //   rows:  [{ member_id, name, member_code, loan_amount,      // মোট ঋণ (না থাকলে 0)
  //             expected_installment, expected_savings,   // নির্ধারিত
  //             total_installment, total_savings }],       // আজকের আগে পর্যন্ত মোট
  //   //  ↑ শুধু আজ এখনো সাবমিট হয়নি এমন সদস্য
  //   submitted: { count, installment, savings }          // আজ সাবমিট হওয়া রেকর্ডের যোগফল
  // }
  async getSheet(date) {
    try {
      const res = await client.get(`/days/${date}/pending`);
      return res.data;
    } catch (err) {
      throw new Error(err.response?.data?.error?.message || err.message || "তথ্য আনা যায়নি");
    }
  },
  // একজন সদস্যের রেকর্ড খসড়া হিসেবে সংরক্ষণ (existing single-record submit API)
  async submitRow(dayId, { member_id, installment_amount, savings_amount }) {
    try {
      const kisti = Number(installment_amount) || 0;
      const savings = Number(savings_amount) || 0;
      const res = await client.post(`/days/${dayId}/collect-single`, {
        member_id,
        kisti_amount: kisti,
        savings_amount: savings,
        amount: kisti + savings,
      });
      return res.data;
    } catch (err) {
      throw new Error(err.response?.data?.error?.message || err.message || "সাবমিট করা যায়নি, আবার চেষ্টা করুন");
    }
  },
  // প্রিন্ট/PDF শিটের জন্য সব সদস্য (টাকা দিক বা না দিক) + সমিতির নাম/লোগো
  async getPrintSheet(date) {
    try {
      const res = await client.get(`/days/${date}/print`);
      return res.data;
    } catch (err) {
      throw new Error(err.response?.data?.error?.message || err.message || "শিট তৈরি করা যায়নি");
    }
  },
};
export const DRAFT_MENU_PATH = "/drafts"; // খসড়া রেকর্ড মেনুর আসল path দিন
export const goToFinalSubmit = () => {
  window.location.href = DRAFT_MENU_PATH;
};

/* ---------------------------- helpers ----------------------------- */
const bnNum = new Intl.NumberFormat("bn-BD-u-nu-latn");
const taka = (n) => "৳ " + bnNum.format(Number(n) || 0);
const bn = (n) => bnNum.format(Number(n) || 0);
const toEn = (s) => String(s).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
const clean = (s) => toEn(s).replace(/[^0-9]/g, "");
const bnDate = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString("bn-BD-u-nu-latn", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });

/* ---------------------------- styles ------------------------------ */
// ডিজাইন টোকেন: paper #F6F3EC, forest #173F31, forest-3 #2C6E55, saffron #D8961C,
// brick #B2452E, ink #1B2420 / #4E5A54 / #86918B, line #E5DFD2
const S = {
  btnPrimary:
    "inline-flex items-center justify-center gap-2 rounded-lg bg-[#173F31] text-white font-semibold text-[13.5px] hover:bg-[#1F5541] disabled:opacity-60 disabled:cursor-not-allowed transition",
  btnSecondary:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5DFD2] bg-white text-[#1B2420] font-semibold text-[13.5px] hover:bg-[#FBF9F4] transition",
  input:
    "w-full rounded-lg border border-[#DCD5C6] bg-white text-right font-semibold tabular-nums text-[#1B2420] outline-none focus:border-[#2C6E55] focus:ring-[3px] focus:ring-[#2C6E55]/15 transition",
  inputErr: "border-[#B2452E] bg-[#FFF8F5] ring-[3px] ring-[#B2452E]/10",
  card: "rounded-xl border border-[#E5DFD2] bg-white",
};

/* ============================ PAGE ================================ */
export default function CollectionSheet() {
  const { isAdmin, user } = useAuth();                 // ফাইনাল সাবমিট শুধু অ্যাডমিন করবেন
  const [date, setDate, today] = useBusinessDate();   // বিকাল ৩টায় দিন বদলায়
  const [day, setDay] = useState(null);
  const [rows, setRows] = useState([]);
  const [submitted, setSubmitted] = useState({ count: 0, installment: 0, savings: 0 });
  const [values, setValues] = useState({});      // { [member_id]: { inst, sav } }
  const [busy, setBusy] = useState({});          // { [member_id]: true }
  const [errors, setErrors] = useState({});      // { [member_id]: true }
  const [leaving, setLeaving] = useState({});    // fade-out before removal
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState(null);
  const [ledgerOf, setLedgerOf] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [printMenu, setPrintMenu] = useState(null);     // কোন লেআউটের মেনু খোলা: "d" | "m" | null
  const [printFilter, setPrintFilter] = useState("paid"); // ডিফল্ট: যারা টাকা দিয়েছেন   // কার্ডে ক্লিক করলে সদস্যের লেজার
  const inputs = useRef({});                     // focus control: key `${layout}-${id}-inst|sav`

  // ---- load ----
  useEffect(() => {
    let alive = true;
    setLoading(true); setLoadError("");
    api.getSheet(date)
      .then((d) => {
        if (!alive) return;
        setDay(d.day); setRows(d.rows); setSubmitted(d.submitted);
        // ঘর খালি থাকবে — মাঠকর্মী নিজে টাকা লিখবেন
        setValues(Object.fromEntries(d.rows.map((r) => [r.member_id, { inst: "", sav: "" }])));
        setErrors({}); setBusy({}); setLeaving({});
      })
      .catch((e) => alive && setLoadError(e.message || "তথ্য আনা যায়নি"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [date]);

  // ---- toast auto hide ----
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const readonly = day?.status === "confirmed";
  // সার্চ ফিল্টার — তালিকা, গণনা, প্রিন্ট আর PDF সবখানে একই নিয়ম
  const search = toEn(q.trim()).toLowerCase();
  const matches = (r) =>
    !search ||
    String(r.name || "").toLowerCase().includes(search) ||
    String(r.member_code || "").toLowerCase().includes(search);
  const visible = useMemo(() => rows.filter(matches), [rows, search]);

  const setVal = (id, field, v) => {
    setValues((p) => ({ ...p, [id]: { ...p[id], [field]: clean(v) } }));
    setErrors((p) => ({ ...p, [id]: false }));
  };
  // desktop ও mobile দুটো লেআউটেই ইনপুট থাকে; যেটা স্ক্রিনে দেখা যাচ্ছে সেটাতে ফোকাস
  const focus = (id, field) => {
    const el = ["d", "m"].map((l) => inputs.current[`${l}-${id}-${field}`]).find((x) => x && x.offsetParent);
    el?.focus();
  };
  const nextId = (id) => {
    const i = visible.findIndex((r) => r.member_id === id);
    return visible[i + 1]?.member_id;
  };

  async function submit(row) {
    const id = row.member_id;
    if (busy[id] || readonly) return;
    const v = values[id] || { inst: "", sav: "" };
    // দুটো ঘরই খালি হলে ভুল করে সাবমিট আটকাও; টাকা না দিলে 0 লিখতে হবে
    if (v.inst === "" && v.sav === "") {
      setErrors((p) => ({ ...p, [id]: true }));
      setToast({ ok: false, text: `${row.name}-এর কিস্তি বা সঞ্চয় লিখুন (টাকা না দিলে 0 লিখুন)` });
      focus(id, "inst");
      return;
    }
    const installment_amount = Number(v.inst || 0);
    const savings_amount = Number(v.sav || 0);
    const after = nextId(id);
    setBusy((p) => ({ ...p, [id]: true }));
    try {
      await api.submitRow(day.id, { member_id: id, installment_amount, savings_amount });
      setLeaving((p) => ({ ...p, [id]: true }));
      setSubmitted((p) => ({
        count: p.count + 1,
        installment: p.installment + installment_amount,
        savings: p.savings + savings_amount,
      }));
      setToast({ ok: true, text: `${row.name}-এর রেকর্ড খসড়ায় জমা হয়েছে` });
      setTimeout(() => {
        setRows((p) => p.filter((r) => r.member_id !== id));
        if (after) focus(after, "inst");
      }, 250);
    } catch (e) {
      setErrors((p) => ({ ...p, [id]: true }));
      setToast({ ok: false, text: e.message || "সাবমিট করা যায়নি, আবার চেষ্টা করুন" });
    } finally {
      setBusy((p) => ({ ...p, [id]: false }));
    }
  }

  async function doPrint() {
    if (printing) return;
    setPrinting(true);
    try {
      const sheet = await api.getPrintSheet(date);
      const data = search ? { ...sheet, rows: sheet.rows.filter(matches) } : sheet;
      if (!data.rows.length) throw new Error("ফিল্টারে কোনো সদস্য নেই");
      setPrintMenu(null);
      await printSheet(data, { filter: printFilter, printedBy: user?.name || "" });
    } catch (e) {
      setToast({ ok: false, text: e.message || "শিট তৈরি করা যায়নি" });
    } finally {
      setPrinting(false);
    }
  }
  // প্রিন্ট বাটন → কোন তালিকা প্রিন্ট হবে বেছে নেওয়ার মেনু
  const printBtn = (layout, cls, menuCls) => (
    <div className="relative">
      <button type="button" onClick={() => setPrintMenu((m) => (m === layout ? null : layout))}
        aria-expanded={printMenu === layout} className={`${S.btnSecondary} ${cls}`}>
        <Printer className="h-4 w-4" />প্রিন্ট<ChevronDown className="h-3.5 w-3.5" />
      </button>
      {printMenu === layout && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setPrintMenu(null)} />
          <div className={`absolute z-40 mt-2 w-[270px] rounded-xl border border-[#E5DFD2] bg-white p-2 shadow-[0_14px_36px_rgba(0,0,0,.14)] ${menuCls}`}>
            <div className="px-2 pb-1.5 pt-1 text-[12px] font-semibold text-[#86918B]">কাদের তালিকা প্রিন্ট হবে?</div>
            {PRINT_FILTERS.map((f) => (
              <label key={f.key}
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-2 ${printFilter === f.key ? "bg-[#F1F6F3]" : "hover:bg-[#FBF9F4]"}`}>
                <input type="radio" name={`print-filter-${layout}`} value={f.key} checked={printFilter === f.key}
                  onChange={() => setPrintFilter(f.key)} className="mt-1 accent-[#173F31]" />
                <span>
                  <span className="block text-[13.5px] font-semibold text-[#1B2420]">{f.label}</span>
                  <span className="block text-[11.5px] text-[#86918B]">{f.hint}</span>
                </span>
              </label>
            ))}
            <button type="button" onClick={doPrint} disabled={printing} className={`${S.btnPrimary} mt-1.5 h-10 w-full`}>
              {printing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}প্রিন্ট করুন
            </button>
            <div className="px-1 pt-1.5 text-center text-[11px] text-[#86918B]">PDF চাইলে প্রিন্ট ডায়ালগে “Save as PDF” বেছে নিন</div>
          </div>
        </>
      )}
    </div>
  );

  const onKey = (e, row, field) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (field === "inst") focus(row.member_id, "sav");
    else submit(row);
  };

  const pendingExpected = rows.reduce((s, r) => s + Number(r.expected_installment || 0), 0);
  const total = submitted.installment + submitted.savings;
  const totalMembers = rows.length + submitted.count;

  // ---- shared pieces (props for the top-level NumInput / SubmitBtn components) ----
  const inputProps = (row, field, layout) => ({
    inputRef: (el) => (inputs.current[`${layout}-${row.member_id}-${field}`] = el),
    value: toBnInput(values[row.member_id]?.[field] ?? ""),
    disabled: readonly || !!busy[row.member_id],
    error: !!errors[row.member_id],
    label: field === "inst" ? "কিস্তি জমা" : "সঞ্চয় জমা",
    onChange: (v) => setVal(row.member_id, field, v),
    onKeyDown: (e) => onKey(e, row, field),
  });
  const btnProps = (row) => ({
    busy: !!busy[row.member_id], disabled: readonly || !!busy[row.member_id], onClick: () => submit(row),
  });
  const paidProps = (r) => ({
    row: r,
    todayInst: Number(values[r.member_id]?.inst || 0),
    todaySav: Number(values[r.member_id]?.sav || 0),
    onOpen: () => setLedgerOf(r),
  });

  return (
    <div className="min-h-full bg-[#F6F3EC] font-['Hind_Siliguri',sans-serif] text-[14px] text-[#1B2420]">
      {/* ---------- mobile app bar ---------- */}
      <div className="md:hidden sticky top-0 z-20 flex items-center gap-3 bg-[#173F31] px-4 py-3 text-white">
        <Menu className="h-6 w-6" />
        <div className="min-w-0">
          <div className="font-bold leading-tight">দৈনিক কালেকশন</div>
          <div className="text-[11.5px] text-[#BFD0C6]">
            {bnDate(date).split(",").slice(0, 2).join(",")} · বাকি {bn(rows.length)} জন
          </div>
        </div>
      </div>

      <div className="px-4 pb-44 pt-3 md:px-7 md:pb-8 md:pt-6">
        {/* ---------- print (mobile) ---------- */}
        <div className="mb-3 md:hidden">{printBtn("m", "h-10 w-full", "left-0 right-0 w-auto")}</div>
        {/* ---------- header (desktop) ---------- */}
        <div className="mb-5 hidden items-end gap-4 md:flex">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-['Noto_Serif_Bengali',serif] text-[24px] font-bold">দৈনিক কালেকশন</h1>
              <StatusChip confirmed={readonly} />
            </div>
            <p className="mt-0.5 text-[13.5px] text-[#4E5A54]">
              {bnDate(date)} · প্রতিটি সদস্যের টাকা লিখে “সাবমিট” চাপুন, রেকর্ড খসড়া তালিকায় চলে যাবে
            </p>
            <p className="mt-0.5 text-[12px] text-[#86918B]">
              এই শিটের সময়: {businessWindowLabel(date, today.cutoff_hour)}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {printBtn("d", "h-[38px] px-3", "right-0")}
            <label className={`${S.btnSecondary} h-[38px] px-3`}>
              <CalendarDays className="h-4 w-4" />
              <input type="date" value={date} max={today.date} onChange={(e) => setDate(e.target.value)}
                className="bg-transparent outline-none" />
            </label>
            <a href={DRAFT_MENU_PATH} className={`${S.btnSecondary} h-[38px] px-4`}>
              <FileText className="h-4 w-4" />খসড়া রেকর্ড ({bn(submitted.count)})
            </a>
            {isAdmin && (
              <button type="button" onClick={goToFinalSubmit} disabled={readonly} className={`${S.btnPrimary} h-[38px] px-4`}>
                <Check className="h-4 w-4" />দিন শেষে ফাইনাল সাবমিট
              </button>
            )}
          </div>
        </div>

        {/* ---------- summary cards (desktop) ---------- */}
        <div className="mb-4 hidden grid-cols-3 gap-4 md:grid">
          <Kpi label="আজকের কিস্তি জমা (সাবমিট হওয়া)" value={taka(submitted.installment)}
            hint={`বাকি ${bn(rows.length)} জনের নির্ধারিত ${taka(pendingExpected)}`} />
          <Kpi label="আজকের সঞ্চয় জমা" value={taka(submitted.savings)}
            hint={`${bn(totalMembers)} জনের মধ্যে ${bn(submitted.count)} জন সাবমিট হয়েছে`} />
          <Kpi label="আজকের সর্বমোট" value={taka(total)} hint="ফাইনাল সাবমিট করলে SMS জমা হবে" accent />
        </div>

        {/* ---------- toolbar ---------- */}
        <div className="mb-3 flex flex-wrap items-center gap-3 md:mb-0 md:rounded-t-xl md:border md:border-b-0 md:border-[#E5DFD2] md:bg-white md:px-4 md:py-3.5">
          <div className="relative w-full md:w-[260px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86918B]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="সদস্য খুঁজুন…"
              className="h-10 w-full rounded-lg border border-[#DCD5C6] bg-white pl-9 pr-3 outline-none focus:border-[#2C6E55] focus:ring-[3px] focus:ring-[#2C6E55]/15 md:h-9" />
          </div>
          <span className="text-[13.5px] text-[#4E5A54]">
            {search ? (
              <>খুঁজে পাওয়া গেছে <b className="text-[#1B2420]">{bn(visible.length)} জন</b> (বাকি মোট {bn(rows.length)} জন)</>
            ) : (
              <>বাকি আছেন <b className="text-[#1B2420]">{bn(rows.length)} জন</b></>
            )}
          </span>
          <a href={DRAFT_MENU_PATH} className="ml-auto text-[13px] font-semibold text-[#2C6E55] md:hidden">
            খসড়া রেকর্ড ({bn(submitted.count)}) →
          </a>
          <span className="ml-auto hidden text-[12.5px] text-[#86918B] md:inline">Enter চাপলে পরের ঘরে যাবে</span>
        </div>

        {loading ? (
          <Empty text="লোড হচ্ছে…" />
        ) : loadError ? (
          <Empty text={loadError} error />
        ) : rows.length === 0 ? (
          <Empty text={isAdmin
            ? "আজকের সব সদস্যের রেকর্ড সাবমিট হয়ে গেছে। “খসড়া রেকর্ড” থেকে দিন শেষে ফাইনাল সাবমিট করুন।"
            : "আপনার সব সদস্যের রেকর্ড সাবমিট হয়ে গেছে। অ্যাডমিন যাচাই করে দিন শেষে ফাইনাল সাবমিট করবেন।"} />
        ) : (
          <>
            {/* ---------- desktop table ---------- */}
            <div className="hidden overflow-hidden rounded-b-xl border border-[#E5DFD2] bg-white md:block">
              <table className="w-full table-fixed border-collapse">
                <colgroup>
                  <col className="w-[56px]" /><col /><col className="w-[120px]" /><col className="w-[124px]" />
                  <col className="w-[124px]" /><col className="w-[220px]" /><col className="w-[128px]" />
                </colgroup>
                <thead>
                  <tr className="bg-[#FBF9F4] text-[12.5px] font-semibold text-[#4E5A54]">
                    <Th>ক্রম</Th><Th>সদস্য</Th><Th right>নির্ধারিত কিস্তি</Th><Th right>কিস্তি জমা</Th>
                    <Th right>সঞ্চয় জমা</Th><Th>ঋণ বাকি / মোট সঞ্চয়</Th><Th />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r, i) => (
                    <tr key={r.member_id}
                      className={`border-b border-[#EFEAE0] transition-opacity duration-200 last:border-0 focus-within:bg-[#FAFCFA] ${leaving[r.member_id] ? "opacity-0" : ""}`}>
                      <td className="border-r-2 border-[#B2452E]/35 px-3 py-2.5 text-[#86918B]">{bn(i + 1)}</td>
                      <td className="px-3 py-2.5">
                        <div className="truncate font-semibold">{r.name}</div>
                        <div className="font-['JetBrains_Mono',monospace] text-[12px] text-[#86918B]">{r.member_code}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#4E5A54]">{taka(r.expected_installment)}</td>
                      <td className="px-3 py-2.5"><NumInput {...inputProps(r, "inst", "d")} className="ml-auto block h-[38px] w-[96px] px-3 text-[15px]" /></td>
                      <td className="px-3 py-2.5"><NumInput {...inputProps(r, "sav", "d")} className="ml-auto block h-[38px] w-[96px] px-3 text-[15px]" /></td>
                      <td className="px-3 py-2"><PaidCard {...paidProps(r)} /></td>
                      <td className="px-3 py-2.5 text-right"><SubmitBtn {...btnProps(r)} className="h-[34px] px-3.5" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-[#EFEAE0] px-4 py-2.5 text-[12px] text-[#86918B]">
                হিসাব = ফাইনাল সাবমিট হওয়া দিনগুলোর মোট + এখন যা লিখছেন: কিস্তি লিখলে ঋণ বাকি কমবে, সঞ্চয় লিখলে মোট সঞ্চয় বাড়বে। কার্ডে ক্লিক করলে লেজার খুলবে।
                সাবমিট করা রেকর্ড “খসড়া রেকর্ড” মেনুতে দেখা যাবে, সেখান থেকে দিন শেষে ফাইনাল সাবমিট হবে।
              </div>
            </div>

            {/* ---------- mobile cards ---------- */}
            <div className="space-y-2.5 md:hidden">
              {visible.map((r, i) => (
                <div key={r.member_id}
                  className={`${S.card} p-3.5 transition-opacity duration-200 focus-within:border-[1.5px] focus-within:border-[#2C6E55] focus-within:shadow-[0_8px_22px_rgba(23,63,49,.10)] ${leaving[r.member_id] ? "opacity-0" : ""}`}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0">
                      <div className="truncate">
                        <span className="mr-1.5 text-[12px] text-[#86918B]">{bn(i + 1)}.</span>
                        <b className="text-[15.5px]">{r.name}</b>
                      </div>
                      <div className="ml-5 font-['JetBrains_Mono',monospace] text-[12px] text-[#86918B]">{r.member_code}</div>
                    </div>
                    <div className="ml-auto shrink-0 text-right text-[12px] text-[#86918B]">
                      নির্ধারিত কিস্তি<br /><b className="text-[14px] text-[#1B2420]">{taka(r.expected_installment)}</b>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    <label className="text-[12.5px] font-semibold text-[#4E5A54]">কিস্তি জমা
                      <NumInput {...inputProps(r, "inst", "m")} className="mt-1 h-[46px] px-3 text-[18px]" /></label>
                    <label className="text-[12.5px] font-semibold text-[#4E5A54]">সঞ্চয় জমা
                      <NumInput {...inputProps(r, "sav", "m")} className="mt-1 h-[46px] px-3 text-[18px]" /></label>
                  </div>
                  <PaidCard {...paidProps(r)} className="mt-2.5" />
                  <SubmitBtn {...btnProps(r)} className="mt-3 h-11 w-full" />
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* ---------- mobile sticky bottom bar ---------- */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E5DFD2] bg-white px-4 pb-5 pt-3 shadow-[0_-10px_30px_rgba(0,0,0,.06)] md:hidden">
        <div className="mb-1 text-[11.5px] text-[#86918B]">সাবমিট হওয়া {bn(submitted.count)} জনের মোট</div>
        <div className="mb-2.5 flex items-baseline gap-3.5 text-[12.5px] text-[#4E5A54]">
          <span>কিস্তি <b className="text-[15px] text-[#1B2420]">{taka(submitted.installment)}</b></span>
          <span>সঞ্চয় <b className="text-[15px] text-[#1B2420]">{taka(submitted.savings)}</b></span>
          <span className="ml-auto">মোট <b className="text-[17px] text-[#173F31]">{taka(total)}</b></span>
        </div>
        {isAdmin ? (
          <button type="button" onClick={goToFinalSubmit} disabled={readonly} className={`${S.btnPrimary} h-12 w-full text-[15px]`}>
            <Check className="h-4 w-4" />দিন শেষে ফাইনাল সাবমিট
          </button>
        ) : (
          <div className="rounded-lg bg-[#FBF0D9] py-2.5 text-center text-[13.5px] font-semibold text-[#7A5208]">
            সাবমিট করা রেকর্ড আর বদলানো যাবে না · অ্যাডমিন দিন শেষে ফাইনাল সাবমিট করবেন
          </div>
        )}
      </div>

      {ledgerOf && <MemberLedgerModal member={ledgerOf} onClose={() => setLedgerOf(null)} />}

      {/* ---------- toast ---------- */}
      {toast && (
        <div role="status"
          className={`fixed left-1/2 top-4 z-50 flex -translate-x-1/2 items-center gap-2 rounded-[10px] px-4 py-2.5 text-[13.5px] text-white shadow-[0_10px_30px_rgba(0,0,0,.2)] ${toast.ok ? "bg-[#1B2420]" : "bg-[#B2452E]"}`}>
          <span className={toast.ok ? "text-[#7FD3A2]" : ""}>{toast.ok ? "✓" : "!"}</span>{toast.text}
        </div>
      )}
    </div>
  );
}

/* --------------------------- small parts -------------------------- */
// পেজের বাইরে রাখা হয়েছে, যাতে টাইপ করার সময় ইনপুট নতুন করে তৈরি না হয় (ফোকাস না হারায়)
function NumInput({ inputRef, value, disabled, error, label, onChange, onKeyDown, className = "" }) {
  return (
    <input
      ref={inputRef}
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => e.target.select()}
      onKeyDown={onKeyDown}
      className={`${S.input} ${error ? S.inputErr : ""} ${className}`}
    />
  );
}
function SubmitBtn({ busy, disabled, onClick, className = "" }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`${S.btnPrimary} ${className}`}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
      সাবমিট
    </button>
  );
}
// আজকের লেখা টাকা ধরে হিসাব: ঋণ থাকলে বাকি ঋণ (ঋণ − কিস্তি), না থাকলে মোট কিস্তি; সঞ্চয় আগের সাথে যোগ। ক্লিক করলে লেজার
function PaidCard({ row, todayInst, todaySav, onOpen, className = "" }) {
  const hasLoan = row.loan_amount > 0;
  const dueBefore = row.loan_amount - row.total_installment;
  const due = dueBefore - todayInst;
  return (
    <button type="button" onClick={onOpen} title="লেজার দেখুন"
      className={`grid w-full grid-cols-2 gap-2 rounded-lg border border-[#E5DFD2] bg-[#FBF9F4] px-2.5 py-1.5 text-left transition hover:border-[#2C6E55] hover:bg-[#F1F6F3] ${className}`}>
      {hasLoan ? (
        <Figure label="ঋণ বাকি" value={Math.max(due, 0)}
          change={todayInst > 0 && (due < 0 ? `${taka(-due)} বেশি` : `${taka(dueBefore)} − ${bn(todayInst)}`)}
          warn={due < 0} />
      ) : (
        <Figure label="মোট কিস্তি" value={row.total_installment + todayInst}
          change={todayInst > 0 && `${taka(row.total_installment)} + ${bn(todayInst)}`} />
      )}
      <Figure label="মোট সঞ্চয়" value={row.total_savings + todaySav}
        change={todaySav > 0 && `${taka(row.total_savings)} + ${bn(todaySav)}`} />
    </button>
  );
}
function Figure({ label, value, change, warn }) {
  return (
    <span className="text-[11.5px] leading-tight text-[#4E5A54]">{label}
      <b className="block text-[13.5px] tabular-nums text-[#1B2420]">{taka(value)}</b>
      {change && <span className={`block text-[11px] tabular-nums ${warn ? "text-[#B2452E]" : "text-[#2C6E55]"}`}>{change}</span>}
    </span>
  );
}
function toBnInput(v) {
  if (v === undefined || v === null || v === "") return "";
  return String(v).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
}
function Th({ children, right }) {
  return (
    <th className={`border-b border-[#E5DFD2] px-3 py-3 font-semibold ${right ? "text-right" : "text-left"}`}>
      {children}
    </th>
  );
}
function Kpi({ label, value, hint, accent }) {
  return (
    <div className={`rounded-xl border px-[18px] py-4 ${accent ? "border-[#EDD7A6] bg-[#FBF0D9]" : "border-[#E5DFD2] bg-white"}`}>
      <div className={`text-[12.5px] ${accent ? "text-[#7A5208]" : "text-[#4E5A54]"}`}>{label}</div>
      <div className="mt-1 text-[24px] font-bold tabular-nums tracking-[-.3px]">{value}</div>
      <div className={`mt-0.5 text-[12px] ${accent ? "text-[#946207]" : "text-[#86918B]"}`}>{hint}</div>
    </div>
  );
}
function StatusChip({ confirmed }) {
  return (
    <span className={`inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ${confirmed ? "bg-[#E2F1E7] text-[#2D7A4E]" : "bg-[#FBF0D9] text-[#946207]"}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />{confirmed ? "নিশ্চিত" : "খসড়া"}
    </span>
  );
}
function Empty({ text, error }) {
  return (
    <div className={`rounded-xl border bg-white px-6 py-12 text-center text-[14px] md:rounded-t-none ${error ? "border-[#EBC8BE] text-[#B2452E]" : "border-[#E5DFD2] text-[#4E5A54]"}`}>
      {text}
    </div>
  );
}

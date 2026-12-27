import React, { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "../context/AuthContext";
import ConfirmDayModal from "../components/ConfirmDayModal";
import CollectionHistoryModal from "../components/CollectionHistoryModal";
import { useBusinessDate, businessWindowLabel, collectedAtLabel } from "../lib/businessDay";
import {
  Check,
  CalendarDays,
  Search,
  Loader2,
  Printer,
  History,
  ArrowLeft,
  User,
  Save,
  RotateCw,
  AlertCircle,
  Menu,
} from "lucide-react";

/* ---------------------------- helpers ----------------------------- */
const bnNum = new Intl.NumberFormat("bn-BD-u-nu-latn");
const taka = (n) => "৳ " + bnNum.format(Number(n) || 0);
const bn = (n) => bnNum.format(Number(n) || 0);
const toEn = (s) => String(s).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
const clean = (s) => toEn(s).replace(/[^0-9]/g, "");
const bnDate = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString("bn-BD-u-nu-latn", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/* ---------------------------- styles ------------------------------ */
const S = {
  btnPrimary:
    "inline-flex items-center justify-center gap-2 rounded-lg bg-[#173F31] text-white font-semibold text-[13.5px] hover:bg-[#1F5541] disabled:opacity-60 disabled:cursor-not-allowed transition shadow-xs",
  btnSecondary:
    "inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5DFD2] bg-white text-[#1B2420] font-semibold text-[13.5px] hover:bg-[#FBF9F4] transition",
  input:
    "w-full rounded-lg border border-[#DCD5C6] bg-white text-right font-semibold tabular-nums text-[#1B2420] outline-none focus:border-[#2C6E55] focus:ring-[3px] focus:ring-[#2C6E55]/15 transition",
  card: "rounded-xl border border-[#E5DFD2] bg-white",
};

export default function DraftsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const [date, setDate, today] = useBusinessDate(); // বিকাল ৩টায় দিন বদলায়
  const [dayData, setDayData] = useState(null);
  const [items, setItems] = useState([]);
  const [values, setValues] = useState({}); // { [member_id]: { inst, sav } }
  const [savingId, setSavingId] = useState(null);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState(null);

  // Collectors filter for Admin
  const [collectors, setCollectors] = useState([]);
  const [selectedCollector, setSelectedCollector] = useState("");

  // Modals
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);

  // Fetch collectors list for admin
  useEffect(() => {
    if (!isAdmin) return;
    api
      .get("/users/collectors")
      .then((res) => setCollectors(res.data.collectors || []))
      .catch((err) => console.error("Failed to load collectors", err));
  }, [isAdmin]);

  // Fetch day data
  const loadDayData = async (targetDate, collectorId = selectedCollector) => {
    setLoading(true);
    setLoadError("");
    try {
      const url = collectorId
        ? `/days/${targetDate}?collector_id=${collectorId}&filter_by=collected`
        : `/days/${targetDate}`;
      const res = await api.get(url);
      setDayData(res.data);

      const allCols = res.data.collections || [];
      const isConfirmed = res.data.day?.status === "confirmed";

      // Filter: only collected records (draft or submitted if day is confirmed)
      const draftList = allCols.filter(
        (c) => c.is_collected && (c.status === "draft" || isConfirmed)
      );
      setItems(draftList);

      // Populate input values
      const valMap = {};
      draftList.forEach((c) => {
        valMap[c.member_id] = {
          inst: String(c.kisti_amount ?? 0),
          sav: String(c.savings_amount ?? 0),
        };
      });
      setValues(valMap);
    } catch (err) {
      setLoadError(err.response?.data?.error?.message || "খসড়া ডাটা লোড করা যায়নি");
      setItems([]);
      setDayData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDayData(date, selectedCollector);
  }, [date, selectedCollector]);

  // Toast timer
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const isConfirmed = dayData?.day?.status === "confirmed";
  // Collectors can only view drafts; editing and final submit are admin-only
  const readonly = isConfirmed || !isAdmin;

  // Filter items by search query
  const visible = useMemo(() => {
    const s = toEn(q.trim()).toLowerCase();
    if (!s) return items;
    return items.filter(
      (r) =>
        (r.member_name || "").toLowerCase().includes(s) ||
        (r.member_code || "").toLowerCase().includes(s) ||
        (r.collector_name || "").toLowerCase().includes(s)
    );
  }, [items, q]);

  // Input change handler
  const setVal = (id, field, v) => {
    setValues((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        [field]: clean(v),
      },
    }));
  };

  // Save / Update single record
  const handleSaveRow = async (item) => {
    if (readonly || savingId === item.member_id) return;
    const id = item.member_id;
    const v = values[id] || { inst: "0", sav: "0" };
    const kisti = Number(v.inst || 0);
    const savings = Number(v.sav || 0);
    const amount = kisti + savings;

    if (kisti === Number(item.kisti_amount || 0) && savings === Number(item.savings_amount || 0)) {
      setToast({ ok: false, text: "কোনো পরিবর্তন করা হয়নি" });
      return;
    }
    // পুরোনো রেকর্ড থেকে যাবে; নতুন ভার্সনে কারণ সংরক্ষিত হবে
    const reason = window.prompt(
      `${item.member_name}: কিস্তি ${taka(item.kisti_amount)} → ${taka(kisti)}, সঞ্চয় ${taka(item.savings_amount)} → ${taka(savings)}\n\nপরিবর্তনের কারণ লিখুন:`
    );
    if (reason === null) return;
    if (!reason.trim()) {
      setToast({ ok: false, text: "পরিবর্তনের কারণ লেখা বাধ্যতামূলক" });
      return;
    }

    setSavingId(id);
    try {
      const res = await api.post(`/days/${dayData.day.id}/collect-single`, {
        member_id: id,
        kisti_amount: kisti,
        savings_amount: savings,
        amount,
        reason: reason.trim(),
      });

      // Update state locally
      setItems((prev) =>
        prev.map((c) =>
          c.member_id === id
            ? {
                ...c,
                kisti_amount: kisti,
                savings_amount: savings,
                amount,
                status: "draft",
              }
            : c
        )
      );

      setToast({
        ok: true,
        text: `${item.member_name}-এর রেকর্ড সফলভাবে আপডেট হয়েছে`,
      });
    } catch (err) {
      setToast({
        ok: false,
        text: err.response?.data?.error?.message || "সংরক্ষণ করা যায়নি, আবার চেষ্টা করুন",
      });
    } finally {
      setSavingId(null);
    }
  };

  // Confirm day handler
  const handleConfirmDay = async () => {
    if (!dayData?.day?.id) return;
    const res = await api.post(`/days/${dayData.day.id}/confirm`);
    setToast({
      ok: true,
      text: res.data.message || "দিন সফলভাবে নিশ্চিত করা হয়েছে। SMS পাঠান পাতা থেকে SMS পাঠান।",
    });
    await loadDayData(date, selectedCollector);
  };

  // Re-open confirmed day (Admin only)
  const handleReopenDay = async () => {
    if (!isAdmin || !dayData?.day?.id) return;
    if (!window.confirm("আপনি কি নিশ্চিত যে এই কালেকশন শিটটি পুনরায় খসড়া (ড্রাফট) করতে চান?")) {
      return;
    }
    try {
      const res = await api.post(`/days/${dayData.day.id}/reopen`);
      setToast({
        ok: true,
        text: res.data.message || "কালেকশন শিট পুনরায় খসড়া করা হয়েছে।",
      });
      await loadDayData(date, selectedCollector);
    } catch (err) {
      setToast({
        ok: false,
        text: err.response?.data?.error?.message || "শিট খসড়া করতে ব্যর্থ হয়েছে।",
      });
    }
  };

  // Calculate live sums from inputs
  const totals = useMemo(() => {
    let kistiSum = 0;
    let savingsSum = 0;
    items.forEach((item) => {
      const v = values[item.member_id] || {
        inst: item.kisti_amount ?? 0,
        sav: item.savings_amount ?? 0,
      };
      kistiSum += Number(v.inst || 0);
      savingsSum += Number(v.sav || 0);
    });
    return {
      count: items.length,
      installment: kistiSum,
      savings: savingsSum,
      total: kistiSum + savingsSum,
    };
  }, [items, values]);

  return (
    <div className="min-h-full bg-[#F6F3EC] font-['Hind_Siliguri',sans-serif] text-[14px] text-[#1B2420]">
      {/* ---------- Modals ---------- */}
      <ConfirmDayModal
        isOpen={confirmModalOpen}
        onClose={() => setConfirmModalOpen(false)}
        onConfirm={handleConfirmDay}
        day={dayData?.day}
        totals={dayData?.totals}
        collections={dayData?.collections || []}
      />

      <CollectionHistoryModal
        isOpen={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        dayId={dayData?.day?.id}
        member={selectedMember}
      />

      {/* ---------- Mobile Top Bar ---------- */}
      <div className="md:hidden sticky top-0 z-20 flex items-center justify-between bg-[#173F31] px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <Link to="/collections" className="text-white hover:text-[#BFD0C6] p-1">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="font-bold leading-tight">খসড়া রেকর্ড তালিকা</div>
            <div className="text-[11.5px] text-[#BFD0C6]">
              {bnDate(date).split(",").slice(0, 2).join(",")} · {bn(items.length)} জন সংরক্ষিত
            </div>
          </div>
        </div>
        <StatusChip confirmed={isConfirmed} />
      </div>

      <div className="px-4 pb-44 pt-3 md:px-7 md:pb-8 md:pt-6">
        {/* ---------- Header (Desktop) ---------- */}
        <div className="mb-5 hidden items-end gap-4 md:flex">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="text-[26px] font-bold tracking-tight text-[#173F31]">
                খসড়া কালেকশন রেকর্ড
              </h1>
              <StatusChip confirmed={isConfirmed} />
            </div>
            <p className="mt-0.5 text-[13.5px] text-[#4E5A54]">
              {bnDate(date)} · দিন শেষে ফাইনাল সাবমিটের আগে সংরক্ষিত খসড়া রেকর্ড পর্যালোচনা ও সংশোধন করুন
            </p>
            <p className="mt-0.5 text-[12px] text-[#86918B]">
              এই শিটের সময়: {businessWindowLabel(date, today.cutoff_hour)}
            </p>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {/* Date Selector */}
            <label className={`${S.btnSecondary} h-[38px] px-3`}>
              <CalendarDays className="h-4 w-4 text-[#4E5A54]" />
              <input
                type="date"
                value={date}
                max={today.date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-transparent outline-none"
              />
            </label>

            {/* Back to Daily Sheet */}
            <Link to="/collections" className={`${S.btnSecondary} h-[38px] px-3.5`}>
              <ArrowLeft className="h-4 w-4" />
              <span>কালেকশন শিট</span>
            </Link>

            {/* Print button */}
            <button
              type="button"
              onClick={() => window.print()}
              className={`${S.btnSecondary} h-[38px] px-3`}
              title="প্রিন্ট করুন"
            >
              <Printer className="h-4 w-4 text-[#4E5A54]" />
              <span>প্রিন্ট</span>
            </button>

            {/* Reopen Day Button (Admin only if confirmed) */}
            {isConfirmed && isAdmin && (
              <button
                type="button"
                onClick={handleReopenDay}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#D8961C] bg-[#FBF0D9] text-[#7A5208] font-semibold text-[13px] h-[38px] px-3.5 hover:bg-[#F6E3B8] transition"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>পুনরায় খসড়া করুন</span>
              </button>
            )}

            {/* Final Submit Button (Admin only) */}
            {!isConfirmed && isAdmin && (
              <button
                type="button"
                onClick={() => setConfirmModalOpen(true)}
                disabled={items.length === 0}
                className={`${S.btnPrimary} h-[38px] px-4`}
              >
                <Check className="h-4 w-4" />
                <span>দিন শেষে ফাইনাল সাবমিট</span>
              </button>
            )}
          </div>
        </div>

        {/* ---------- KPI Summary Cards (Desktop) ---------- */}
        <div className="mb-4 hidden grid-cols-3 gap-4 md:grid">
          <Kpi
            label="আজকের মোট খসড়া আদায়"
            value={taka(totals.total)}
            hint={`মোট ${bn(totals.count)} জন সদস্যের রেকর্ড সংরক্ষিত`}
            accent
          />
          <Kpi
            label="খসড়া কিস্তি জমা"
            value={taka(totals.installment)}
            hint="আজকের কিস্তির সমষ্টি"
          />
          <Kpi
            label="খসড়া সঞ্চয় জমা"
            value={taka(totals.savings)}
            hint="আজকের সঞ্চয়ের সমষ্টি"
          />
        </div>

        {/* ---------- Toolbar ---------- */}
        <div className="mb-3 flex flex-wrap items-center gap-3 md:mb-0 md:rounded-t-xl md:border md:border-b-0 md:border-[#E5DFD2] md:bg-white md:px-4 md:py-3.5">
          <div className="relative w-full md:w-[260px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#86918B]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="সদস্য বা সংগ্রাহক খুঁজুন…"
              className="h-10 w-full rounded-lg border border-[#DCD5C6] bg-white pl-9 pr-3 outline-none focus:border-[#2C6E55] focus:ring-[3px] focus:ring-[#2C6E55]/15 md:h-9"
            />
          </div>

          <span className="text-[13.5px] text-[#4E5A54]">
            খসড়া সংরক্ষিত <b className="text-[#1B2420]">{bn(items.length)} জন</b>
          </span>

          {/* Admin Collector Filter */}
          {isAdmin && collectors.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] text-[#86918B]">সংগ্রাহক:</span>
              <select
                value={selectedCollector}
                onChange={(e) => setSelectedCollector(e.target.value)}
                className="h-9 rounded-lg border border-[#DCD5C6] bg-white px-2.5 text-[13px] text-[#1B2420] outline-none focus:border-[#2C6E55]"
              >
                <option value="">সকল মাঠকর্মী</option>
                {collectors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Link
            to="/collections"
            className="ml-auto text-[13px] font-semibold text-[#2C6E55] md:hidden flex items-center gap-1"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>কালেকশন শিট</span>
          </Link>
          <span className="ml-auto hidden text-[12.5px] text-[#86918B] md:inline">
            টাকা সংশোধন করে “আপডেট” চাপলে সাথে সাথে ডাটাবেজে আপডেট হবে
          </span>
        </div>

        {/* ---------- Content State ---------- */}
        {loading ? (
          <Empty text="খসড়া লোড হচ্ছে…" />
        ) : loadError ? (
          <Empty text={loadError} error />
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-[#E5DFD2] bg-white px-6 py-12 text-center text-[#4E5A54] md:rounded-t-none">
            <p className="text-[15px] font-semibold text-[#1B2420]">
              এই তারিখে কোনো খসড়া রেকর্ড পাওয়া যায়নি।
            </p>
            <p className="mt-1 text-[13px] text-[#86918B]">
              কালেকশন শিট থেকে সদস্যের টাকা লিখে "সাবমিট" চাপলে তা এখানে খসড়া হিসেবে জমা হবে।
            </p>
            <div className="mt-4">
              <Link to="/collections" className={`${S.btnPrimary} h-[38px] px-4`}>
                <ArrowLeft className="h-4 w-4" />
                <span>কালেকশন শিটে যান</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* ---------- Desktop Table ---------- */}
            <div className="hidden overflow-hidden rounded-b-xl border border-[#E5DFD2] bg-white md:block">
              <table className="w-full table-fixed border-collapse">
                <colgroup>
                  <col className="w-[54px]" />
                  <col className="w-[200px]" />
                  <col className="w-[140px]" />
                  <col className="w-[115px]" />
                  <col className="w-[115px]" />
                  <col className="w-[115px]" />
                  <col className="w-[95px]" />
                  <col className="w-[150px]" />
                </colgroup>
                <thead>
                  <tr className="bg-[#FBF9F4] text-[12.5px] font-semibold text-[#4E5A54]">
                    <Th>ক্রম</Th>
                    <Th>সদস্য</Th>
                    <Th>সংগ্রাহক</Th>
                    <Th right>কিস্তি জমা</Th>
                    <Th right>সঞ্চয় জমা</Th>
                    <Th right>আজকের মোট</Th>
                    <Th center>স্ট্যাটাস</Th>
                    <Th center>কার্যক্রম</Th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r, i) => {
                    const v = values[r.member_id] || {
                      inst: String(r.kisti_amount ?? 0),
                      sav: String(r.savings_amount ?? 0),
                    };
                    const curKisti = Number(v.inst || 0);
                    const curSavings = Number(v.sav || 0);
                    const rowTotal = curKisti + curSavings;
                    const isSavingThis = savingId === r.member_id;

                    return (
                      <tr
                        key={r.member_id}
                        className="border-b border-[#EFEAE0] transition-colors last:border-0 hover:bg-[#FAFCFA]"
                      >
                        {/* Serial */}
                        <td className="border-r border-[#EFEAE0] px-3 py-2.5 text-center text-[#86918B] font-mono">
                          {bn(i + 1)}
                        </td>

                        {/* Member */}
                        <td className="px-3 py-2.5">
                          <div className="truncate font-semibold text-[#1B2420]">
                            {r.member_name}
                          </div>
                          <div className="font-['JetBrains_Mono',monospace] text-[11.5px] text-[#86918B]">
                            {r.member_code} {r.area ? `· ${r.area}` : ""}
                          </div>
                        </td>

                        {/* Collector */}
                        <td className="px-3 py-2.5">
                          {r.collector_name ? (
                            <div className="truncate">
                              <span className="font-semibold text-[#1B2420] text-[12.5px] flex items-center gap-1">
                                <User className="h-3 w-3 text-[#2C6E55] shrink-0 inline" />
                                {r.collector_name}
                              </span>
                              {r.collector_id && (
                                <span className="text-[10.5px] font-mono text-[#86918B] block">
                                  ID: #{r.collector_id}
                                </span>
                              )}
                              {r.collected_at && (
                                <span className="text-[10.5px] text-[#86918B] block" title="জমা নেওয়ার আসল সময়">
                                  জমা: {collectedAtLabel(r.collected_at)}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11.5px] text-[#86918B] italic">
                              অপেক্ষমাণ
                            </span>
                          )}
                        </td>

                        {/* Installment input */}
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            disabled={readonly || isSavingThis}
                            value={toBnInput(v.inst)}
                            onChange={(e) => setVal(r.member_id, "inst", e.target.value)}
                            onFocus={(e) => e.target.select()}
                            className="h-[36px] w-full rounded-lg border border-[#DCD5C6] bg-white px-2.5 text-right font-semibold tabular-nums text-[#1B2420] outline-none focus:border-[#2C6E55] focus:ring-2 focus:ring-[#2C6E55]/15"
                          />
                        </td>

                        {/* Savings input */}
                        <td className="px-2.5 py-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            disabled={readonly || isSavingThis}
                            value={toBnInput(v.sav)}
                            onChange={(e) => setVal(r.member_id, "sav", e.target.value)}
                            onFocus={(e) => e.target.select()}
                            className="h-[36px] w-full rounded-lg border border-[#DCD5C6] bg-white px-2.5 text-right font-semibold tabular-nums text-[#1B2420] outline-none focus:border-[#2C6E55] focus:ring-2 focus:ring-[#2C6E55]/15"
                          />
                        </td>

                        {/* Row Total */}
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#173F31]">
                          {taka(rowTotal)}
                        </td>

                        {/* Status */}
                        <td className="px-2.5 py-2.5 text-center">
                          <span
                            className={`inline-flex h-[22px] items-center gap-1 rounded-full px-2 text-[11px] font-semibold ${
                              isConfirmed
                                ? "bg-[#E2F1E7] text-[#2D7A4E]"
                                : "bg-[#FBF0D9] text-[#946207]"
                            }`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {isConfirmed ? "জমা নিশ্চিত" : "খসড়া"}
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="px-3 py-2 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {!readonly && (
                              <button
                                type="button"
                                onClick={() => handleSaveRow(r)}
                                disabled={isSavingThis}
                                className="inline-flex items-center gap-1 h-[32px] px-2.5 rounded-lg bg-[#173F31] hover:bg-[#1F5541] text-white text-xs font-semibold disabled:opacity-50 transition"
                                title="টাকার পরিবর্তন আপডেট করুন"
                              >
                                {isSavingThis ? (
                                  <RotateCw className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Save className="h-3.5 w-3.5" />
                                )}
                                <span>আপডেট</span>
                              </button>
                            )}

                            {/* Audit history button */}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMember(r);
                                setHistoryModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 h-[32px] px-2 rounded-lg border border-[#E5DFD2] bg-white text-[#4E5A54] hover:bg-[#FBF9F4] text-xs font-semibold transition"
                              title="পরিবর্তন ইতিহাস দেখুন"
                            >
                              <History className="h-3.5 w-3.5 text-[#86918B]" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="border-t border-[#EFEAE0] px-4 py-2.5 text-[12px] text-[#86918B] flex items-center justify-between">
                <span>
                  খসড়া রেকর্ডের কোনো টাকা ভুল হলে তা সরাসরি পরিবর্তন করে “আপডেট” চাপুন।
                </span>
                <span>
                  মোট সংগৃহীত: <b>{taka(totals.total)}</b>
                </span>
              </div>
            </div>

            {/* ---------- Mobile Cards ---------- */}
            <div className="space-y-3 md:hidden">
              {visible.map((r, i) => {
                const v = values[r.member_id] || {
                  inst: String(r.kisti_amount ?? 0),
                  sav: String(r.savings_amount ?? 0),
                };
                const curKisti = Number(v.inst || 0);
                const curSavings = Number(v.sav || 0);
                const rowTotal = curKisti + curSavings;
                const isSavingThis = savingId === r.member_id;

                return (
                  <div key={r.member_id} className={`${S.card} p-3.5`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate">
                          <span className="mr-1.5 text-[12px] text-[#86918B]">
                            {bn(i + 1)}.
                          </span>
                          <b className="text-[15.5px]">{r.member_name}</b>
                        </div>
                        <div className="ml-5 font-['JetBrains_Mono',monospace] text-[12px] text-[#86918B]">
                          {r.member_code} {r.area ? `· ${r.area}` : ""}
                        </div>
                      </div>

                      <span
                        className={`inline-flex h-[20px] items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold shrink-0 ${
                          isConfirmed
                            ? "bg-[#E2F1E7] text-[#2D7A4E]"
                            : "bg-[#FBF0D9] text-[#946207]"
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {isConfirmed ? "জমা নিশ্চিত" : "খসড়া"}
                      </span>
                    </div>

                    {r.collector_name && (
                      <div className="mt-2 text-[11.5px] text-[#4E5A54] flex items-center gap-1">
                        <User className="h-3 w-3 text-[#2C6E55]" />
                        <span>
                          সংগ্রাহক: {r.collector_name}
                          {r.collected_at && ` · জমা: ${collectedAtLabel(r.collected_at)}`}
                        </span>
                      </div>
                    )}

                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <label className="text-[12.5px] font-semibold text-[#4E5A54]">
                        কিস্তি জমা
                        <input
                          type="text"
                          inputMode="numeric"
                          disabled={readonly || isSavingThis}
                          value={toBnInput(v.inst)}
                          onChange={(e) => setVal(r.member_id, "inst", e.target.value)}
                          onFocus={(e) => e.target.select()}
                          className="mt-1 h-[44px] w-full rounded-lg border border-[#DCD5C6] bg-white px-3 text-right font-semibold text-[17px] outline-none focus:border-[#2C6E55]"
                        />
                      </label>
                      <label className="text-[12.5px] font-semibold text-[#4E5A54]">
                        সঞ্চয় জমা
                        <input
                          type="text"
                          inputMode="numeric"
                          disabled={readonly || isSavingThis}
                          value={toBnInput(v.sav)}
                          onChange={(e) => setVal(r.member_id, "sav", e.target.value)}
                          onFocus={(e) => e.target.select()}
                          className="mt-1 h-[44px] w-full rounded-lg border border-[#DCD5C6] bg-white px-3 text-right font-semibold text-[17px] outline-none focus:border-[#2C6E55]"
                        />
                      </label>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between text-[13.5px] text-[#4E5A54] pt-2 border-t border-[#EFEAE0]">
                      <span>আজকের মোট জমা:</span>
                      <b className="text-[16px] text-[#173F31] font-bold">
                        {taka(rowTotal)}
                      </b>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      {!readonly && (
                        <button
                          type="button"
                          onClick={() => handleSaveRow(r)}
                          disabled={isSavingThis}
                          className={`${S.btnPrimary} h-10 flex-1 text-[13.5px]`}
                        >
                          {isSavingThis ? (
                            <RotateCw className="h-4 w-4 animate-spin" />
                          ) : (
                            <Save className="h-4 w-4" />
                          )}
                          <span>আপডেট</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMember(r);
                          setHistoryModalOpen(true);
                        }}
                        className={`${S.btnSecondary} h-10 px-3 text-[13px]`}
                      >
                        <History className="h-4 w-4 text-[#86918B]" />
                        <span>হিস্টোরি</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ---------- Mobile Sticky Bottom Bar ---------- */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#E5DFD2] bg-white px-4 pb-5 pt-3 shadow-[0_-10px_30px_rgba(0,0,0,.06)] md:hidden">
        <div className="mb-1 text-[11.5px] text-[#86918B]">
          খসড়া সংরক্ষিত {bn(totals.count)} জনের মোট
        </div>
        <div className="mb-2.5 flex items-baseline gap-3.5 text-[12.5px] text-[#4E5A54]">
          <span>
            কিস্তি <b className="text-[15px] text-[#1B2420]">{taka(totals.installment)}</b>
          </span>
          <span>
            সঞ্চয় <b className="text-[15px] text-[#1B2420]">{taka(totals.savings)}</b>
          </span>
          <span className="ml-auto">
            মোট <b className="text-[17px] text-[#173F31]">{taka(totals.total)}</b>
          </span>
        </div>

        {!isConfirmed && !isAdmin ? (
          <div className="rounded-lg bg-[#FBF0D9] text-[#7A5208] text-center font-semibold py-2.5 text-[13.5px]">
            অ্যাডমিন যাচাই করে দিনটি নিশ্চিত করবেন
          </div>
        ) : !isConfirmed ? (
          <button
            type="button"
            onClick={() => setConfirmModalOpen(true)}
            disabled={items.length === 0}
            className={`${S.btnPrimary} h-12 w-full text-[15px]`}
          >
            <Check className="h-4 w-4" />
            <span>দিন শেষে ফাইনাল সাবমিট</span>
          </button>
        ) : (
          <div className="rounded-lg bg-[#E2F1E7] text-[#2D7A4E] text-center font-bold py-2.5 text-[14px]">
            ✓ এই দিনের শিট নিশ্চিত করা হয়েছে
          </div>
        )}
      </div>

      {/* ---------- Toast ---------- */}
      {toast && (
        <div
          role="status"
          className={`fixed left-1/2 top-4 z-50 flex -translate-x-1/2 items-center gap-2 rounded-[10px] px-4 py-2.5 text-[13.5px] text-white shadow-[0_10px_30px_rgba(0,0,0,.2)] ${
            toast.ok ? "bg-[#1B2420]" : "bg-[#B2452E]"
          }`}
        >
          <span className={toast.ok ? "text-[#7FD3A2]" : ""}>
            {toast.ok ? "✓" : "!"}
          </span>
          {toast.text}
        </div>
      )}
    </div>
  );
}

/* --------------------------- small parts -------------------------- */
function toBnInput(v) {
  if (v === undefined || v === null || v === "") return "";
  return String(v).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
}

function Th({ children, right, center }) {
  return (
    <th
      className={`border-b border-[#E5DFD2] px-3 py-3 font-semibold ${
        right ? "text-right" : center ? "text-center" : "text-left"
      }`}
    >
      {children}
    </th>
  );
}

function Kpi({ label, value, hint, accent }) {
  return (
    <div
      className={`rounded-xl border px-[18px] py-4 ${
        accent ? "border-[#EDD7A6] bg-[#FBF0D9]" : "border-[#E5DFD2] bg-white"
      }`}
    >
      <div className={`text-[12.5px] ${accent ? "text-[#7A5208]" : "text-[#4E5A54]"}`}>
        {label}
      </div>
      <div className="mt-1 text-[24px] font-bold tabular-nums tracking-[-.3px] text-[#1B2420]">
        {value}
      </div>
      <div className={`mt-0.5 text-[12px] ${accent ? "text-[#946207]" : "text-[#86918B]"}`}>
        {hint}
      </div>
    </div>
  );
}

function StatusChip({ confirmed }) {
  return (
    <span
      className={`inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ${
        confirmed ? "bg-[#E2F1E7] text-[#2D7A4E]" : "bg-[#FBF0D9] text-[#946207]"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {confirmed ? "নিশ্চিত" : "খসড়া"}
    </span>
  );
}

function Empty({ text, error }) {
  return (
    <div
      className={`rounded-xl border bg-white px-6 py-12 text-center text-[14px] md:rounded-t-none ${
        error ? "border-[#EBC8BE] text-[#B2452E]" : "border-[#E5DFD2] text-[#4E5A54]"
      }`}
    >
      {text}
    </div>
  );
}

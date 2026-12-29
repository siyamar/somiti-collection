// MemberLedgerModal.jsx — কালেকশন পেজ থেকে সদস্যের লেজার (শুধু নিশ্চিত দিনের সর্বশেষ রেকর্ড, is_latest = 1)
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { X, Loader2, ExternalLink } from "lucide-react";
import client from "../api/client";

const bnNum = new Intl.NumberFormat("bn-BD-u-nu-latn");
const taka = (n) => "৳ " + bnNum.format(Number(n) || 0);
const bnDay = (d) =>
  new Date(d).toLocaleDateString("bn-BD-u-nu-latn", { day: "numeric", month: "short", year: "numeric" });

export default function MemberLedgerModal({ member, onClose }) {
  const [rows, setRows] = useState([]);
  const [adjust, setAdjust] = useState({ withdrawn: 0, loan: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!member) return;
    let alive = true;
    setLoading(true); setError("");
    client.get(`/members/${member.member_id}/transactions`)
      .then((res) => {
        if (!alive) return;
        setRows(res.data.transactions || []);
        setAdjust({ withdrawn: Number(res.data.savings_withdrawn) || 0, loan: Number(res.data.loan_adjusted) || 0 });
      })
      .catch((err) => alive && setError(err.response?.data?.error?.message || "লেজার আনা যায়নি"))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [member]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!member) return null;

  // সারিগুলো নতুন থেকে পুরোনো; প্রথম সারির running মান = এ পর্যন্ত মোট
  const latest = rows[0];
  // সঞ্চয় উত্তোলন বাদ, ঋণে সমন্বয় কিস্তিতে যোগ (সারির running মানে এগুলো নেই)
  const totalKisti = latest ? Number(latest.running_kisti) + adjust.loan : Number(member.total_installment ?? 0);
  const totalSavings = latest ? Number(latest.running_savings) - adjust.withdrawn : Number(member.total_savings ?? 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center md:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`${member.name}-এর লেজার`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white font-['Hind_Siliguri',sans-serif] text-[#1B2420] shadow-2xl md:max-w-2xl md:rounded-2xl"
      >
        {/* header */}
        <div className="flex items-start gap-3 border-b border-[#E5DFD2] px-5 py-4">
          <div className="min-w-0">
            <div className="font-['Noto_Serif_Bengali',serif] text-[18px] font-bold">{member.name}</div>
            <div className="font-['JetBrains_Mono',monospace] text-[12px] text-[#86918B]">{member.member_code} · লেজার</div>
          </div>
          <button type="button" onClick={onClose} aria-label="বন্ধ করুন"
            className="ml-auto rounded-lg p-1.5 text-[#86918B] hover:bg-[#F6F3EC] hover:text-[#1B2420]">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* summary */}
        <div className="grid grid-cols-3 gap-2.5 border-b border-[#E5DFD2] bg-[#FBF9F4] px-5 py-3.5">
          <Stat label="মোট কিস্তি" value={taka(totalKisti)} />
          <Stat label="মোট সঞ্চয়" value={taka(totalSavings)} />
          <Stat label="সর্বমোট" value={taka(totalKisti + totalSavings)} accent />
        </div>

        {Number(member.loan_amount) > 0 && (
          <div className="border-b border-[#E5DFD2] px-5 py-2.5 text-[13px] text-[#4E5A54]">
            মোট ঋণ <b className="text-[#1B2420]">{taka(member.loan_amount)}</b> · বাকি{" "}
            <b className="text-[#B2452E]">{taka(Math.max(member.loan_amount - totalKisti, 0))}</b>
          </div>
        )}

        {/* body */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[13.5px] text-[#4E5A54]">
              <Loader2 className="h-4 w-4 animate-spin" />লোড হচ্ছে…
            </div>
          ) : error ? (
            <div className="py-12 text-center text-[13.5px] text-[#B2452E]">{error}</div>
          ) : rows.length === 0 ? (
            <div className="py-12 text-center text-[13.5px] text-[#4E5A54]">এখনো কোনো নিশ্চিত জমা নেই।</div>
          ) : (
            <table className="w-full border-collapse text-[13px]">
              <thead className="sticky top-0 bg-white">
                <tr className="text-[12px] font-semibold text-[#4E5A54]">
                  <th className="border-b border-[#E5DFD2] px-4 py-2.5 text-left">তারিখ</th>
                  <th className="border-b border-[#E5DFD2] px-3 py-2.5 text-right">কিস্তি</th>
                  <th className="border-b border-[#E5DFD2] px-3 py-2.5 text-right">সঞ্চয়</th>
                  <th className="hidden border-b border-[#E5DFD2] px-3 py-2.5 text-right sm:table-cell">মোট কিস্তি</th>
                  <th className="hidden border-b border-[#E5DFD2] px-4 py-2.5 text-right sm:table-cell">মোট সঞ্চয়</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.collection_id} className="border-b border-[#EFEAE0] last:border-0">
                    <td className="px-4 py-2.5">
                      {bnDay(r.collect_date)}
                      {r.reason && <div className="text-[11.5px] text-[#946207]">সংশোধিত: {r.reason}</div>}
                    </td>
                    <td className={`px-3 py-2.5 text-right tabular-nums ${Number(r.kisti_amount) ? "font-semibold" : "text-[#B2452E]"}`}>{taka(r.kisti_amount)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{taka(r.savings_amount)}</td>
                    <td className="hidden px-3 py-2.5 text-right tabular-nums text-[#4E5A54] sm:table-cell">{taka(r.running_kisti)}</td>
                    <td className="hidden px-4 py-2.5 text-right tabular-nums text-[#4E5A54] sm:table-cell">{taka(r.running_savings)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-center border-t border-[#E5DFD2] px-5 py-3 text-[12px] text-[#86918B]">
          শুধু ফাইনাল সাবমিট হওয়া দিনের সর্বশেষ রেকর্ড
          <Link to={`/members/${member.member_id}`} className="ml-auto inline-flex items-center gap-1 font-semibold text-[#2C6E55]">
            পূর্ণ প্রোফাইল <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, accent }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${accent ? "border-[#EDD7A6] bg-[#FBF0D9]" : "border-[#E5DFD2] bg-white"}`}>
      <div className="text-[11.5px] text-[#4E5A54]">{label}</div>
      <div className="text-[16px] font-bold tabular-nums">{value}</div>
    </div>
  );
}

import pool from '../db/pool.js';

// সঞ্চয় উত্তোলনের হিসাব এক জায়গায় — কালেকশন শিট, প্রিন্ট, SMS, সদস্য পেজ সব এখান থেকেই নেয়,
// যাতে কোথাও "মোট সঞ্চয়" আর "বাকি ঋণ" আলাদা না আসে।
//
// সঞ্চয় ব্যালেন্স = নিশ্চিত দিনের মোট সঞ্চয় জমা − active উত্তোলন (সব type)
// পরিশোধিত কিস্তি  = নিশ্চিত দিনের মোট কিস্তি + active loan_adjust উত্তোলন

/** members alias-এর জন্য মোট active উত্তোলন (SQL subquery, কোনো ? param নেই) */
export const withdrawnSql = (memberExpr = 'm.id') => `(
  SELECT COALESCE(SUM(sw.amount), 0) FROM savings_withdrawals sw
  WHERE sw.member_id = ${memberExpr} AND sw.status = 'active'
)`;

/** সঞ্চয় থেকে ঋণে সমন্বয় করা মোট টাকা (SQL subquery, কোনো ? param নেই) */
export const loanAdjustSql = (memberExpr = 'm.id') => `(
  SELECT COALESCE(SUM(sw.amount), 0) FROM savings_withdrawals sw
  WHERE sw.member_id = ${memberExpr} AND sw.status = 'active' AND sw.type = 'loan_adjust'
)`;

/**
 * সদস্যভিত্তিক উত্তোলনের যোগফল (ঐচ্ছিকভাবে কোনো তারিখ পর্যন্ত, সেই দিনসহ)।
 * @returns {Promise<Map<number, {withdrawn: number, loanAdjust: number}>>}
 */
export async function withdrawalTotals(conn = pool, { upTo = null, memberId = null } = {}) {
  const conds = ["status = 'active'"];
  const params = [];
  if (upTo) {
    conds.push('withdraw_date <= ?');
    params.push(upTo);
  }
  if (memberId) {
    conds.push('member_id = ?');
    params.push(memberId);
  }
  const [rows] = await conn.query(
    `SELECT member_id,
            COALESCE(SUM(amount), 0) AS withdrawn,
            COALESCE(SUM(CASE WHEN type = 'loan_adjust' THEN amount ELSE 0 END), 0) AS loan_adjust
     FROM savings_withdrawals
     WHERE ${conds.join(' AND ')}
     GROUP BY member_id`,
    params
  );
  const map = new Map();
  for (const r of rows) {
    map.set(Number(r.member_id), { withdrawn: Number(r.withdrawn) || 0, loanAdjust: Number(r.loan_adjust) || 0 });
  }
  return map;
}

export const NO_WITHDRAWAL = Object.freeze({ withdrawn: 0, loanAdjust: 0 });

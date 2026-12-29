import pool from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { loanAdjustSql } from './savingsSql.js';

// ঋণ প্রদানের রেকর্ড।
// members.loan_amount = এই সদস্যের loans.repay_amount-এর যোগফল (মোট পরিশোধযোগ্য), তাই কালেকশন
// শিট/প্রিন্টের "বাকি ঋণ" হিসাব (loan_amount - নিশ্চিত কিস্তি) আগের মতোই চলে।
// members.daily_kisti = loans.daily_kisti-এর যোগফল (কালেকশন শিটের নির্ধারিত কিস্তি)।
// দৈনিক কিস্তি = পরিশোধের পরিমাণ ÷ (মেয়াদ মাস × 30 দিন), পূর্ণ টাকায় উপরের দিকে রাউন্ড।

export const DAYS_PER_MONTH = 30;

export function calcDailyKisti(repayAmount, months) {
  if (!months) return 0;
  return Math.ceil(Number(repayAmount) / (months * DAYS_PER_MONTH));
}

function addMonths(isoDate, months) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  // মাসের শেষ দিন ছাড়িয়ে গেলে (যেমন 31 জানুয়ারি + 1 মাস) সেই মাসের শেষ দিনে রাখা
  if (dt.getUTCDate() !== d) dt.setUTCDate(0);
  return dt.toISOString().split('T')[0];
}

// SQL কলাম (members টেবিলের alias `m` ধরে): বাকি ঋণ, চলতি ঋণের শেষ তারিখ, আর মেয়াদ পার হওয়া দিন।
// একজন সদস্যের একসাথে একটাই চলতি ঋণ থাকে, তাই সর্বশেষ due_date-ই চলতি ঋণের শেষ তারিখ।
const PAID_KISTI_SQL = `((
  SELECT COALESCE(SUM(pc.kisti_amount), 0)
  FROM collections pc
  JOIN collection_days pd ON pd.id = pc.day_id
  WHERE pc.member_id = m.id AND pd.status = 'confirmed' AND pc.is_latest = 1
) + ${loanAdjustSql('m.id')})`;
const LOAN_DUE_SQL = `GREATEST(m.loan_amount - ${PAID_KISTI_SQL}, 0)`;
const LOAN_END_SQL = `(SELECT MAX(ld.due_date) FROM loans ld WHERE ld.member_id = m.id)`;
export const LOAN_STATUS_COLUMNS = `
  ${LOAN_DUE_SQL} AS loan_due,
  ${LOAN_END_SQL} AS loan_due_date,
  CASE
    WHEN ${LOAN_DUE_SQL} > 0 AND ${LOAN_END_SQL} < CURDATE()
    THEN DATEDIFF(CURDATE(), ${LOAN_END_SQL})
    ELSE 0
  END AS loan_overdue_days`;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function lockMember(conn, memberId) {
  const [rows] = await conn.query(
    'SELECT id, name, loan_amount FROM members WHERE id = ? FOR UPDATE',
    [memberId]
  );
  if (rows.length === 0) throw httpError(404, 'সদস্য খুঁজে পাওয়া যায়নি।');
  return rows[0];
}

// নিশ্চিত কিস্তি + সঞ্চয় থেকে ঋণে সমন্বয়
export async function paidKisti(conn, memberId) {
  const [[row]] = await conn.query(
    `SELECT (
       SELECT COALESCE(SUM(c.kisti_amount), 0)
       FROM collections c
       JOIN collection_days d ON d.id = c.day_id
       WHERE c.member_id = ? AND d.status = 'confirmed' AND c.is_latest = 1
     ) + ${loanAdjustSql('?')} AS paid`,
    [memberId, memberId]
  );
  return Number(row.paid) || 0;
}

async function syncLoanAmount(conn, memberId) {
  await conn.query(
    `UPDATE members
     SET loan_amount = (SELECT COALESCE(SUM(repay_amount), 0) FROM loans WHERE member_id = ?),
         daily_kisti = (SELECT COALESCE(SUM(daily_kisti), 0) FROM loans WHERE member_id = ?)
     WHERE id = ?`,
    [memberId, memberId, memberId]
  );
}

/**
 * Inserts a loan row and updates members.loan_amount. Must run inside a transaction.
 */
export async function addLoanRow(conn, memberId, { amount, repay_amount, duration_months, given_at, note }, userId) {
  const repay = repay_amount ?? amount;
  const months = duration_months || null;
  const [res] = await conn.query(
    `INSERT INTO loans (member_id, amount, repay_amount, duration_months, daily_kisti, given_at, due_date, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      memberId,
      amount,
      repay,
      months,
      calcDailyKisti(repay, months),
      given_at,
      months ? addMonths(given_at, months) : null,
      note || null,
      userId || null,
    ]
  );
  await syncLoanAmount(conn, memberId);
  return res.insertId;
}

export async function getMemberLoans(memberId) {
  const [members] = await pool.query(
    `SELECT m.id, m.loan_amount, m.daily_kisti, ${LOAN_STATUS_COLUMNS} FROM members m WHERE m.id = ?`,
    [memberId]
  );
  if (members.length === 0) throw httpError(404, 'সদস্য খুঁজে পাওয়া যায়নি।');

  const [loans] = await pool.query(
    `SELECT l.id, l.amount, l.repay_amount, l.duration_months, l.daily_kisti, l.given_at, l.due_date,
            l.note, l.created_at, u.name AS created_by_name
     FROM loans l
     LEFT JOIN users u ON u.id = l.created_by
     WHERE l.member_id = ?
     ORDER BY l.given_at DESC, l.id DESC`,
    [memberId]
  );
  const paid = await paidKisti(pool, memberId);
  const total = Number(members[0].loan_amount) || 0;

  return {
    loans: loans.map((l) => ({
      ...l,
      amount: Number(l.amount),
      repay_amount: Number(l.repay_amount),
      daily_kisti: Number(l.daily_kisti),
    })),
    summary: {
      total_loan: total,
      paid_kisti: paid,
      due: Math.max(total - paid, 0),
      daily_kisti: Number(members[0].daily_kisti) || 0,
      overdue_days: Number(members[0].loan_overdue_days) || 0,
      loan_due_date: members[0].loan_due_date,
    },
  };
}

export async function giveLoan(memberId, data, userId) {
  return withTransaction(async (conn) => {
    const member = await lockMember(conn, memberId);
    const due = Number(member.loan_amount) - (await paidKisti(conn, memberId));
    if (due > 0) {
      throw httpError(
        400,
        `আগের ঋণের ৳${due} এখনো বাকি আছে। আগের ঋণ পুরো পরিশোধ না হওয়া পর্যন্ত নতুন ঋণ দেওয়া যাবে না।`
      );
    }
    const id = await addLoanRow(conn, memberId, data, userId);
    return { id };
  });
}

export async function deleteLoan(memberId, loanId) {
  return withTransaction(async (conn) => {
    const member = await lockMember(conn, memberId);
    const [rows] = await conn.query(
      'SELECT id, repay_amount AS amount FROM loans WHERE id = ? AND member_id = ?',
      [loanId, memberId]
    );
    if (rows.length === 0) throw httpError(404, 'ঋণের রেকর্ডটি পাওয়া যায়নি।');

    const remainingLoan = Number(member.loan_amount) - Number(rows[0].amount);
    const paid = await paidKisti(conn, memberId);
    if (remainingLoan < paid) {
      throw httpError(
        400,
        `এই ঋণ মুছলে মোট ঋণ (৳${remainingLoan}) ইতিমধ্যে পরিশোধিত কিস্তির (৳${paid}) চেয়ে কম হয়ে যাবে, তাই মোছা যাবে না।`
      );
    }

    await conn.query('DELETE FROM loans WHERE id = ?', [loanId]);
    await syncLoanAmount(conn, memberId);
    return { id: loanId };
  });
}

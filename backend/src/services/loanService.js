import pool from '../db/pool.js';
import { withTransaction } from '../db/tx.js';

// ঋণ প্রদানের রেকর্ড। members.loan_amount সবসময় এই সদস্যের loans.amount-এর যোগফল,
// তাই কালেকশন শিট/প্রিন্টের "বাকি ঋণ" হিসাব (loan_amount - নিশ্চিত কিস্তি) আগের মতোই চলে।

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

async function paidKisti(conn, memberId) {
  const [[row]] = await conn.query(
    `SELECT COALESCE(SUM(c.kisti_amount), 0) AS paid
     FROM collections c
     JOIN collection_days d ON d.id = c.day_id
     WHERE c.member_id = ? AND d.status = 'confirmed' AND c.is_latest = 1`,
    [memberId]
  );
  return Number(row.paid) || 0;
}

async function syncLoanAmount(conn, memberId) {
  await conn.query(
    `UPDATE members
     SET loan_amount = (SELECT COALESCE(SUM(amount), 0) FROM loans WHERE member_id = ?)
     WHERE id = ?`,
    [memberId, memberId]
  );
}

/**
 * Inserts a loan row and updates members.loan_amount. Must run inside a transaction.
 */
export async function addLoanRow(conn, memberId, { amount, given_at, note }, userId) {
  const [res] = await conn.query(
    'INSERT INTO loans (member_id, amount, given_at, note, created_by) VALUES (?, ?, ?, ?, ?)',
    [memberId, amount, given_at, note || null, userId || null]
  );
  await syncLoanAmount(conn, memberId);
  return res.insertId;
}

export async function getMemberLoans(memberId) {
  const [members] = await pool.query('SELECT id, loan_amount FROM members WHERE id = ?', [memberId]);
  if (members.length === 0) throw httpError(404, 'সদস্য খুঁজে পাওয়া যায়নি।');

  const [loans] = await pool.query(
    `SELECT l.id, l.amount, l.given_at, l.note, l.created_at, u.name AS created_by_name
     FROM loans l
     LEFT JOIN users u ON u.id = l.created_by
     WHERE l.member_id = ?
     ORDER BY l.given_at DESC, l.id DESC`,
    [memberId]
  );
  const paid = await paidKisti(pool, memberId);
  const total = Number(members[0].loan_amount) || 0;

  return {
    loans: loans.map((l) => ({ ...l, amount: Number(l.amount) })),
    summary: { total_loan: total, paid_kisti: paid, due: Math.max(total - paid, 0) },
  };
}

export async function giveLoan(memberId, data, userId) {
  return withTransaction(async (conn) => {
    await lockMember(conn, memberId);
    const id = await addLoanRow(conn, memberId, data, userId);
    return { id };
  });
}

export async function deleteLoan(memberId, loanId) {
  return withTransaction(async (conn) => {
    const member = await lockMember(conn, memberId);
    const [rows] = await conn.query(
      'SELECT id, amount FROM loans WHERE id = ? AND member_id = ?',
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

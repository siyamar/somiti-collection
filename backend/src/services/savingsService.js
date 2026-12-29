import dayjs from 'dayjs';
import pool from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { LOAN_STATUS_COLUMNS, paidKisti } from './loanService.js';
import { businessTodayStr } from './businessDay.js';

// সঞ্চয় হিসাব: সঞ্চয়কারী সদস্যদের তালিকা, পাসবই (জমা + উত্তোলনের লেজার) আর উত্তোলন।
// জমা আসে শুধু নিশ্চিত (confirmed) দিনের সর্বশেষ কালেকশন রেকর্ড থেকে; উত্তোলন savings_withdrawals থেকে।

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

const DEPOSITS_JOIN = `
  LEFT JOIN (
    SELECT c.member_id,
           SUM(c.savings_amount) AS total,
           MIN(CASE WHEN c.savings_amount > 0 THEN d.collect_date END) AS first_date,
           MAX(CASE WHEN c.savings_amount > 0 THEN d.collect_date END) AS last_date
    FROM collections c
    JOIN collection_days d ON d.id = c.day_id
    WHERE d.status = 'confirmed' AND c.is_latest = 1
    GROUP BY c.member_id
  ) dep ON dep.member_id = m.id
  LEFT JOIN (
    SELECT member_id, SUM(amount) AS total, MAX(withdraw_date) AS last_date
    FROM savings_withdrawals
    WHERE status = 'active'
    GROUP BY member_id
  ) w ON w.member_id = m.id`;

const toDateStr = (d) => (d ? dayjs(d).format('YYYY-MM-DD') : null);

/**
 * সঞ্চয়কারী সদস্যদের তালিকা + সারসংক্ষেপ।
 * সঞ্চয়কারী = যার কোনো সঞ্চয় জমা আছে, বা দৈনিক সঞ্চয় নির্ধারিত আছে।
 */
export async function getSavingsList({ q, status, user }) {
  const today = businessTodayStr();
  const conditions = ['(COALESCE(dep.total, 0) > 0 OR m.daily_savings > 0 OR COALESCE(w.total, 0) > 0)'];
  const params = [];

  if (q && q.trim()) {
    const term = `%${q.trim()}%`;
    conditions.push('(m.name LIKE ? OR m.member_code LIKE ? OR m.phone LIKE ?)');
    params.push(term, term, term);
  }
  if (status && status !== 'all') {
    conditions.push('m.status = ?');
    params.push(status);
  }
  if (user?.role === 'collector') {
    conditions.push('(m.collector_id = ? OR m.collector_id IS NULL)');
    params.push(user.id);
  }

  const [rows] = await pool.query(
    `SELECT m.id, m.member_code, m.name, m.phone, m.status, m.daily_savings, m.joined_at,
            COALESCE(dep.total, 0) AS total_deposit,
            dep.first_date AS start_date,
            dep.last_date AS last_deposit_date,
            COALESCE(w.total, 0) AS total_withdrawn,
            w.last_date AS last_withdraw_date,
            ${LOAN_STATUS_COLUMNS}
     FROM members m
     ${DEPOSITS_JOIN}
     WHERE ${conditions.join(' AND ')}`,
    params
  );

  const items = rows
    .map((r) => {
      const deposit = Number(r.total_deposit) || 0;
      const withdrawn = Number(r.total_withdrawn) || 0;
      const last = toDateStr(r.last_deposit_date);
      return {
        id: r.id,
        member_code: r.member_code,
        name: r.name,
        phone: r.phone,
        status: r.status,
        daily_savings: Number(r.daily_savings) || 0,
        start_date: toDateStr(r.start_date),
        last_deposit_date: last,
        // শেষ জমার পর কত দিন গেছে (active সদস্যের জন্য)
        idle_days: last && r.status === 'active' ? Math.max(dayjs(today).diff(dayjs(last), 'day'), 0) : null,
        total_deposit: deposit,
        total_withdrawn: withdrawn,
        balance: deposit - withdrawn,
        loan_due: Number(r.loan_due) || 0,
      };
    })
    .sort((a, b) => String(a.member_code).localeCompare(String(b.member_code), 'en', { numeric: true }));

  // এই মাসের জমা ও উত্তোলন (কালেকশন দিনের হিসাবে মাস)
  const monthStart = dayjs(today).startOf('month').format('YYYY-MM-DD');
  const memberScope = user?.role === 'collector' ? ' AND (m.collector_id = ? OR m.collector_id IS NULL)' : '';
  const scopeParams = user?.role === 'collector' ? [user.id] : [];
  const [[dep]] = await pool.query(
    `SELECT COALESCE(SUM(c.savings_amount), 0) AS total
     FROM collections c
     JOIN collection_days d ON d.id = c.day_id
     JOIN members m ON m.id = c.member_id
     WHERE d.status = 'confirmed' AND c.is_latest = 1 AND d.collect_date BETWEEN ? AND ?${memberScope}`,
    [monthStart, today, ...scopeParams]
  );
  const [[wd]] = await pool.query(
    `SELECT COALESCE(SUM(sw.amount), 0) AS total
     FROM savings_withdrawals sw
     JOIN members m ON m.id = sw.member_id
     WHERE sw.status = 'active' AND sw.withdraw_date BETWEEN ? AND ?${memberScope}`,
    [monthStart, today, ...scopeParams]
  );

  return {
    today,
    org: await orgInfo(),
    items,
    summary: {
      members: items.length,
      total_balance: items.reduce((s, i) => s + i.balance, 0),
      total_deposit: items.reduce((s, i) => s + i.total_deposit, 0),
      total_withdrawn: items.reduce((s, i) => s + i.total_withdrawn, 0),
      month_deposit: Number(dep.total) || 0,
      month_withdrawn: Number(wd.total) || 0,
    },
  };
}

async function orgInfo() {
  const [rows] = await pool.query(
    "SELECT `key`, `value` FROM settings WHERE `key` IN ('org_name', 'org_address', 'logo_path')"
  );
  const o = Object.fromEntries(rows.map((r) => [r.key, r.value || '']));
  return { name: o.org_name || 'সবুজ বাংলা সমবায় সমিতি লিঃ', address: o.org_address || '', logo: o.logo_path || '/logo.png' };
}

async function loadMember(conn, memberId, user, { lock = false } = {}) {
  const [rows] = await conn.query(
    `SELECT m.id, m.member_code, m.name, m.phone, m.status, m.daily_savings, m.joined_at, m.collector_id, m.loan_amount,
            ${LOAN_STATUS_COLUMNS}
     FROM members m WHERE m.id = ?${lock ? ' FOR UPDATE' : ''}`,
    [memberId]
  );
  const m = rows[0];
  if (!m) throw httpError(404, 'সদস্য খুঁজে পাওয়া যায়নি।');
  if (user?.role === 'collector' && m.collector_id && m.collector_id !== user.id) {
    throw httpError(403, 'এই সদস্যের হিসাব দেখার অনুমতি নেই।');
  }
  return m;
}

async function balanceOf(conn, memberId) {
  const [[row]] = await conn.query(
    `SELECT
       (SELECT COALESCE(SUM(c.savings_amount), 0)
        FROM collections c JOIN collection_days d ON d.id = c.day_id
        WHERE c.member_id = ? AND d.status = 'confirmed' AND c.is_latest = 1) AS deposit,
       (SELECT COALESCE(SUM(amount), 0) FROM savings_withdrawals
        WHERE member_id = ? AND status = 'active') AS withdrawn`,
    [memberId, memberId]
  );
  const deposit = Number(row.deposit) || 0;
  const withdrawn = Number(row.withdrawn) || 0;
  return { deposit, withdrawn, balance: deposit - withdrawn };
}

/**
 * সদস্যের সঞ্চয় পাসবই: জমা ও উত্তোলন তারিখ অনুযায়ী, প্রতিটার পর ব্যালেন্স।
 * বাতিল উত্তোলনও দেখানো হয় (ব্যালেন্সে গোনা হয় না)।
 */
export async function getLedger(memberId, user) {
  const m = await loadMember(pool, memberId, user);

  const [deposits] = await pool.query(
    `SELECT c.id, d.collect_date AS date, c.savings_amount AS amount, u.name AS by_name
     FROM collections c
     JOIN collection_days d ON d.id = c.day_id
     LEFT JOIN users u ON u.id = c.collected_by
     WHERE c.member_id = ? AND d.status = 'confirmed' AND c.is_latest = 1 AND c.savings_amount > 0`,
    [memberId]
  );
  const [withdrawals] = await pool.query(
    `SELECT sw.id, sw.withdraw_date AS date, sw.amount, sw.type, sw.note, sw.status,
            sw.cancel_reason, sw.cancelled_at, sw.created_at,
            u.name AS by_name, uc.name AS cancelled_by_name
     FROM savings_withdrawals sw
     LEFT JOIN users u ON u.id = sw.created_by
     LEFT JOIN users uc ON uc.id = sw.cancelled_by
     WHERE sw.member_id = ?`,
    [memberId]
  );

  const entries = [
    ...deposits.map((d) => ({
      kind: 'deposit',
      id: d.id,
      date: toDateStr(d.date),
      amount: Number(d.amount) || 0,
      by_name: d.by_name || null,
      order: 0,
    })),
    ...withdrawals.map((w) => ({
      kind: 'withdrawal',
      id: w.id,
      date: toDateStr(w.date),
      amount: Number(w.amount) || 0,
      type: w.type,
      note: w.note || null,
      status: w.status,
      cancel_reason: w.cancel_reason || null,
      cancelled_by_name: w.cancelled_by_name || null,
      by_name: w.by_name || null,
      // একই দিনে আগে জমা, পরে উত্তোলন
      order: 1,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.id - b.id);

  let running = 0;
  for (const e of entries) {
    if (e.kind === 'deposit') running += e.amount;
    else if (e.status === 'active') running -= e.amount;
    e.balance = running;
    delete e.order;
  }

  const totals = await balanceOf(pool, memberId);
  return {
    member: {
      id: m.id,
      member_code: m.member_code,
      name: m.name,
      phone: m.phone,
      status: m.status,
      daily_savings: Number(m.daily_savings) || 0,
      joined_at: toDateStr(m.joined_at),
      start_date: entries.find((e) => e.kind === 'deposit')?.date || null,
      loan_due: Number(m.loan_due) || 0,
      total_deposit: totals.deposit,
      total_withdrawn: totals.withdrawn,
      balance: totals.balance,
    },
    entries,
    org: await orgInfo(),
  };
}

const TYPE_LABEL = { partial: 'আংশিক উত্তোলন', full: 'সম্পূর্ণ উত্তোলন', loan_adjust: 'ঋণে সমন্বয়' };

/**
 * উত্তোলন (admin)।
 * - partial: ব্যালেন্সের বেশি নয়
 * - full: পুরো ব্যালেন্স; বাকি ঋণ থাকলে চলবে না; সদস্য inactive হবে
 * - loan_adjust: ব্যালেন্স ও বাকি ঋণ — দুটোর কোনোটার বেশি নয়
 */
export async function createWithdrawal(memberId, { amount, type, withdraw_date, note }, user) {
  const today = businessTodayStr();
  if (withdraw_date > today) throw httpError(400, 'ভবিষ্যতের তারিখে উত্তোলন দেওয়া যাবে না।');

  return withTransaction(async (conn) => {
    const m = await loadMember(conn, memberId, user, { lock: true });
    const { balance } = await balanceOf(conn, memberId);
    if (balance <= 0) throw httpError(400, 'এই সদস্যের সঞ্চয় ব্যালেন্স নেই।');

    const loanDue = Math.max(Number(m.loan_due) || 0, 0);
    let finalAmount = Number(amount) || 0;

    if (type === 'full') {
      if (loanDue > 0) {
        throw httpError(
          400,
          `সদস্যের ৳${loanDue} ঋণ বাকি আছে। আগে "ঋণে সমন্বয়" করুন, তারপর সম্পূর্ণ উত্তোলন দিন।`
        );
      }
      finalAmount = balance;
    } else if (type === 'loan_adjust') {
      if (loanDue <= 0) throw httpError(400, 'এই সদস্যের কোনো বাকি ঋণ নেই।');
      if (finalAmount > Math.min(balance, loanDue)) {
        throw httpError(400, `সর্বোচ্চ ৳${Math.min(balance, loanDue)} সমন্বয় করা যাবে (ব্যালেন্স ৳${balance}, বাকি ঋণ ৳${loanDue})।`);
      }
    } else if (finalAmount > balance) {
      throw httpError(400, `ব্যালেন্সের (৳${balance}) বেশি উত্তোলন করা যাবে না।`);
    }
    if (finalAmount <= 0) throw httpError(400, 'উত্তোলনের পরিমাণ 0-এর বেশি হতে হবে।');

    const [res] = await conn.query(
      `INSERT INTO savings_withdrawals (member_id, amount, withdraw_date, type, note, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [memberId, finalAmount, withdraw_date, type, note || null, user.id]
    );

    if (type === 'full' && m.status !== 'inactive') {
      await conn.query("UPDATE members SET status = 'inactive' WHERE id = ?", [memberId]);
    }

    return {
      id: res.insertId,
      amount: finalAmount,
      balance: balance - finalAmount,
      loan_due: type === 'loan_adjust' ? Math.max(Number(m.loan_amount) - (await paidKisti(conn, memberId)), 0) : loanDue,
      member_closed: type === 'full',
      label: TYPE_LABEL[type],
    };
  });
}

/** উত্তোলন বাতিল (admin) — রেকর্ড মোছা হয় না, কারণসহ cancelled হয় */
export async function cancelWithdrawal(withdrawalId, reason, user) {
  return withTransaction(async (conn) => {
    const [rows] = await conn.query(
      'SELECT id, member_id, status FROM savings_withdrawals WHERE id = ? FOR UPDATE',
      [withdrawalId]
    );
    const w = rows[0];
    if (!w) throw httpError(404, 'উত্তোলনের রেকর্ডটি পাওয়া যায়নি।');
    if (w.status === 'cancelled') throw httpError(400, 'এই উত্তোলন আগেই বাতিল করা হয়েছে।');

    await conn.query(
      `UPDATE savings_withdrawals
       SET status = 'cancelled', cancel_reason = ?, cancelled_by = ?, cancelled_at = NOW()
       WHERE id = ?`,
      [reason, user.id, withdrawalId]
    );
    return { id: w.id, member_id: w.member_id };
  });
}

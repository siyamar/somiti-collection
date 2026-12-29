import pool from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import dayjs from 'dayjs';
import { DEFAULT_SMS_TEMPLATE, renderDailySms } from './sms/template.js';
import { businessToday } from './businessDay.js';
import { withdrawalTotals, NO_WITHDRAWAL } from './savingsSql.js';

/**
 * Validates date rules according to user role:
 * Rule 4: No future dates. Collector can open only today and yesterday. Admin can open any past date.
 * "today" = চলতি কালেকশন দিন (বিকাল ৩টায় বদলায়, দেখুন businessDay.js)
 */
export function validateDateAccess(dateStr, user) {
  const targetDate = dayjs(dateStr);
  const today = businessToday();
  const target = targetDate.startOf('day');

  if (target.isAfter(today)) {
    const err = new Error('ভবিষ্যতের কোনো তারিখের কালেকশন শিট খোলা যাবে না।');
    err.status = 400;
    throw err;
  }

  if (user.role === 'collector') {
    const yesterday = today.subtract(1, 'day');
    if (target.isBefore(yesterday)) {
      const err = new Error('মাঠকর্মী শুধুমাত্র আজকের এবং গতকালের শিট দেখতে বা খুলতে পারেন।');
      err.status = 403;
      throw err;
    }
  }
}

/**
 * Collector may only touch members assigned to them (or unassigned ones),
 * matching the member filter used when building the sheet.
 */
async function assertCollectorOwnsMember(conn, memberId, user) {
  if (user.role !== 'collector') return;

  const [rows] = await conn.query(
    'SELECT id FROM members WHERE id = ? AND (collector_id = ? OR collector_id IS NULL)',
    [memberId, user.id]
  );
  if (rows.length === 0) {
    const err = new Error('এই সদস্য আপনার দায়িত্বে নেই।');
    err.status = 403;
    throw err;
  }
}

/**
 * Writes a member's collection for a day as a new version row.
 * - If a latest row exists it becomes status='edited', is_latest=0 and the new row points to it via ref_id;
 *   a reason is mandatory in that case.
 * - collected_by / created_by / created_at are carried over from the original collector's row,
 *   updated_by is whoever made this change (updated_at is set by MySQL).
 */
async function writeCollectionVersion(conn, { dayId, memberId, kisti, savings, amount, note, status, reason, userId }) {
  const [memRows] = await conn.query(
    'SELECT id, name, daily_amount, daily_kisti, daily_savings FROM members WHERE id = ?',
    [memberId]
  );
  if (memRows.length === 0) {
    const err = new Error('সদস্য পাওয়া যায়নি।');
    err.status = 404;
    throw err;
  }
  const member = memRows[0];

  const [existing] = await conn.query(
    'SELECT * FROM collections WHERE day_id = ? AND member_id = ? AND is_latest = 1 FOR UPDATE',
    [dayId, memberId]
  );
  const prev = existing[0] || null;
  const cleanReason = reason ? String(reason).trim() : '';

  if (prev && !cleanReason) {
    const err = new Error('রেকর্ড বদলানোর কারণ লেখা বাধ্যতামূলক।');
    err.status = 400;
    throw err;
  }

  if (prev) {
    await conn.query("UPDATE collections SET status = 'edited', is_latest = 0 WHERE id = ?", [prev.id]);
  }

  const originalCollector = prev ? (prev.created_by ?? prev.collected_by) : userId;
  const [insertResult] = await conn.query(
    `INSERT INTO collections (
      day_id, member_id, expected_amount, expected_kisti, expected_savings,
      kisti_amount, savings_amount, amount, note,
      status, is_latest, ref_id, reason, collected_by, created_by, updated_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, COALESCE(?, NOW()))`,
    [
      dayId,
      memberId,
      prev ? prev.expected_amount : member.daily_amount || 0,
      prev ? prev.expected_kisti : member.daily_kisti || 0,
      prev ? prev.expected_savings : member.daily_savings || 0,
      kisti,
      savings,
      amount,
      note ?? prev?.note ?? null,
      status,
      prev ? prev.id : null,
      prev ? cleanReason : null,
      prev ? prev.collected_by : userId,
      originalCollector,
      userId,
      prev ? prev.created_at : null,
    ]
  );

  return { id: insertResult.insertId, prev, member };
}

/**
 * Helper to get settings as key-value map
 */
async function getSettingsMap(conn = pool) {
  const [rows] = await conn.query('SELECT `key`, `value` FROM settings');
  const map = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

/**
 * GET day by date:
 * Returns day details, list of members (filtered by collector if collector role),
 * collection state (pending/draft/submitted), collector info and real-time total savings.
 */
export async function getDayByDate(dateStr, user, filterCollectorId = null, filterBy = null) {
  validateDateAccess(dateStr, user);

  return await withTransaction(async (conn) => {
    // 1. Check if day exists or create a draft day
    const [dayRows] = await conn.query(
      `SELECT d.*, u.name as creator_name, c.name as confirmed_by_name
       FROM collection_days d
       LEFT JOIN users u ON u.id = d.created_by
       LEFT JOIN users c ON c.id = d.confirmed_by
       WHERE d.collect_date = ?`,
      [dateStr]
    );

    let day;
    if (dayRows.length === 0) {
      const [insertResult] = await conn.query(
        `INSERT INTO collection_days (collect_date, status, total_amount, created_by)
         VALUES (?, 'draft', 0, ?)`,
        [dateStr, user.id]
      );

      const dayId = insertResult.insertId;
      const [newDay] = await conn.query(
        `SELECT d.*, u.name as creator_name, NULL as confirmed_by_name
         FROM collection_days d
         LEFT JOIN users u ON u.id = d.created_by
         WHERE d.id = ?`,
        [dayId]
      );
      day = newDay[0];
    } else {
      day = dayRows[0];
    }

    // 2. Build member conditions based on role & collector assignment
    const conditions = ['m.status = ?', 'm.joined_at <= ?'];
    const params = [day.id, day.id, 'active', dateStr];

    if (user.role === 'collector') {
      // সংগ্রাহক শুধু নিজের করা কালেকশনের খসড়া দেখবে; অন্যের কালেকশন দেখবে না
      conditions.push('c.collected_by = ?');
      params.push(user.id);
    } else if (filterCollectorId) {
      // filter_by=collected: যে মাঠকর্মী কালেকশন করেছে তার হিসেবে (খসড়া পেজ);
      // অন্যথায় সদস্যের নির্ধারিত মাঠকর্মী অনুযায়ী (কালেকশন শিট)
      conditions.push(filterBy === 'collected' ? 'c.collected_by = ?' : 'm.collector_id = ?');
      params.push(parseInt(filterCollectorId, 10));
    }

    const whereClause = conditions.join(' AND ');

    // 3. Query all eligible members with their latest collection for this day
    const [rows] = await conn.query(
      `SELECT
        m.id AS member_id,
        m.member_code,
        m.name AS member_name,
        m.phone AS member_phone,
        m.loan_amount,
        m.area,
        m.photo_path,
        m.daily_amount AS expected_amount,
        m.daily_kisti AS expected_kisti,
        m.daily_savings AS expected_savings,
        m.collector_id AS assigned_collector_id,
        u_assign.name AS assigned_collector_name,

        c.id AS collection_id,
        c.day_id,
        c.kisti_amount,
        c.savings_amount,
        c.amount,
        c.note,
        c.status AS collection_status,
        c.is_latest,
        c.created_at AS collected_at,
        c.collected_by,
        u_col.id AS collector_id,
        u_col.name AS collector_name,
        u_col.phone AS collector_phone,

        (
          SELECT COALESCE(SUM(col.amount), 0)
          FROM collections col
          JOIN collection_days cd ON cd.id = col.day_id
          WHERE col.member_id = m.id 
            AND cd.status = 'confirmed' 
            AND col.is_latest = 1
        ) AS total_savings,

        (
          SELECT COALESCE(SUM(col.kisti_amount), 0)
          FROM collections col
          JOIN collection_days cd ON cd.id = col.day_id
          WHERE col.member_id = m.id 
            AND cd.status = 'confirmed' 
            AND col.is_latest = 1
        ) AS total_kisti_paid,

        (
          SELECT COALESCE(SUM(col.savings_amount), 0)
          FROM collections col
          JOIN collection_days cd ON cd.id = col.day_id
          WHERE col.member_id = m.id 
            AND cd.status = 'confirmed' 
            AND col.is_latest = 1
        ) AS total_savings_paid,

        (
          SELECT MAX(cd.collect_date)
          FROM collections col
          JOIN collection_days cd ON cd.id = col.day_id
          WHERE col.member_id = m.id 
            AND col.amount > 0 
            AND cd.status = 'confirmed' 
            AND col.is_latest = 1
        ) AS last_paid_date,

        s.status AS sms_status

       FROM members m
       LEFT JOIN users u_assign ON u_assign.id = m.collector_id
       LEFT JOIN collections c ON c.day_id = ? AND c.member_id = m.id AND c.is_latest = 1
       LEFT JOIN users u_col ON u_col.id = c.collected_by
       LEFT JOIN sms_logs s ON s.day_id = ? AND s.member_id = m.id
       WHERE ${whereClause}
       ORDER BY m.id ASC`,
      params
    );

    // 4. Format collections list and calculate real-time totals
    let expectedTotal = 0;
    let collectedTotal = 0;
    let paidCount = 0;
    let unpaidCount = 0;
    let pendingCount = 0;
    let draftCount = 0;

    const collections = rows.map((r) => {
      const isCollected = r.collection_id !== null && r.collection_id !== undefined;
      const expectedAmount = Number(r.expected_amount) || 0;
      const expectedKisti = Number(r.expected_kisti) || 0;
      const expectedSavings = Number(r.expected_savings) || 0;
      expectedTotal += expectedAmount;

      let currentKisti = expectedKisti;
      let currentSavings = expectedSavings;
      let currentAmount = expectedAmount; // suggested default for pending

      if (isCollected) {
        currentKisti = Number(r.kisti_amount) || 0;
        currentSavings = Number(r.savings_amount) || 0;
        currentAmount = Number(r.amount) || (currentKisti + currentSavings);
        collectedTotal += currentAmount;
        if (currentAmount > 0) {
          paidCount++;
        } else {
          unpaidCount++;
        }

        if (r.collection_status === 'draft') {
          draftCount++;
        }
      } else {
        pendingCount++;
      }

      return {
        id: r.collection_id || null,
        day_id: day.id,
        member_id: r.member_id,
        member_code: r.member_code,
        member_name: r.member_name,
        member_phone: r.member_phone,
        area: r.area,
        photo_path: r.photo_path,
        expected_amount: expectedAmount,
        expected_kisti: expectedKisti,
        expected_savings: expectedSavings,
        kisti_amount: currentKisti,
        savings_amount: currentSavings,
        amount: currentAmount,
        original_amount: isCollected ? Number(r.amount) : null,
        original_kisti: isCollected ? Number(r.kisti_amount) : null,
        original_savings: isCollected ? Number(r.savings_amount) : null,
        note: r.note || '',
        is_collected: isCollected,
        status: isCollected ? r.collection_status : 'pending',
        is_latest: r.is_latest ?? (isCollected ? 1 : 0),
        collected_by: r.collected_by || null,
        collector_id: r.collector_id || null,
        collector_name: r.collector_name || null,
        collector_phone: r.collector_phone || null,
        collected_at: r.collected_at || null,
        assigned_collector_id: r.assigned_collector_id || null,
        assigned_collector_name: r.assigned_collector_name || null,
        total_savings: Number(r.total_savings) || 0,
        total_kisti_paid: Number(r.total_kisti_paid) || 0,
        loan_amount: Number(r.loan_amount) || 0,
        total_savings_paid: Number(r.total_savings_paid) || 0,
        last_paid_date: r.last_paid_date || null,
        sms_status: r.sms_status || null,
      };
    });

    // Retrieve corrections if any
    const [corrections] = await conn.query(
      `SELECT cc.*, u.name as corrector_name, m.name as member_name, m.member_code
       FROM collection_corrections cc
       JOIN collections c ON c.id = cc.collection_id
       JOIN members m ON m.id = c.member_id
       JOIN users u ON u.id = cc.corrected_by
       WHERE c.day_id = ?${user.role === 'collector' ? ' AND c.collected_by = ?' : ''}
       ORDER BY cc.id DESC`,
      user.role === 'collector' ? [day.id, user.id] : [day.id]
    );

    // SMS summary
    const [smsRows] = await conn.query(
      `SELECT status, COUNT(*) as count FROM sms_logs WHERE day_id = ? GROUP BY status`,
      [day.id]
    );
    const smsSummary = { pending: 0, sending: 0, sent: 0, failed: 0, total: 0 };
    smsRows.forEach((r) => {
      smsSummary[r.status] = r.count;
      smsSummary.total += r.count;
    });

    return {
      day,
      collections,
      corrections,
      smsSummary,
      totals: {
        expected_total: expectedTotal,
        collected_total: day.status === 'confirmed' ? Number(day.total_amount) : collectedTotal,
        total_members: collections.length,
        paid_count: paidCount,
        unpaid_count: unpaidCount,
        pending_count: pendingCount,
        draft_count: draftCount,
        submitted_count: day.status === 'confirmed' ? collections.length : 0,
      },
    };
  });
}

/**
 * GET day pending sheet:
 * Returns data for CollectionSheet.jsx:
 * {
 *   day: { id, status },
 *   rows: [{ member_id, name, member_code, expected_installment, expected_savings, loan_amount, total_installment, total_savings }],
 *   submitted: { count, installment, savings }
 * }
 */
export async function getDayPendingSheet(dateStr, user, filterCollectorId = null) {
  validateDateAccess(dateStr, user);

  return await withTransaction(async (conn) => {
    // 1. Check if day exists or create a draft day
    const [dayRows] = await conn.query(
      'SELECT id, status FROM collection_days WHERE collect_date = ?',
      [dateStr]
    );

    let day;
    if (dayRows.length === 0) {
      const [insertResult] = await conn.query(
        `INSERT INTO collection_days (collect_date, status, total_amount, created_by)
         VALUES (?, 'draft', 0, ?)`,
        [dateStr, user.id]
      );
      day = { id: insertResult.insertId, status: 'draft' };
    } else {
      day = { id: dayRows[0].id, status: dayRows[0].status };
    }

    // 2. Query today's submitted/draft collections count and sums
    let subQuery = `
      SELECT 
        COUNT(c.id) AS count,
        COALESCE(SUM(c.kisti_amount), 0) AS installment,
        COALESCE(SUM(c.savings_amount), 0) AS savings
      FROM collections c
      JOIN members m ON m.id = c.member_id
      WHERE c.day_id = ? AND c.is_latest = 1
    `;
    const subParams = [day.id];
    if (user.role === 'collector') {
      subQuery += ' AND (m.collector_id = ? OR m.collector_id IS NULL)';
      subParams.push(user.id);
    } else if (filterCollectorId) {
      subQuery += ' AND m.collector_id = ?';
      subParams.push(parseInt(filterCollectorId, 10));
    }

    const [subRows] = await conn.query(subQuery, subParams);
    const submitted = {
      count: Number(subRows[0]?.count) || 0,
      installment: Number(subRows[0]?.installment) || 0,
      savings: Number(subRows[0]?.savings) || 0,
    };

    // 3. Query active members NOT yet submitted for this day
    const conditions = ['m.status = ?', 'm.joined_at <= ?', 'c.id IS NULL'];
    const params = [dateStr, dateStr, day.id, 'active', dateStr];

    if (user.role === 'collector') {
      conditions.push('(m.collector_id = ? OR m.collector_id IS NULL)');
      params.push(user.id);
    } else if (filterCollectorId) {
      conditions.push('m.collector_id = ?');
      params.push(parseInt(filterCollectorId, 10));
    }

    const whereClause = conditions.join(' AND ');

    const [rows] = await conn.query(
      `SELECT
        m.id AS member_id,
        m.name,
        m.member_code,
        COALESCE(m.daily_kisti, 0) AS expected_installment,
        COALESCE(m.daily_savings, 0) AS expected_savings,
        m.loan_amount,
        (
          SELECT COALESCE(SUM(col.kisti_amount), 0)
          FROM collections col
          JOIN collection_days cd ON cd.id = col.day_id
          WHERE col.member_id = m.id 
            AND cd.status = 'confirmed' 
            AND cd.collect_date < ?
            AND col.is_latest = 1
        ) AS total_installment,
        (
          SELECT COALESCE(SUM(col.savings_amount), 0)
          FROM collections col
          JOIN collection_days cd ON cd.id = col.day_id
          WHERE col.member_id = m.id 
            AND cd.status = 'confirmed' 
            AND cd.collect_date < ?
            AND col.is_latest = 1
        ) AS total_savings
       FROM members m
       LEFT JOIN collections c ON c.day_id = ? AND c.member_id = m.id AND c.is_latest = 1
       WHERE ${whereClause}
       ORDER BY m.id ASC`,
      params
    );

    // এই তারিখ পর্যন্ত (সেই দিনসহ) সঞ্চয় উত্তোলন বাদ, ঋণে সমন্বয় কিস্তিতে যোগ
    const adj = await withdrawalTotals(conn, { upTo: dateStr });
    const formattedRows = rows.map((r) => {
      const a = adj.get(Number(r.member_id)) || NO_WITHDRAWAL;
      return {
        member_id: r.member_id,
        name: r.name,
        member_code: r.member_code,
        expected_installment: Number(r.expected_installment) || 0,
        expected_savings: Number(r.expected_savings) || 0,
        loan_amount: Number(r.loan_amount) || 0,
        total_installment: (Number(r.total_installment) || 0) + a.loanAdjust,
        total_savings: (Number(r.total_savings) || 0) - a.withdrawn,
      };
    });

    return {
      day,
      rows: formattedRows,
      submitted,
    };
  });
}


/**
 * Saves or updates a single member collection:
 * Implements Rule 5 Versioning:
 * - When saved 1st time, creates record with status='draft', is_latest=1
 * - When edited from draft, marks old record as is_latest=0 (kept as audit trail) and inserts new row with status='draft', is_latest=1
 */
export async function collectSingle(dayId, { member_id, kisti_amount, savings_amount, amount, note, reason }, user) {
  return await withTransaction(async (conn) => {
    const [dayRows] = await conn.query(
      'SELECT id, collect_date, status FROM collection_days WHERE id = ? FOR UPDATE',
      [dayId]
    );

    if (dayRows.length === 0) {
      const err = new Error('কালেকশন শিট খুঁজে পাওয়া যায়নি।');
      err.status = 404;
      throw err;
    }

    const day = dayRows[0];
    if (day.status === 'confirmed') {
      const err = new Error('এই দিনটির কালেকশন ইতিমধ্যে নিশ্চিত করা হয়েছে। পরিবর্তনের জন্য অ্যাডমিন সংশোধন (correction) ব্যবহার করুন।');
      err.status = 409;
      throw err;
    }

    if (user.role === 'collector') {
      validateDateAccess(day.collect_date, user);
    }
    await assertCollectorOwnsMember(conn, member_id, user);

    const parsedKisti = kisti_amount !== undefined && kisti_amount !== null && !isNaN(Number(kisti_amount))
      ? Math.max(0, Number(kisti_amount))
      : 0;
    const parsedSavings = savings_amount !== undefined && savings_amount !== null && !isNaN(Number(savings_amount))
      ? Math.max(0, Number(savings_amount))
      : 0;
    const finalAmount = amount !== undefined && amount !== null && !isNaN(Number(amount)) && Number(amount) !== 0 && parsedKisti === 0 && parsedSavings === 0
      ? Math.max(0, Number(amount))
      : (parsedKisti + parsedSavings);

    // Check if an existing latest row exists
    const [existing] = await conn.query(
      'SELECT id FROM collections WHERE day_id = ? AND member_id = ? AND is_latest = 1 FOR UPDATE',
      [dayId, member_id]
    );

    if (existing.length > 0 && user.role !== 'admin') {
      const err = new Error('এই সদস্যের কালেকশন ইতিমধ্যে খসড়া হিসেবে জমা হয়েছে। পরিবর্তন শুধু অ্যাডমিন করতে পারবেন।');
      err.status = 403;
      throw err;
    }

    // Requirement 5: an edit keeps the old row as audit history and inserts a new draft version
    const { id: newId, member } = await writeCollectionVersion(conn, {
      dayId,
      memberId: member_id,
      kisti: parsedKisti,
      savings: parsedSavings,
      amount: finalAmount,
      note: note || null,
      status: 'draft',
      reason,
      userId: user.id,
    });

    // Retrieve inserted row with collector info
    const [newRow] = await conn.query(
      `SELECT c.*, u.name as collector_name, u.phone as collector_phone
       FROM collections c
       LEFT JOIN users u ON u.id = c.collected_by
       WHERE c.id = ?`,
      [newId]
    );

    return {
      success: true,
      message: `${member.name} এর কিস্তি ৳${parsedKisti} ও সঞ্চয় ৳${parsedSavings} (মোট ৳${finalAmount}) খসড়া হিসেবে সংরক্ষিত হয়েছে।`,
      collection: newRow[0],
    };
  });
}

/**
 * Returns revision history for a member on a specific collection day
 */
export async function getMemberCollectionHistory(dayId, memberId, user) {
  await assertCollectorOwnsMember(pool, memberId, user);

  const [rows] = await pool.query(
    `SELECT
       c.id, c.day_id, c.member_id,
       c.expected_amount, c.expected_kisti, c.expected_savings,
       c.kisti_amount, c.savings_amount, c.amount,
       c.note, c.status, c.is_latest, c.ref_id, c.reason, c.created_at, c.updated_at,
       u.id as collector_id, u.name as collector_name, u.phone as collector_phone,
       cb.name as created_by_name, ub.id as updated_by_id, ub.name as updated_by_name
     FROM collections c
     LEFT JOIN users u ON u.id = c.collected_by
     LEFT JOIN users cb ON cb.id = c.created_by
     LEFT JOIN users ub ON ub.id = c.updated_by
     WHERE c.day_id = ? AND c.member_id = ?
     ORDER BY c.id DESC`,
    [dayId, memberId]
  );

  return { history: rows };
}

/**
 * Batch update collections (e.g. Save all drafts):
 * Follows audit versioning logic.
 */
export async function updateCollections(dayId, items, userId) {
  return await withTransaction(async (conn) => {
    const [dayRows] = await conn.query(
      'SELECT status FROM collection_days WHERE id = ? FOR UPDATE',
      [dayId]
    );

    if (dayRows.length === 0) {
      const err = new Error('কালেকশন শিট খুঁজে পাওয়া যায়নি।');
      err.status = 404;
      throw err;
    }

    if (dayRows[0].status === 'confirmed') {
      const err = new Error('নিশ্চিত করা শিটের তথ্য খসড়া হিসেবে পরিবর্তন করা যাবে না।');
      err.status = 409;
      throw err;
    }

    for (const item of items) {
      const kisti = item.kisti_amount !== undefined && item.kisti_amount !== null && !isNaN(Number(item.kisti_amount))
        ? Math.max(0, Number(item.kisti_amount))
        : 0;
      const savings = item.savings_amount !== undefined && item.savings_amount !== null && !isNaN(Number(item.savings_amount))
        ? Math.max(0, Number(item.savings_amount))
        : 0;
      const total = item.amount !== undefined && item.amount !== null && !isNaN(Number(item.amount)) && Number(item.amount) !== 0 && kisti === 0 && savings === 0
        ? Math.max(0, Number(item.amount))
        : (kisti + savings);

      // Insert new revision (old row kept as 'edited')
      await writeCollectionVersion(conn, {
        dayId,
        memberId: item.member_id,
        kisti,
        savings,
        amount: total,
        note: item.note || null,
        status: 'draft',
        reason: item.reason,
        userId,
      });
    }

    return { success: true, message: 'খসড়া কালেকশন সংরক্ষিত হয়েছে।' };
  });
}

/**
 * Adds any active members who joined <= collect_date but are not in this day's sheet
 */
export async function addNewMembers(dayId, userId) {
  return await withTransaction(async (conn) => {
    const [dayRows] = await conn.query(
      'SELECT collect_date, status FROM collection_days WHERE id = ? FOR UPDATE',
      [dayId]
    );

    if (dayRows.length === 0) {
      const err = new Error('কালেকশন শিট পাওয়া যায়নি।');
      err.status = 404;
      throw err;
    }

    if (dayRows[0].status === 'confirmed') {
      const err = new Error('নিশ্চিত শিটে নতুন সদস্য যুক্ত করা যাবে না।');
      err.status = 409;
      throw err;
    }

    const collectDate = dayRows[0].collect_date;

    const [missingMembers] = await conn.query(
      `SELECT m.id, m.daily_amount FROM members m
       WHERE m.status = 'active' AND m.joined_at <= ?
         AND m.id NOT IN (SELECT member_id FROM collections WHERE day_id = ? AND is_latest = 1)`,
      [collectDate, dayId]
    );

    if (missingMembers.length === 0) {
      return { added: 0, message: 'যুক্ত করার মতো কোনো নতুন সদস্য পাওয়া যায়নি।' };
    }

    return {
      added: missingMembers.length,
      message: `${missingMembers.length} জন নতুন সদস্য শিটে অন্তর্ভুক্ত করা হয়েছে।`,
    };
  });
}

/**
 * Confirms collection sheet: POST /api/days/:id/confirm
 * - Only admin confirms; there is one sheet per day covering all collectors
 * - A confirmed day must be reopened before it can be confirmed again
 * - For any members remaining without a collection, records 0 amount as unpaid
 * - Updates latest records with status='submitted' (older drafts remain as audit history!)
 * - Updates collection_days with status='confirmed', total_amount
 * - Sends SMS notifications
 */
export async function confirmDay(dayId, user) {
  const result = await withTransaction(async (conn) => {
    const [dayRows] = await conn.query(
      'SELECT * FROM collection_days WHERE id = ? FOR UPDATE',
      [dayId]
    );

    if (dayRows.length === 0) {
      const err = new Error('কালেকশন শিট পাওয়া যায়নি।');
      err.status = 404;
      throw err;
    }

    if (user.role !== 'admin') {
      const err = new Error('শুধুমাত্র অ্যাডমিন দিনের কালেকশন শিট নিশ্চিত করতে পারেন।');
      err.status = 403;
      throw err;
    }

    const day = dayRows[0];
    if (day.status === 'confirmed') {
      const err = new Error('এই দিনটির কালেকশন শিট ইতিমধ্যে নিশ্চিত করা হয়েছে।');
      err.status = 409;
      throw err;
    }

    // Auto-record 0 amount for members who had no collection saved today
    const [uncollectedMembers] = await conn.query(
      `SELECT m.id, m.daily_amount, m.daily_kisti, m.daily_savings FROM members m
       WHERE m.status = 'active' AND m.joined_at <= ?
         AND m.id NOT IN (
           SELECT member_id FROM collections WHERE day_id = ? AND is_latest = 1
         )`,
      [day.collect_date, dayId]
    );

    if (uncollectedMembers.length > 0) {
      for (const m of uncollectedMembers) {
        await conn.query(
          `INSERT INTO collections (
            day_id, member_id, expected_amount, expected_kisti, expected_savings,
            kisti_amount, savings_amount, amount, note,
            status, is_latest, collected_by, created_by, updated_by, created_at
          ) VALUES (?, ?, ?, ?, ?, 0, 0, 0, 'অনুপস্থিত / দেননি', 'submitted', 1, ?, ?, ?, NOW())`,
          [dayId, m.id, m.daily_amount || 0, m.daily_kisti || 0, m.daily_savings || 0, user.id, user.id, user.id]
        );
      }
    }

    // Update all active latest drafts for this day to submitted
    await conn.query(
      `UPDATE collections
       SET status = 'submitted'
       WHERE day_id = ? AND is_latest = 1 AND status = 'draft'`,
      [dayId]
    );

    // Compute sum of collected amounts
    const [sumRow] = await conn.query(
      `SELECT COALESCE(SUM(amount), 0) as total 
       FROM collections 
       WHERE day_id = ? AND is_latest = 1 AND status = 'submitted'`,
      [dayId]
    );
    const totalAmount = Number(sumRow[0].total);

    // Update day to confirmed
    await conn.query(
      `UPDATE collection_days
       SET status = 'confirmed', total_amount = ?, confirmed_by = ?, confirmed_at = NOW()
       WHERE id = ?`,
      [totalAmount, user.id, dayId]
    );

    // Read settings for SMS template
    const settings = await getSettingsMap(conn);
    const template = settings.sms_template || DEFAULT_SMS_TEMPLATE;
    const orgName = settings.org_short || settings.org_name || 'সবুজ বাংলা';

    // Get collection rows with amount > 0
    const [paidRows] = await conn.query(
      `SELECT c.member_id, c.amount, c.kisti_amount, c.savings_amount,
              m.name, m.phone, m.member_code, m.loan_amount
       FROM collections c
       JOIN members m ON m.id = c.member_id
       WHERE c.day_id = ? AND c.amount > 0 AND c.is_latest = 1`,
      [dayId]
    );

    let smsQueued = 0;
    let smsSkipped = 0;

    for (const row of paidRows) {
      // সদস্যের এ পর্যন্ত নিশ্চিত মোট জমা, মোট কিস্তি ও মোট সঞ্চয় (আজকের দিনসহ)
      const [totRow] = await conn.query(
        `SELECT COALESCE(SUM(c.amount), 0) AS total,
                COALESCE(SUM(c.kisti_amount), 0) AS kisti,
                COALESCE(SUM(c.savings_amount), 0) AS savings
         FROM collections c
         JOIN collection_days d ON d.id = c.day_id
         WHERE c.member_id = ? AND d.status = 'confirmed' AND c.is_latest = 1`,
        [row.member_id]
      );
      const memberTotal = Number(totRow[0].total);
      const adj = (await withdrawalTotals(conn, { memberId: row.member_id })).get(Number(row.member_id)) || NO_WITHDRAWAL;
      const loanDue = Math.max(Number(row.loan_amount) - Number(totRow[0].kisti) - adj.loanAdjust, 0);
      const totalSavings = Number(totRow[0].savings) - adj.withdrawn;

      // ভুল নম্বরে SMS পাঠালে টাকা খরচ হয় কিন্তু কেউ পায় না — তাই queue-তেই ঢোকাই না
      const phone = String(row.phone || '').replace(/\D/g, '');
      if (!/^01[3-9]\d{8}$/.test(phone)) {
        smsSkipped++;
        continue;
      }

      const message = renderDailySms(template, {
        collectDate: dayjs(day.collect_date),
        name: row.name,
        member_code: row.member_code,
        kisti: Math.round(row.kisti_amount),
        savings: Math.round(row.savings_amount),
        loan_due: Math.round(loanDue),
        total_savings: Math.round(totalSavings),
        amount: Math.round(row.amount),
        total: Math.round(memberTotal),
        org: orgName,
      });

      const [existingSms] = await conn.query(
        'SELECT id FROM sms_logs WHERE day_id = ? AND member_id = ?',
        [dayId, row.member_id]
      );

      if (existingSms.length === 0) {
        await conn.query(
          `INSERT INTO sms_logs (member_id, phone, message, status, day_id)
           VALUES (?, ?, ?, 'pending', ?)`,
          [row.member_id, phone, message, dayId]
        );
        smsQueued++;
      }
    }

    return {
      total: totalAmount,
      smsQueued,
      smsSkipped,
      message:
        `কালেকশন শিট সফলভাবে নিশ্চিত করা হয়েছে। মোট কালেকশন: ৳${totalAmount}। ` +
        `${smsQueued}টি SMS অপেক্ষমাণ তালিকায় গেছে, SMS পাতা থেকে পাঠান।` +
        (smsSkipped > 0 ? ` ${smsSkipped} জনের মোবাইল নম্বর সঠিক নয়, তাদের SMS যাবে না।` : ''),
    };
  });

  return result;
}

/**
 * Re-opens a confirmed day: POST /api/days/:id/reopen (Admin only)
 */
export async function reopenDay(dayId, user) {
  return await withTransaction(async (conn) => {
    const [dayRows] = await conn.query(
      'SELECT * FROM collection_days WHERE id = ? FOR UPDATE',
      [dayId]
    );

    if (dayRows.length === 0) {
      const err = new Error('কালেকশন শিট পাওয়া যায়নি।');
      err.status = 404;
      throw err;
    }

    await conn.query(
      `UPDATE collection_days
       SET status = 'draft', confirmed_by = NULL, confirmed_at = NULL
       WHERE id = ?`,
      [dayId]
    );

    await conn.query(
      `UPDATE collections
       SET status = 'draft'
       WHERE day_id = ? AND is_latest = 1`,
      [dayId]
    );

    return { success: true, message: 'কালেকশন শিট পুনরায় খসড়া (ড্রাফট) করা হয়েছে।' };
  });
}

/**
 * Corrects a confirmed collection row: POST /api/collections/:id/correct (Admin only)
 */
export async function correctCollection(collectionId, { kisti_amount, savings_amount }, reason, userId) {
  return await withTransaction(async (conn) => {
    const [colRows] = await conn.query(
      `SELECT
        c.*,
        d.id as day_id,
        d.collect_date,
        d.status as day_status,
        m.name as member_name,
        m.phone as member_phone
       FROM collections c
       JOIN collection_days d ON d.id = c.day_id
       JOIN members m ON m.id = c.member_id
       WHERE c.id = ? FOR UPDATE`,
      [collectionId]
    );

    if (colRows.length === 0) {
      const err = new Error('কালেকশন রেকর্ড পাওয়া যায়নি।');
      err.status = 404;
      throw err;
    }

    const col = colRows[0];
    if (col.day_status !== 'confirmed') {
      const err = new Error('শুধুমাত্র নিশ্চিত (confirmed) শিটের তথ্যে সংশোধন প্রযোজ্য। খসড়া সরাসরি এডিট করা যায়।');
      err.status = 400;
      throw err;
    }

    if (col.is_latest !== 1) {
      const err = new Error('এটি পুরোনো রেকর্ড। শুধু সর্বশেষ রেকর্ড সংশোধন করা যায়।');
      err.status = 409;
      throw err;
    }

    const oldAmount = Number(col.amount);
    const newKisti = Number(kisti_amount);
    const newSav = Number(savings_amount);

    if (isNaN(newKisti) || newKisti < 0 || isNaN(newSav) || newSav < 0) {
      const err = new Error('কিস্তি ও সঞ্চয় অবশ্যই 0 বা তার বেশি বৈধ সংখ্যা হতে হবে।');
      err.status = 400;
      throw err;
    }
    const parsedNewAmount = newKisti + newSav;

    // 1. Insert into collection_corrections (day report lists corrections from here)
    await conn.query(
      `INSERT INTO collection_corrections (collection_id, old_amount, new_amount, reason, corrected_by)
       VALUES (?, ?, ?, ?, ?)`,
      [collectionId, oldAmount, parsedNewAmount, reason, userId]
    );

    // 2–3. Old row → 'edited', new submitted row with kisti & savings kept separately
    await writeCollectionVersion(conn, {
      dayId: col.day_id,
      memberId: col.member_id,
      kisti: newKisti,
      savings: newSav,
      amount: parsedNewAmount,
      note: col.note,
      status: 'submitted',
      reason,
      userId,
    });

    // 4. Update collection_days total_amount
    const [newTotalRow] = await conn.query(
      `SELECT COALESCE(SUM(amount), 0) as total 
       FROM collections 
       WHERE day_id = ? AND is_latest = 1 AND status = 'submitted'`,
      [col.day_id]
    );
    await conn.query(
      'UPDATE collection_days SET total_amount = ? WHERE id = ?',
      [Number(newTotalRow[0].total), col.day_id]
    );

    // 5. Calculate member's new total savings
    const [totRow] = await conn.query(
      `SELECT COALESCE(SUM(c.amount), 0) as total
       FROM collections c
       JOIN collection_days d ON d.id = c.day_id
       WHERE c.member_id = ? AND d.status = 'confirmed' AND c.is_latest = 1`,
      [col.member_id]
    );
    const updatedMemberTotal = Number(totRow[0].total);

    // 6. Queue correction SMS
    const settings = await getSettingsMap(conn);
    const orgName = settings.org_short || settings.org_name || 'সবুজ বাংলা';
    const correctionMessage = `${col.member_name}, আপনার ${dayjs(col.collect_date).format('DD/MM/YYYY')} তারিখের জমা সংশোধন করে কিস্তি ৳${Math.round(newKisti)} ও সঞ্চয় ৳${Math.round(newSav)} করা হয়েছে। বর্তমান মোট জমা ৳${Math.round(updatedMemberTotal)}। -${orgName}`;

    await conn.query(
      `INSERT INTO sms_logs (member_id, phone, message, status, attempts, next_try_at, day_id)
       VALUES (?, ?, ?, 'pending', 0, NOW(), ?)`,
      [col.member_id, col.member_phone, correctionMessage, col.day_id]
    );

    return {
      success: true,
      oldAmount,
      newAmount: parsedNewAmount,
      kistiAmount: newKisti,
      savingsAmount: newSav,
      memberTotal: updatedMemberTotal,
      message: 'কালেকশন সফলভাবে সংশোধন করা হয়েছে এবং সংশোধিত SMS কিউতে যুক্ত করা হয়েছে।',
    };
  });
}

/**
 * Retries failed SMS for a specific day: POST /api/days/:id/retry-sms (Admin only)
 */
export async function retryDaySms(dayId) {
  const [result] = await pool.query(
    `UPDATE sms_logs
     SET status = 'pending', attempts = 0, next_try_at = NOW()
     WHERE day_id = ? AND status IN ('failed', 'sending')`,
    [dayId]
  );

  return {
    affectedRows: result.affectedRows,
    message: `${result.affectedRows} টি SMS আবার অপেক্ষমাণ তালিকায় নেওয়া হয়েছে। SMS পাতা থেকে পাঠান।`,
  };
}

/**
 * GET day print sheet:
 * সব যোগ্য সদস্যের তালিকা (টাকা দিক বা না দিক), আজকের জমা (না দিলে null),
 * ঋণ ও সঞ্চয়ের হিসাব এবং সমিতির নাম/লোগো — প্রিন্ট/PDF শিটের জন্য।
 * কোনো দিন না থাকলে নতুন দিন তৈরি করে না, শুধু খালি শিট দেয়।
 */
export async function getDayPrintSheet(dateStr, user, filterCollectorId = null) {
  validateDateAccess(dateStr, user);

  const [dayRows] = await pool.query(
    'SELECT id, status FROM collection_days WHERE collect_date = ?',
    [dateStr]
  );
  const day = dayRows[0] ? { id: dayRows[0].id, status: dayRows[0].status } : null;
  const dayId = day?.id ?? 0;

  const conditions = ["m.status = 'active'", 'm.joined_at <= ?'];
  const params = [dayId, dateStr, dateStr];
  if (user.role === 'collector') {
    conditions.push('(m.collector_id = ? OR m.collector_id IS NULL)');
    params.push(user.id);
  } else if (filterCollectorId) {
    conditions.push('m.collector_id = ?');
    params.push(parseInt(filterCollectorId, 10));
  }

  // আগের হিসাব = এই তারিখের আগের নিশ্চিত দিনগুলোর যোগফল; এর সাথে আজকের জমা যোগ হবে
  // (পুরোনো তারিখের শিট প্রিন্ট করলে পরের দিনের জমা যেন না ঢোকে)
  const [rows] = await pool.query(
    `SELECT
       m.id AS member_id, m.member_code, m.name, m.loan_amount,
       m.daily_kisti AS expected_installment, m.daily_savings AS expected_savings,
       c.id AS collection_id, c.kisti_amount, c.savings_amount,
       COALESCE(prev.kisti, 0) AS prev_installment,
       COALESCE(prev.savings, 0) AS prev_savings
     FROM members m
     LEFT JOIN collections c ON c.day_id = ? AND c.member_id = m.id AND c.is_latest = 1
     LEFT JOIN (
       SELECT col.member_id, SUM(col.kisti_amount) AS kisti, SUM(col.savings_amount) AS savings
       FROM collections col
       JOIN collection_days cd ON cd.id = col.day_id
       WHERE cd.status = 'confirmed' AND col.is_latest = 1 AND cd.collect_date < ?
       GROUP BY col.member_id
     ) prev ON prev.member_id = m.id
     WHERE ${conditions.join(' AND ')}
     ORDER BY m.id ASC`,
    params
  );

  const settings = await getSettingsMap();
  // প্রিন্ট শিটে এই তারিখ পর্যন্ত সঞ্চয় উত্তোলন বাদ, ঋণে সমন্বয় কিস্তিতে যোগ
  const adj = await withdrawalTotals(pool, { upTo: dateStr });

  return {
    org: {
      name: settings.org_name || 'সবুজ বাংলা সমবায় সমিতি লিঃ',
      address: settings.org_address || '',
      phone: settings.org_phone || '',
      logo: settings.logo_path || '/logo.png',
    },
    date: dateStr,
    day,
    collector: user.role === 'collector' ? user.name : null,
    rows: rows.map((r) => ({
      member_id: r.member_id,
      member_code: r.member_code,
      name: r.name,
      loan_amount: Number(r.loan_amount) || 0,
      expected_installment: Number(r.expected_installment) || 0,
      expected_savings: Number(r.expected_savings) || 0,
      collected: r.collection_id != null,
      installment: r.collection_id != null ? Number(r.kisti_amount) || 0 : null,
      savings: r.collection_id != null ? Number(r.savings_amount) || 0 : null,
      prev_installment: (Number(r.prev_installment) || 0) + (adj.get(Number(r.member_id)) || NO_WITHDRAWAL).loanAdjust,
      prev_savings: (Number(r.prev_savings) || 0) - (adj.get(Number(r.member_id)) || NO_WITHDRAWAL).withdrawn,
    })),
  };
}

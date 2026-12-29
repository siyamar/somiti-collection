import pool from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { addLoanRow, LOAN_STATUS_COLUMNS } from './loanService.js';
import { withdrawnSql, withdrawalTotals, NO_WITHDRAWAL } from './savingsSql.js';

/**
 * Throws 409 if the given member code is already used by another member
 * @param {import('mysql2/promise').PoolConnection | typeof pool} db
 */
async function assertMemberCodeFree(db, memberCode, excludeId = null) {
  const [rows] = await db.query(
    'SELECT id, name FROM members WHERE member_code = ?' + (excludeId ? ' AND id != ?' : ''),
    excludeId ? [memberCode, excludeId] : [memberCode]
  );
  if (rows.length > 0) {
    const err = new Error(`এই সদস্য আইডি (${memberCode}) ইতিমধ্যে সদস্য ${rows[0].name} এর জন্য ব্যবহৃত হয়েছে।`);
    err.status = 409;
    throw err;
  }
}

function today() {
  return new Date().toISOString().split('T')[0];
}

/**
 * Creates a new member. Member code (ID) is entered by hand and must be unique.
 */
// জামিনদারের সদস্য কোড দিলে সেই সদস্য থাকতে হবে, আর নিজে নিজের জামিনদার হতে পারবে না
async function assertGuarantorMember(db, guarantorCode, ownCode) {
  if (!guarantorCode) return;
  if (ownCode && guarantorCode === ownCode) {
    const err = new Error('সদস্য নিজে নিজের জামিনদার হতে পারবেন না।');
    err.status = 400;
    throw err;
  }
  const [rows] = await db.query('SELECT id FROM members WHERE member_code = ?', [guarantorCode]);
  if (rows.length === 0) {
    const err = new Error(`জামিনদারের সদস্য কোড (${guarantorCode}) দিয়ে কোনো সদস্য পাওয়া যায়নি।`);
    err.status = 400;
    throw err;
  }
}

export async function createMember(memberData, createdBy) {
  return await withTransaction(async (conn) => {
    await assertMemberCodeFree(conn, memberData.member_code);
    await assertGuarantorMember(conn, memberData.guarantor_member_code, memberData.member_code);

    // Check if phone already registered
    const [existing] = await conn.query(
      'SELECT id, member_code, name FROM members WHERE phone = ?',
      [memberData.phone]
    );

    if (existing.length > 0) {
      const err = new Error(`এই মোবাইল নম্বরটি (${memberData.phone}) ইতিমধ্যে সদস্য ${existing[0].name} (${existing[0].member_code}) এর জন্য ব্যবহৃত হয়েছে।`);
      err.status = 409;
      throw err;
    }

    // Check NID if provided
    if (memberData.nid) {
      const [nidExisting] = await conn.query(
        'SELECT id, member_code, name FROM members WHERE nid = ?',
        [memberData.nid]
      );
      if (nidExisting.length > 0) {
        const err = new Error(`এই NID নম্বরটি (${memberData.nid}) ইতিমধ্যে সদস্য ${nidExisting[0].name} (${nidExisting[0].member_code}) এর জন্য ব্যবহৃত হয়েছে।`);
        err.status = 409;
        throw err;
      }
    }

    const memberCode = memberData.member_code;
    const joinedAt = memberData.joined_at || today();
    // ফর্মে মাঠকর্মী বাছলে সেটাই, না বাছলে খালি (NULL), ভর্তিকারীর id বসানো হয় না
    const collectorId = memberData.collector_id || null;

    const [result] = await conn.query(
      `INSERT INTO members (
        member_code, name, phone, nid, area, address,
        nominee_name, nominee_phone,
        guarantor_name, guarantor_relation, guarantor_phone, guarantor_nid, guarantor_member_code,
        guarantor_photo_path, daily_amount, loan_amount, photo_path,
        status, joined_at, collector_id, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [
        memberCode,
        memberData.name,
        memberData.phone,
        memberData.nid || null,
        memberData.area || '',
        memberData.address || null,
        memberData.nominee_name || null,
        memberData.nominee_phone || null,
        memberData.guarantor_name || null,
        memberData.guarantor_relation || null,
        memberData.guarantor_phone || null,
        memberData.guarantor_nid || null,
        memberData.guarantor_member_code || null,
        memberData.guarantor_photo_path || null,
        memberData.daily_amount || 0,
        0,
        memberData.photo_path || null,
        joinedAt,
        collectorId,
        createdBy,
      ]
    );

    // ভর্তির সময় ঋণ দেওয়া হলে সেটাও ঋণের রেকর্ডে যায় (loan_amount সেখান থেকেই হিসাব হয়)
    const loanAmount = Number(memberData.loan_amount) || 0;
    if (loanAmount > 0) {
      await addLoanRow(conn, result.insertId, { amount: loanAmount, given_at: joinedAt, note: 'ভর্তির সময়ের ঋণ' }, createdBy);
    }

    return {
      id: result.insertId,
      member_code: memberCode,
      ...memberData,
      member_code: memberCode,
      joined_at: joinedAt,
      collector_id: collectorId,
      status: 'active',
      created_by: createdBy,
    };
  });
}

/**
 * Retrieves members with search, filters, pagination and calculated total savings
 */
export async function getMembers({ q, area, status, collector_id, page = 1, limit = 15, user }) {
  const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);
  const conditions = [];
  const params = [];

  if (q && q.trim()) {
    const term = `%${q.trim()}%`;
    conditions.push('(m.name LIKE ? OR m.member_code LIKE ? OR m.phone LIKE ? OR m.nid LIKE ?)');
    params.push(term, term, term, term);
  }

  if (area && area.trim()) {
    conditions.push('m.area = ?');
    params.push(area.trim());
  }

  if (status && status !== 'all') {
    conditions.push('m.status = ?');
    params.push(status);
  }

  if (user?.role === 'collector') {
    conditions.push('(m.collector_id = ? OR m.collector_id IS NULL)');
    params.push(user.id);
  } else if (collector_id) {
    conditions.push('m.collector_id = ?');
    params.push(collector_id);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Count total matching
  const [countResult] = await pool.query(
    `SELECT COUNT(*) as total FROM members m ${whereClause}`,
    params
  );
  const total = countResult[0].total;

  // Retrieve members with calculated savings (Rule 2)
  const query = `
    SELECT
      m.id,
      m.member_code,
      m.name,
      m.phone,
      m.nid,
      m.area,
      m.address,
      m.nominee_name,
      m.nominee_phone,
      m.guarantor_name,
      m.guarantor_relation,
      m.guarantor_phone,
      m.guarantor_nid,
      m.guarantor_member_code,
      m.guarantor_photo_path,
      m.daily_amount,
      m.daily_kisti,
      m.daily_savings,
      m.loan_amount,
      m.photo_path,
      m.status,
      m.joined_at,
      m.collector_id,
      u_col.name AS collector_name,
      m.created_at,
      u.name AS creator_name,
      ${LOAN_STATUS_COLUMNS},
      (
        -- শুধু সঞ্চয় অংশ; ঋণের কিস্তি সঞ্চয় নয়
        SELECT COALESCE(SUM(c.savings_amount), 0)
        FROM collections c
        JOIN collection_days d ON d.id = c.day_id
        WHERE c.member_id = m.id AND d.status = 'confirmed' AND c.is_latest = 1
      ) - ${withdrawnSql('m.id')} AS total_savings,
      (
        SELECT MAX(d.collect_date)
        FROM collections c
        JOIN collection_days d ON d.id = c.day_id
        WHERE c.member_id = m.id AND c.amount > 0 AND d.status = 'confirmed' AND c.is_latest = 1
      ) AS last_paid_date
    FROM members m
    LEFT JOIN users u ON u.id = m.created_by
    LEFT JOIN users u_col ON u_col.id = m.collector_id
    ${whereClause}
    ORDER BY m.id DESC
    LIMIT ? OFFSET ?
  `;

  const [rows] = await pool.query(query, [...params, parseInt(limit, 10), offset]);

  // Also get quick stats (total active, total inactive)
  const [statsRows] = await pool.query(`
    SELECT
      COUNT(*) AS total_count,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_count,
      SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) AS inactive_count
    FROM members
  `);

  return {
    members: rows,
    pagination: {
      total,
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
      totalPages: Math.ceil(total / parseInt(limit, 10)) || 1,
    },
    stats: {
      total: statsRows[0]?.total_count || 0,
      active: statsRows[0]?.active_count || 0,
      inactive: statsRows[0]?.inactive_count || 0,
    },
  };
}

/**
 * Retrieves a single member by ID with calculated total savings and collection stats
 */
export async function getMemberById(id) {
  const query = `
    SELECT
      m.*,
      u.name AS creator_name,
      u_col.name AS collector_name,
      ${LOAN_STATUS_COLUMNS},
      (
        -- শুধু সঞ্চয় অংশ; ঋণের কিস্তি সঞ্চয় নয়
        SELECT COALESCE(SUM(c.savings_amount), 0)
        FROM collections c
        JOIN collection_days d ON d.id = c.day_id
        WHERE c.member_id = m.id AND d.status = 'confirmed' AND c.is_latest = 1
      ) - ${withdrawnSql('m.id')} AS total_savings,
      (
        SELECT COUNT(*)
        FROM collections c
        JOIN collection_days d ON d.id = c.day_id
        WHERE c.member_id = m.id AND c.amount > 0 AND d.status = 'confirmed' AND c.is_latest = 1
      ) AS total_paid_days,
      (
        SELECT MAX(d.collect_date)
        FROM collections c
        JOIN collection_days d ON d.id = c.day_id
        WHERE c.member_id = m.id AND c.amount > 0 AND d.status = 'confirmed' AND c.is_latest = 1
      ) AS last_paid_date
    FROM members m
    LEFT JOIN users u ON u.id = m.created_by
    LEFT JOIN users u_col ON u_col.id = m.collector_id
    WHERE m.id = ?
  `;

  const [rows] = await pool.query(query, [id]);
  if (rows.length === 0) {
    const err = new Error('সদস্য খুঁজে পাওয়া যায়নি।');
    err.status = 404;
    throw err;
  }

  return rows[0];
}

/**
 * Updates member info
 */
export async function updateMember(id, data) {
  const member = await getMemberById(id);

  if (data.member_code && data.member_code !== member.member_code) {
    await assertMemberCodeFree(pool, data.member_code, id);
  }

  await assertGuarantorMember(pool, data.guarantor_member_code, data.member_code || member.member_code);

  // Check unique phone for other members
  if (data.phone && data.phone !== member.phone) {
    const [existing] = await pool.query(
      'SELECT id, name FROM members WHERE phone = ? AND id != ?',
      [data.phone, id]
    );
    if (existing.length > 0) {
      const err = new Error(`এই মোবাইল নম্বরটি অন্য সদস্যের (${existing[0].name}) জন্য ব্যবহৃত হয়েছে।`);
      err.status = 409;
      throw err;
    }
  }

  // Check unique NID
  if (data.nid && data.nid !== member.nid) {
    const [nidExisting] = await pool.query(
      'SELECT id, name FROM members WHERE nid = ? AND id != ?',
      [data.nid, id]
    );
    if (nidExisting.length > 0) {
      const err = new Error(`এই NID নম্বরটি অন্য সদস্যের (${nidExisting[0].name}) জন্য ব্যবহৃত হয়েছে।`);
      err.status = 409;
      throw err;
    }
  }

  const newCollectorId = data.collector_id !== undefined ? (data.collector_id || null) : member.collector_id;

  await pool.query(
    `UPDATE members SET
      member_code = ?,
      name = ?,
      phone = ?,
      nid = ?,
      area = ?,
      address = ?,
      nominee_name = ?,
      nominee_phone = ?,
      guarantor_name = ?,
      guarantor_relation = ?,
      guarantor_phone = ?,
      guarantor_nid = ?,
      guarantor_member_code = ?,
      guarantor_photo_path = COALESCE(?, guarantor_photo_path),
      daily_amount = ?,
      loan_amount = ?,
      photo_path = COALESCE(?, photo_path),
      joined_at = ?,
      collector_id = ?
    WHERE id = ?`,
    [
      data.member_code || member.member_code,
      data.name,
      data.phone,
      data.nid || null,
      data.area || '',
      data.address || null,
      data.nominee_name || null,
      data.nominee_phone || null,
      data.guarantor_name || null,
      data.guarantor_relation || null,
      data.guarantor_phone || null,
      data.guarantor_nid || null,
      data.guarantor_member_code || null,
      data.guarantor_photo_path || null,
      data.daily_amount ?? member.daily_amount,
      member.loan_amount, // ঋণ শুধু ঋণ প্রদান/মোছার মাধ্যমে বদলায়
      data.photo_path || null,
      data.joined_at || member.joined_at,
      newCollectorId,
      id,
    ]
  );

  return await getMemberById(id);
}

/**
 * Updates member status (Rule 7: Never delete, set inactive)
 */
export async function updateMemberStatus(id, status) {
  await getMemberById(id);

  if (!['active', 'inactive'].includes(status)) {
    const err = new Error('স্ট্যাটাস শুধুমাত্র active অথবা inactive হতে পারে।');
    err.status = 400;
    throw err;
  }

  await pool.query('UPDATE members SET status = ? WHERE id = ?', [status, id]);
  return { id, status };
}

/**
 * Returns member transactions with running total via SQL SUM() OVER
 */
export async function getMemberTransactions(memberId, from, to) {
  await getMemberById(memberId);

  const conditions = [
    'c.member_id = ?',
    "d.status = 'confirmed'",
  ];
  const params = [memberId];

  if (from) {
    conditions.push('d.collect_date >= ?');
    params.push(from);
  }

  if (to) {
    conditions.push('d.collect_date <= ?');
    params.push(to);
  }

  const query = `
    SELECT
      t.*
    FROM (
      SELECT
        d.id AS day_id,
        d.collect_date,
        c.id AS collection_id,
        c.expected_amount,
        c.expected_kisti,
        c.expected_savings,
        c.kisti_amount,
        c.savings_amount,
        c.amount,
        c.note,
        c.reason,
        c.updated_at,
        SUM(c.amount) OVER (
          ORDER BY d.collect_date ASC, c.id ASC
        ) AS running_total,
        SUM(c.kisti_amount) OVER (
          ORDER BY d.collect_date ASC, c.id ASC
        ) AS running_kisti,
        SUM(c.savings_amount) OVER (
          ORDER BY d.collect_date ASC, c.id ASC
        ) AS running_savings
      FROM collections c
      JOIN collection_days d ON d.id = c.day_id
      -- শুধু সর্বশেষ ভার্সন; বদলানো পুরোনো সারি (is_latest = 0) হিসাবে আসবে না
      WHERE c.member_id = ? AND d.status = 'confirmed' AND c.is_latest = 1
    ) t
    ${from || to ? `WHERE ${from ? 't.collect_date >= ?' : ''} ${from && to ? 'AND' : ''} ${to ? 't.collect_date <= ?' : ''}` : ''}
    ORDER BY t.collect_date DESC, t.collection_id DESC
  `;

  // We build params for inner and outer if filtering
  const queryParams = [memberId];
  if (from) queryParams.push(from);
  if (to) queryParams.push(to);

  const [rows] = await pool.query(query, queryParams);
  return rows;
}

/** সদস্যের মোট active সঞ্চয় উত্তোলন ও ঋণে সমন্বয় */
export async function getMemberWithdrawalTotals(memberId) {
  const map = await withdrawalTotals(pool, { memberId });
  return map.get(memberId) || NO_WITHDRAWAL;
}

/**
 * Retrieves all distinct areas
 */
export async function getAreas() {
  const [rows] = await pool.query(
    `SELECT DISTINCT area FROM members WHERE area IS NOT NULL AND area != '' ORDER BY area ASC`
  );
  return rows.map((r) => r.area);
}

import pool from '../db/pool.js';
import { sendSmsBatch } from './smsSender.js';
import { getSettings } from './settingsService.js';

/**
 * Retrieves paginated SMS logs with member details and status filters
 */
export async function getSmsLogs({ status, page = 1, limit = 20 }) {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (pageNum - 1) * limitNum;

  const conditions = [];
  const params = [];

  if (status && ['pending', 'sending', 'sent', 'failed'].includes(status)) {
    conditions.push('s.status = ?');
    params.push(status);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // Get total count
  const [countResult] = await pool.query(
    `SELECT COUNT(*) as total FROM sms_logs s ${whereClause}`,
    params
  );
  const total = Number(countResult[0]?.total || 0);

  // Fetch records
  const [rows] = await pool.query(
    `SELECT 
       s.id,
       s.member_id,
       s.phone,
       s.message,
       s.status,
       s.attempts,
       s.next_try_at,
       s.gateway_response,
       s.day_id,
       s.created_at,
       s.sent_at,
       m.name as member_name,
       m.member_code,
       cd.collect_date
     FROM sms_logs s
     LEFT JOIN members m ON m.id = s.member_id
     LEFT JOIN collection_days cd ON cd.id = s.day_id
     ${whereClause}
     ORDER BY s.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limitNum, offset]
  );

  return {
    items: rows,
    pagination: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum) || 1,
    },
  };
}

/**
 * অবস্থা অনুযায়ী SMS-এর সংখ্যা (অপেক্ষমাণ, ব্যর্থ ইত্যাদি)
 */
export async function getSmsSummary() {
  const [rows] = await pool.query(
    'SELECT status, COUNT(*) AS count FROM sms_logs GROUP BY status'
  );
  const summary = { pending: 0, sending: 0, sent: 0, failed: 0 };
  for (const r of rows) summary[r.status] = Number(r.count);
  return summary;
}

/**
 * বাটন চাপলে অপেক্ষমাণ বা ব্যর্থ তালিকা থেকে নির্দিষ্ট সংখ্যক SMS পাঠায়
 */
export async function sendBatch({ status, limit }) {
  const result = await sendSmsBatch({ status, limit });

  let message;
  if (result.picked === 0) {
    message = status === 'failed' ? 'কোনো ব্যর্থ SMS নেই।' : 'পাঠানোর মতো কোনো SMS নেই।';
  } else {
    message = `${result.sent}টি SMS পাঠানো হয়েছে`;
    if (result.failed > 0) message += `, ${result.failed}টি যায়নি (ব্যর্থ তালিকায় আছে)`;
    message += `। বাকি আছে ${result.remaining}টি।`;
  }

  return { success: true, ...result, message };
}

/**
 * একটা ব্যর্থ SMS এখনই আবার পাঠায়
 */
export async function retrySms(smsId) {
  const result = await sendSmsBatch({ status: 'failed', ids: [smsId] });

  if (result.picked === 0) {
    const err = new Error('ব্যর্থ তালিকায় এই SMS খুঁজে পাওয়া যায়নি।');
    err.status = 404;
    throw err;
  }

  return {
    success: result.sent === 1,
    ...result,
    message: result.sent === 1 ? 'SMS পাঠানো হয়েছে।' : 'এবারও SMS যায়নি। কারণ তালিকায় দেখুন।',
  };
}

/**
 * Sends collection reminders to an array of member IDs
 */
export async function queueReminders({ memberIds }) {
  if (!Array.isArray(memberIds) || memberIds.length === 0) {
    const err = new Error('কমপক্ষে একজন সদস্য নির্বাচন করুন।');
    err.status = 400;
    throw err;
  }

  const [members] = await pool.query(
    `SELECT id, name, phone, member_code FROM members WHERE id IN (?) AND status = 'active'`,
    [memberIds]
  );

  if (members.length === 0) {
    const err = new Error('সক্রিয় সদস্য পাওয়া যায়নি।');
    err.status = 404;
    throw err;
  }

  const settings = await getSettings(false);
  const orgName = settings.org_short || settings.org_name || 'সবুজ বাংলা';

  let queued = 0;
  for (const m of members) {
    const cleanPhone = String(m.phone || '').replace(/\D/g, '');
    if (!/^01[3-9]\d{8}$/.test(cleanPhone)) continue;
    const message = `${m.name}, সবুজ বাংলা সমবায় সমিতিতে আপনার দৈনিক সঞ্চয় জমা বকেয়া রয়েছে। অনুগ্রহ করে আপনার কিস্তি পরিশোধ করুন। -${orgName}`;

    await pool.query(
      `INSERT INTO sms_logs (member_id, phone, message, status, attempts, next_try_at)
       VALUES (?, ?, ?, 'pending', 0, NOW())`,
      [m.id, cleanPhone, message]
    );
    queued++;
  }

  return {
    success: true,
    queuedCount: queued,
    message: `${queued} জন সদস্যের কাছে বকেয়া রিমাইন্ডার SMS অপেক্ষমাণ তালিকায় যোগ হয়েছে। SMS পাতা থেকে পাঠান।`,
  };
}

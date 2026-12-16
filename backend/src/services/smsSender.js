import pool from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { sendSms } from './sms/gateway.js';

// এক ক্লিকে সর্বোচ্চ কয়টা SMS যাবে
export const MAX_BATCH_SIZE = 50;

let skipLockedSupported = true;

/**
 * সার্ভার চালুর সময় 'sending' অবস্থায় আটকে থাকা SMS আবার 'pending' করে দেয়।
 * পাঠানোর মাঝখানে সার্ভার বন্ধ হলে এগুলো না হলে চিরকাল আটকে থাকত।
 */
export async function resetStaleSending() {
  try {
    const [res] = await pool.query(
      "UPDATE sms_logs SET status = 'pending' WHERE status = 'sending'"
    );
    if (res.affectedRows > 0) {
      console.log(`🔄 [SMS] ${res.affectedRows}টি আটকে থাকা SMS আবার অপেক্ষমাণ করা হয়েছে।`);
    }
  } catch (err) {
    console.error('❌ [SMS] আটকে থাকা SMS রিসেট করা যায়নি:', err.message);
  }
}

async function loadGatewaySettings() {
  const [rows] = await pool.query(
    "SELECT `key`, `value` FROM settings WHERE `key` IN ('sms_enabled', 'sms_api_key', 'sms_sender_id')"
  );
  const settings = {};
  for (const r of rows) settings[r.key] = r.value;
  return settings;
}

/**
 * নির্দিষ্ট সংখ্যক SMS এখনই পাঠায়। কোনো ব্যাকগ্রাউন্ড কাজ নেই — বাটনে ক্লিক করলেই চলে।
 *
 * @param {Object} opts
 * @param {'pending'|'failed'} opts.status - কোন তালিকা থেকে পাঠাবে
 * @param {number} [opts.limit] - কয়টা পাঠাবে (1-50)
 * @param {number[]} [opts.ids] - নির্দিষ্ট SMS আইডি (দিলে limit উপেক্ষা হবে)
 * @returns {Promise<{picked:number, sent:number, failed:number, remaining:number}>}
 */
export async function sendSmsBatch({ status = 'pending', limit = 10, ids = null } = {}) {
  if (!['pending', 'failed'].includes(status)) {
    const err = new Error('অবৈধ SMS তালিকা।');
    err.status = 400;
    throw err;
  }

  const settings = await loadGatewaySettings();
  if (settings.sms_enabled === '0') {
    const err = new Error('সেটিংস থেকে SMS পাঠানো বন্ধ করা আছে। আগে চালু করুন।');
    err.status = 400;
    throw err;
  }

  const size = Math.min(MAX_BATCH_SIZE, Math.max(1, parseInt(limit, 10) || 10));
  const hasIds = Array.isArray(ids) && ids.length > 0;

  // একসাথে দুইজন ক্লিক করলেও একই SMS দুইবার যাবে না (SKIP LOCKED + 'sending')
  const batch = await withTransaction(async (conn) => {
    const sql = (lockClause) => `SELECT id, phone, message, attempts
       FROM sms_logs
       WHERE status = ? ${hasIds ? 'AND id IN (?)' : ''}
       ORDER BY id ASC
       LIMIT ?
       ${lockClause}`;
    const params = hasIds ? [status, ids, ids.length] : [status, size];

    // পুরনো MariaDB (10.6-এর আগে, যেমন XAMPP) SKIP LOCKED চেনে না। তখন সাধারণ FOR UPDATE —
    // দ্বিতীয় ক্লিক অপেক্ষা করবে, তারপর সারিগুলো 'sending' দেখে বাদ দেবে।
    let rows;
    if (skipLockedSupported) {
      try {
        [rows] = await conn.query(sql('FOR UPDATE SKIP LOCKED'), params);
      } catch (err) {
        if (err.code !== 'ER_PARSE_ERROR') throw err;
        skipLockedSupported = false;
      }
    }
    if (!skipLockedSupported) {
      [rows] = await conn.query(sql('FOR UPDATE'), params);
    }
    if (rows.length === 0) return [];

    await conn.query(`UPDATE sms_logs SET status = 'sending' WHERE id IN (?)`, [
      rows.map((r) => r.id),
    ]);
    return rows;
  });

  let sent = 0;
  let failed = 0;

  for (const item of batch) {
    try {
      const result = await sendSms({ phone: item.phone, message: item.message, settings });
      await pool.query(
        `UPDATE sms_logs
         SET status = 'sent', sent_at = NOW(), attempts = attempts + 1, gateway_response = ?
         WHERE id = ?`,
        [result.response || 'Success', item.id]
      );
      sent++;
    } catch (sendErr) {
      await pool.query(
        `UPDATE sms_logs
         SET status = 'failed', attempts = attempts + 1, gateway_response = ?
         WHERE id = ?`,
        [sendErr.message, item.id]
      );
      failed++;
    }
  }

  const [[{ remaining }]] = await pool.query(
    'SELECT COUNT(*) AS remaining FROM sms_logs WHERE status = ?',
    [status]
  );

  return { picked: batch.length, sent, failed, remaining: Number(remaining) };
}

import pool from '../db/pool.js';
import { sendSmsBatch } from './smsSender.js';
import { DEFAULT_SMS_TEMPLATE } from './sms/template.js';
import { DEFAULT_CUTOFF_HOUR, parseCutoffHour, setCutoffHour } from './businessDay.js';

/**
 * Mask API key for secure presentation
 * e.g. 'secret_key_12345' -> '••••••••••••2345'
 */
function maskApiKey(key) {
  if (!key) return '';
  if (key.length <= 4) return '••••••••';
  const last4 = key.slice(-4);
  return '••••••••••••' + last4;
}

/**
 * Get all application settings as an object map.
 * Masks sensitive credentials when requested.
 */
export async function getSettings(maskSecrets = true) {
  const [rows] = await pool.query('SELECT `key`, `value` FROM settings');
  const settings = {};

  for (const r of rows) {
    settings[r.key] = r.value ?? '';
  }

  // Set intelligent defaults if keys are missing
  if (!settings.org_name) settings.org_name = 'সবুজ বাংলা সমবায় সমিতি লিঃ';
  if (!settings.org_short) settings.org_short = 'সবুজ বাংলা';
  if (!settings.logo_path) settings.logo_path = '/logo.png';
  if (!settings.sms_enabled) settings.sms_enabled = '1';
  if (!settings.sms_template) settings.sms_template = DEFAULT_SMS_TEMPLATE;
  if (!settings.opening_cash) settings.opening_cash = '0';
  settings.day_cutoff_hour = String(parseCutoffHour(settings.day_cutoff_hour || DEFAULT_CUTOFF_HOUR));

  if (maskSecrets && settings.sms_api_key) {
    settings.sms_api_key = maskApiKey(settings.sms_api_key);
  }

  return settings;
}

/**
 * Update system settings in key-value table.
 * Only modifies recognized configuration keys.
 */
export async function updateSettings(updates = {}) {
  const allowedKeys = [
    'org_name',
    'org_short',
    'org_address',
    'org_phone',
    'sms_enabled',
    'sms_api_key',
    'sms_sender_id',
    'sms_template',
    'day_cutoff_hour',
    'opening_cash',
  ];

  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      let val = updates[key];

      // If the incoming API key is still the masked string (e.g. starts with •••), do not overwrite!
      if (key === 'day_cutoff_hour') {
        val = parseCutoffHour(val);
        setCutoffHour(val);
      }

      if (key === 'opening_cash') {
        const n = Number(String(val ?? '').replace(/,/g, '').trim() || 0);
        if (!Number.isFinite(n) || n < 0) {
          const err = new Error('শুরুর ক্যাশ / মূলধন সঠিক টাকার অঙ্কে দিন (০ বা তার বেশি)।');
          err.status = 400;
          throw err;
        }
        val = String(Math.round(n * 100) / 100);
      }

      if (key === 'sms_api_key') {
        if (typeof val === 'string' && val.includes('•••')) {
          continue; // keep existing key
        }
      }

      await pool.query(
        'INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
        [key, val !== null ? String(val) : '']
      );
    }
  }

  return await getSettings(true);
}

/**
 * Updates the organization's logo path in settings
 */
export async function updateLogoPath(logoPath) {
  await pool.query(
    'INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
    ['logo_path', logoPath]
  );
  return { logo_path: logoPath };
}

/**
 * টেস্ট SMS লগে রেখে সাথে সাথেই পাঠায় (গেটওয়ে ঠিক আছে কিনা দেখার জন্য)
 */
export async function queueTestSms({ phone, customMessage = null }) {
  const cleanPhone = String(phone).replace(/\D/g, '');
  if (!/^01[3-9]\d{8}$/.test(cleanPhone)) {
    const err = new Error('সঠিক 11 ডিজিটের মোবাইল নম্বর দিন (যেমন: 01712345678)।');
    err.status = 400;
    throw err;
  }

  const settings = await getSettings(false);
  const orgName = settings.org_short || settings.org_name || 'সবুজ বাংলা';
  const message =
    customMessage ||
    `[টেস্ট SMS] সবুজ বাংলা সমবায় সমিতি লিঃ এর SMS গেটওয়ে সফলভাবে সংযোগ হয়েছে। ধন্যবাদ! -${orgName}`;

  const [res] = await pool.query(
    `INSERT INTO sms_logs (phone, message, status, attempts, next_try_at)
     VALUES (?, ?, 'pending', 0, NOW())`,
    [cleanPhone, message]
  );

  const result = await sendSmsBatch({ status: 'pending', ids: [res.insertId] });
  const ok = result.sent === 1;

  return {
    success: ok,
    smsId: res.insertId,
    phone: cleanPhone,
    message: ok
      ? 'টেস্ট SMS পাঠানো হয়েছে।'
      : 'টেস্ট SMS যায়নি। কারণ দেখতে ব্যর্থ SMS তালিকা দেখুন।',
  };
}

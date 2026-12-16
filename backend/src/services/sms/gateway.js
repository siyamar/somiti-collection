import axios from 'axios';
import { env } from '../../config/env.js';
import { ALPHA_SMS_API_KEY, ALPHA_SMS_SENDER_ID, ALPHA_SMS_BASE_URL } from '../../config/sms.js';
import { sendFakeSms } from './fakeGateway.js';

// Alpha SMS-এর error code → বাংলা বার্তা
const ALPHA_ERRORS = {
  400: 'প্যারামিটার ভুল বা অনুপস্থিত',
  403: 'অনুমতি নেই (API Key ঠিক আছে কিনা দেখুন)',
  404: 'রিসোর্স পাওয়া যায়নি',
  405: 'অনুমোদন দরকার (API Key ভুল)',
  409: 'গেটওয়ে সার্ভারে অজানা ত্রুটি',
  410: 'Alpha SMS অ্যাকাউন্টের মেয়াদ শেষ',
  411: 'রিসেলার অ্যাকাউন্টের মেয়াদ শেষ বা স্থগিত',
  412: 'শিডিউল সময় ভুল',
  413: 'Sender ID অনুমোদিত নয়',
  414: 'মেসেজ খালি',
  415: 'মেসেজ অনেক বড়',
  416: 'সঠিক মোবাইল নম্বর পাওয়া যায়নি',
  417: 'SMS ব্যালেন্স শেষ, রিচার্জ করুন',
  420: 'মেসেজের কনটেন্ট ব্লক করা হয়েছে',
};

/**
 * কোন API Key ও Sender ID ব্যবহার হবে: সেটিংস (ডাটাবেস) → .env → config/sms.js
 */
export function resolveGatewayConfig(settings = {}) {
  return {
    apiKey: settings.sms_api_key || env.SMS_API_KEY || ALPHA_SMS_API_KEY,
    senderId: settings.sms_sender_id || env.SMS_SENDER_ID || ALPHA_SMS_SENDER_ID,
  };
}

/**
 * 'real' না 'fake'। .env-এ SMS_DRIVER দেওয়া থাকলে সেটাই মানবে,
 * না থাকলে কোথাও (সেটিংস/.env/কোড) API Key থাকলে আসল গেটওয়ে চলবে।
 */
export function getSmsDriver(settings = {}) {
  if (env.SMS_DRIVER) return env.SMS_DRIVER === 'real' ? 'real' : 'fake';
  return resolveGatewayConfig(settings).apiKey ? 'real' : 'fake';
}

function toAlphaNumber(phone) {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return `88${digits}`;
  return `880${digits}`;
}

function alphaError(data) {
  const code = Number(data?.error);
  const text = ALPHA_ERRORS[code] || data?.msg || 'গেটওয়ে থেকে অজানা ত্রুটি';
  return new Error(`Alpha SMS (${code}): ${text}`);
}

/**
 * একটা SMS পাঠায় — fake মোডে শুধু টার্মিনালে দেখায়, real মোডে Alpha SMS-এ যায়।
 *
 * @returns {Promise<{success: boolean, response: string, messageId?: string}>}
 */
export async function sendSms({ phone, message, settings = {} }) {
  const { apiKey, senderId } = resolveGatewayConfig(settings);

  if (getSmsDriver(settings) !== 'real') {
    return await sendFakeSms({ phone, message, senderId });
  }

  if (!apiKey) {
    throw new Error('Alpha SMS-এর API Key দেওয়া নেই। backend/src/config/sms.js বা সেটিংস পাতায় দিন।');
  }

  const form = new URLSearchParams({ api_key: apiKey, msg: message, to: toAlphaNumber(phone) });
  if (senderId) form.append('sender_id', senderId);

  let data;
  try {
    const res = await axios.post(`${ALPHA_SMS_BASE_URL}/sendsms`, form.toString(), {
      timeout: 20000,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    });
    data = res.data;
  } catch (error) {
    if (error.response?.data && typeof error.response.data === 'object') {
      throw alphaError(error.response.data);
    }
    throw new Error(`Alpha SMS-এ সংযোগ হয়নি: ${error.message}`);
  }

  if (!data || typeof data !== 'object' || Number(data.error) !== 0) {
    throw alphaError(data);
  }

  const requestId = data.data?.request_id;
  return {
    success: true,
    messageId: requestId != null ? String(requestId) : undefined,
    response: JSON.stringify(data),
  };
}

/**
 * Alpha SMS অ্যাকাউন্টের ব্যালেন্স (টাকা)
 */
export async function getBalance(settings = {}) {
  if (getSmsDriver(settings) !== 'real') {
    return { driver: 'fake', balance: null };
  }
  const { apiKey } = resolveGatewayConfig(settings);
  if (!apiKey) {
    const err = new Error('Alpha SMS-এর API Key দেওয়া নেই।');
    err.status = 400;
    throw err;
  }

  let data;
  try {
    const res = await axios.get(`${ALPHA_SMS_BASE_URL}/user/balance/`, {
      params: { api_key: apiKey },
      timeout: 15000,
    });
    data = res.data;
  } catch (error) {
    const err = error.response?.data && typeof error.response.data === 'object'
      ? alphaError(error.response.data)
      : new Error(`Alpha SMS-এ সংযোগ হয়নি: ${error.message}`);
    err.status = 502;
    throw err;
  }

  if (!data || Number(data.error) !== 0) {
    const err = alphaError(data);
    err.status = 502;
    throw err;
  }
  return { driver: 'real', balance: Number(data.data?.balance ?? 0) };
}

import dotenv from 'dotenv';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from backend root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

// Enforce Asia/Dhaka timezone across Node.js runtime
process.env.TZ = 'Asia/Dhaka';

// ছবি কোথায় জমা হবে। Hostinger-এ প্রতিটা deploy নতুন ফোল্ডারে বসে, তাই সেখানে
// অ্যাপের বাইরের একটা স্থায়ী ফোল্ডার দিতে হয় (যেমন UPLOADS_DIR=~/somiti-uploads)।
// না দিলে আগের মতো backend/uploads ব্যবহার হবে।
function resolveUploadsDir(value) {
  if (!value) return path.resolve(__dirname, '../../uploads');
  if (value === '~' || value.startsWith('~/')) return path.join(os.homedir(), value.slice(1));
  return path.resolve(value);
}

// শুধু ডেভেলপমেন্টের জন্য। production-এ এটা দিয়ে সার্ভার চালু হবে না।
const DEV_JWT_SECRET = 'dev_only_insecure_jwt_secret';

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: parseInt(process.env.PORT || '4000', 10),
  APP_URL: process.env.APP_URL || 'http://localhost:5173',

  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: parseInt(process.env.DB_PORT || '3306', 10),
  DB_USER: process.env.DB_USER || 'somiti_collection',
  DB_PASSWORD: process.env.DB_PASSWORD || '',
  DB_NAME: process.env.DB_NAME || 'somiti_collection',

  JWT_SECRET: process.env.JWT_SECRET || DEV_JWT_SECRET,

  UPLOADS_DIR: resolveUploadsDir(process.env.UPLOADS_DIR),

  // খালি থাকলে config/sms.js-এ API Key থাকলে 'real', না থাকলে 'fake'
  SMS_DRIVER: process.env.SMS_DRIVER || '',
  SMS_API_KEY: process.env.SMS_API_KEY || '',
  SMS_SENDER_ID: process.env.SMS_SENDER_ID || '',
};

// README/.env.example-এ যে secret লেখা আছে সেগুলো সবাই জানে — production-এ চলবে না।
const KNOWN_PUBLIC_SECRETS = [
  DEV_JWT_SECRET,
  'sobuj_bangla_samity_super_secure_secret_key_2026',
  'sobuj_bangla_samity_super_secure_secret_key_2026_change_in_production',
];

if (env.NODE_ENV === 'production') {
  const secret = process.env.JWT_SECRET || '';
  if (secret.length < 32 || KNOWN_PUBLIC_SECRETS.includes(secret)) {
    throw new Error(
      'JWT_SECRET is missing, too short (<32 chars) or a known example value. ' +
        'Set a random secret in backend/.env, e.g.: openssl rand -hex 32'
    );
  }
} else if (!process.env.JWT_SECRET) {
  console.warn('⚠️ JWT_SECRET সেট করা নেই — ডেভেলপমেন্টের ডিফল্ট secret ব্যবহার হচ্ছে।');
}

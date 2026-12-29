import express from 'express';
import { ZodError } from 'zod';
import multer from 'multer';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import pool from './db/pool.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import memberRoutes from './routes/memberRoutes.js';
import dayRoutes from './routes/dayRoutes.js';
import collectionRoutes from './routes/collectionRoutes.js';
import settingsRoutes from './routes/settingsRoutes.js';
import smsRoutes from './routes/smsRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import savingsRoutes from './routes/savingsRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();

// Hostinger-এর মতো proxy-র পেছনে চললে আসল ইউজারের IP পেতে এটা লাগে।
// না দিলে লগইন rate limit সব ইউজারকে একজন ধরে একসাথে আটকে দেয়।
app.set('trust proxy', 1);

// Security HTTP headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        // লোগো আপলোডের আগে প্রিভিউ blob: URL দিয়ে দেখানো হয়
        'img-src': ["'self'", 'data:', 'blob:'],
      },
    },
  })
);

// Cross-Origin Resource Sharing
app.use(
  cors({
    origin: env.APP_URL,
    credentials: true,
  })
);

// Body parsing
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Cookie parsing for HTTP-only JWT
app.use(cookieParser());

// Static file serving for member photos and logo
app.use('/uploads', express.static(env.UPLOADS_DIR));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/days', dayRoutes);
app.use('/api/collections', collectionRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/sms', smsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/savings', savingsRoutes);

// Health check endpoint
app.get('/api/health', async (req, res) => {
  let dbStatus = 'connected';
  let dbError = null;

  try {
    const [rows] = await pool.query('SELECT 1 as alive, NOW() as curr_time');
  } catch (err) {
    dbStatus = 'disconnected';
    dbError = err.message;
  }

  res.json({
    ok: dbStatus === 'connected',
    status: dbStatus === 'connected' ? 'healthy' : 'degraded',
    message: 'সবুজ বাংলা সমবায় সমিতি লিঃ API সার্ভার সচল আছে',
    time: new Date().toISOString(),
    database: {
      status: dbStatus,
      ...(dbError ? { error: dbError } : {}),
    },
    env: env.NODE_ENV,
  });
});

// Production-এ build করা React অ্যাপ (frontend/dist) এখান থেকেই দেখানো হয়,
// তাই Hostinger-এ একটাই Node অ্যাপ চালালেই হয়।
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
  app.use(express.static(frontendDist, { index: false, maxAge: '7d' }));

  app.get(/^\/(?!api\/|api$|uploads\/).*/, (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// অজানা API রুটে HTML না দিয়ে JSON দেই
app.use('/api', (req, res) => {
  res.status(404).json({ error: { message: 'এই API পাওয়া যায়নি।' } });
});

// Centralized error handling middleware
app.use((err, req, res, next) => {
  // কন্ট্রোলারে schema.parse() ভুল ইনপুট পেলে 500 নয়, প্রথম ভুলের বাংলা মেসেজসহ 400
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        message: err.errors[0]?.message || 'ইনপুট তথ্যে ভুল রয়েছে',
        fields: err.flatten().fieldErrors,
      },
    });
  }
  // ফাইল আপলোডের সীমা পার হলে
  if (err instanceof multer.MulterError) {
    const messages = {
      LIMIT_FILE_SIZE: 'ফাইল অনেক বড়। ছবি সর্বোচ্চ 2 MB, কাগজপত্র সর্বোচ্চ 8 MB হতে পারবে।',
      LIMIT_FILE_COUNT: 'একবারে সর্বোচ্চ 10টি ফাইল আপলোড করা যাবে।',
      LIMIT_UNEXPECTED_FILE: 'একবারে সর্বোচ্চ 10টি ফাইল আপলোড করা যাবে।',
    };
    return res.status(400).json({ error: { message: messages[err.code] || 'ফাইল আপলোড করতে সমস্যা হয়েছে।' } });
  }
  console.error('Unhandled API Error:', err);
  const status = err.status || 500;
  const message = err.message || 'সার্ভারে একটি অভ্যন্তরীণ ত্রুটি ঘটেছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
  res.status(status).json({
    error: {
      message,
    },
  });
});

export default app;

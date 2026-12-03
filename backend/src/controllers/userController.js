import bcrypt from 'bcrypt';
import { z } from 'zod';
import pool from '../db/pool.js';

export const createUserSchema = z.object({
  name: z.string().min(2, { message: 'নাম কমপক্ষে ২ অক্ষরের হতে হবে' }),
  phone: z.string().regex(/^01[3-9]\d{8}$/, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' }),
  password: z.string().min(6, { message: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' }),
  role: z.enum(['admin', 'collector'], { message: 'ভূমিকা admin অথবা collector হতে হবে' }),
});

export const updateUserSchema = z.object({
  name: z.string().min(2, { message: 'নাম কমপক্ষে ২ অক্ষরের হতে হবে' }),
  phone: z.string().regex(/^01[3-9]\d{8}$/, { message: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন' }),
  role: z.enum(['admin', 'collector'], { message: 'ভূমিকা admin অথবা collector হতে হবে' }),
  is_active: z.boolean().or(z.number()).transform((val) => (val ? 1 : 0)).optional(),
});

/**
 * GET /api/users
 */
export async function getUsers(req, res) {
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.phone, u.role, u.is_active, u.must_change_password, u.token_version,
            u.last_login_at, u.last_login_ip, u.password_changed_at, u.failed_login_count,
            IF(u.locked_until > NOW(), u.locked_until, NULL) AS locked_until,
            u.created_at, u.updated_at, u.created_by, cb.name AS created_by_name,
            u.updated_by, ub.name AS updated_by_name
     FROM users u
     LEFT JOIN users cb ON cb.id = u.created_by
     LEFT JOIN users ub ON ub.id = u.updated_by
     ORDER BY u.id ASC`
  );

  return res.json({
    users: rows.map((u) => ({
      ...u,
      is_active: Boolean(u.is_active),
      must_change_password: Boolean(u.must_change_password),
    })),
  });
}

/**
 * GET /api/users/collectors
 */
export async function getCollectors(req, res) {
  const [rows] = await pool.query(
    `SELECT id, name, phone, role
     FROM users
     WHERE is_active = 1 AND role = 'collector'
     ORDER BY name ASC`
  );

  return res.json({ collectors: rows });
}

/**
 * POST /api/users
 */
export async function createUser(req, res) {
  const { name, phone, password, role } = req.body;

  // Check unique phone
  const [existing] = await pool.query('SELECT id FROM users WHERE phone = ?', [phone]);
  if (existing.length > 0) {
    return res.status(409).json({
      error: {
        message: 'এই মোবাইল নম্বরটি দিয়ে ইতিমধ্যে একজন ব্যবহারকারী নিবন্ধিত আছেন।',
      },
    });
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const [result] = await pool.query(
    `INSERT INTO users (name, phone, password_hash, role, is_active, must_change_password, token_version,
                        password_changed_at, created_by, updated_by)
     VALUES (?, ?, ?, ?, 1, 1, 0, NOW(), ?, ?)`,
    [name, phone, passwordHash, role, req.user.id, req.user.id]
  );

  return res.status(201).json({
    user: {
      id: result.insertId,
      name,
      phone,
      role,
      is_active: true,
      must_change_password: true,
    },
    message: 'নতুন ব্যবহারকারী সফলভাবে তৈরি হয়েছে।',
  });
}

/**
 * PUT /api/users/:id
 */
export async function updateUser(req, res) {
  const userId = parseInt(req.params.id, 10);
  const { name, phone, role, is_active } = req.body;

  // Check existence
  const [existing] = await pool.query('SELECT id, role, token_version, is_active FROM users WHERE id = ?', [userId]);
  if (existing.length === 0) {
    return res.status(404).json({
      error: {
        message: 'ব্যবহারকারী খুঁজে পাওয়া যায়নি।',
      },
    });
  }

  const target = existing[0];
  const willBeActive = is_active !== undefined ? Boolean(is_active) : Boolean(target.is_active);

  // নিজের ভূমিকা বা সক্রিয় অবস্থা নিজে বদলানো যাবে না (নিজেকে লক আউট ঠেকাতে)
  if (userId === req.user.id) {
    if (role !== target.role) {
      return res.status(400).json({
        error: { message: 'আপনি নিজের ভূমিকা পরিবর্তন করতে পারবেন না।' },
      });
    }
    if (!willBeActive) {
      return res.status(400).json({
        error: { message: 'আপনি নিজের অ্যাকাউন্ট নিষ্ক্রিয় করতে পারবেন না।' },
      });
    }
  }

  // শেষ সক্রিয় অ্যাডমিনকে নামানো বা নিষ্ক্রিয় করা যাবে না
  const losesAdmin = target.role === 'admin' && target.is_active === 1 && (role !== 'admin' || !willBeActive);
  if (losesAdmin) {
    const [[{ count }]] = await pool.query(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?",
      [userId]
    );
    if (Number(count) === 0) {
      return res.status(400).json({
        error: { message: 'সিস্টেমে অন্তত একজন সক্রিয় অ্যাডমিন থাকতে হবে।' },
      });
    }
  }

  // Check phone uniqueness
  const [phoneMatch] = await pool.query(
    'SELECT id FROM users WHERE phone = ? AND id != ?',
    [phone, userId]
  );
  if (phoneMatch.length > 0) {
    return res.status(409).json({
      error: {
        message: 'এই মোবাইল নম্বরটি অন্য একজন ব্যবহারকারী ব্যবহার করছেন।',
      },
    });
  }

  // নিষ্ক্রিয় করলে token_version বাড়িয়ে চলমান সব সেশন বাতিল হয়।
  // পাসওয়ার্ড এখান থেকে বদলানো যায় না — শুধু ব্যবহারকারী নিজে বদলাতে পারেন।
  const prevActive = target.is_active;
  const newActive = is_active !== undefined ? (is_active ? 1 : 0) : prevActive;
  const shouldIncrementToken = prevActive === 1 && newActive === 0;

  await pool.query(
    `UPDATE users
     SET name = ?, phone = ?, role = ?, is_active = ?,
         token_version = token_version + ?, updated_by = ?
     WHERE id = ?`,
    [name, phone, role, newActive, shouldIncrementToken ? 1 : 0, req.user.id, userId]
  );

  return res.json({
    ok: true,
    message: 'ব্যবহারকারীর তথ্য সফলভাবে হালনাগাদ করা হয়েছে।',
  });
}

/**
 * POST /api/users/:id/unlock
 * ভুল পাসওয়ার্ডের কারণে লক হওয়া অ্যাকাউন্ট এডমিন খুলে দেন (পাসওয়ার্ড বদলায় না)
 */
export async function unlockUser(req, res) {
  const userId = parseInt(req.params.id, 10);

  const [result] = await pool.query(
    'UPDATE users SET failed_login_count = 0, locked_until = NULL, updated_by = ? WHERE id = ?',
    [req.user.id, userId]
  );
  if (result.affectedRows === 0) {
    return res.status(404).json({
      error: {
        message: 'ব্যবহারকারী খুঁজে পাওয়া যায়নি।',
      },
    });
  }

  return res.json({
    ok: true,
    message: 'অ্যাকাউন্টের লক খুলে দেওয়া হয়েছে।',
  });
}

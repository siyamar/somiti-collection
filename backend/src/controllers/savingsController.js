import { z } from 'zod';
import * as savingsService from '../services/savingsService.js';

const optionalNote = z.string().max(255, { message: 'মন্তব্য সর্বোচ্চ 255 অক্ষরের হতে পারে' }).optional().nullable()
  .transform((val) => (val && val.trim() ? val.trim() : null));

export const withdrawalSchema = z.object({
  type: z.enum(['partial', 'full', 'loan_adjust'], { errorMap: () => ({ message: 'উত্তোলনের ধরন বাছাই করুন' }) }),
  // full হলে পুরো ব্যালেন্স সার্ভারেই ধরা হয়, তাই amount লাগে না
  amount: z.coerce.number({ invalid_type_error: 'টাকার পরিমাণ দিন' }).min(0).optional().default(0),
  withdraw_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'তারিখ YYYY-MM-DD ফরম্যাটে দিন' }),
  note: optionalNote,
}).refine((d) => d.type === 'full' || d.amount > 0, {
  message: 'উত্তোলনের পরিমাণ 0-এর বেশি হতে হবে',
  path: ['amount'],
});

const cancelSchema = z.object({
  reason: z.string({ required_error: 'বাতিলের কারণ লিখুন' }).trim().min(2, { message: 'বাতিলের কারণ লিখুন' }).max(255),
});

/** GET /api/savings */
export async function getSavingsList(req, res, next) {
  try {
    const data = await savingsService.getSavingsList({ q: req.query.q, status: req.query.status, user: req.user });
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

/** GET /api/savings/:memberId/ledger */
export async function getLedger(req, res, next) {
  try {
    const data = await savingsService.getLedger(parseInt(req.params.memberId, 10), req.user);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

/** POST /api/savings/:memberId/withdrawals (admin) */
export async function createWithdrawal(req, res, next) {
  try {
    const data = withdrawalSchema.parse(req.body);
    const result = await savingsService.createWithdrawal(parseInt(req.params.memberId, 10), data, req.user);
    return res.status(201).json({ ...result, message: `${result.label} সফলভাবে রেকর্ড করা হয়েছে।` });
  } catch (err) {
    next(err);
  }
}

/** POST /api/savings/withdrawals/:id/cancel (admin) */
export async function cancelWithdrawal(req, res, next) {
  try {
    const { reason } = cancelSchema.parse(req.body);
    const result = await savingsService.cancelWithdrawal(parseInt(req.params.id, 10), reason, req.user);
    return res.json({ ...result, message: 'উত্তোলন বাতিল করা হয়েছে।' });
  } catch (err) {
    next(err);
  }
}

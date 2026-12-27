import { z } from 'zod';
import * as dayService from '../services/dayService.js';
import { businessTodayStr, businessWindow, getCutoffHour } from '../services/businessDay.js';

export const collectSingleSchema = z.object({
  member_id: z.number({ required_error: 'সদস্য আইডি আবশ্যক' }),
  kisti_amount: z.coerce.number().min(0).optional().default(0),
  savings_amount: z.coerce.number().min(0).optional().default(0),
  amount: z.coerce.number().min(0).optional(),
  note: z.string().optional().nullable(),
  reason: z.string().max(255).optional().nullable(), // admin edit-এ বাধ্যতামূলক (service যাচাই করে)
});

export const updateCollectionsSchema = z.object({
  collections: z.array(
    z.object({
      member_id: z.number(),
      kisti_amount: z.coerce.number().min(0).optional().default(0),
      savings_amount: z.coerce.number().min(0).optional().default(0),
      amount: z.coerce.number().min(0).optional(),
      note: z.string().optional().nullable(),
      reason: z.string().max(255).optional().nullable(),
    })
  ),
});

export const correctCollectionSchema = z.object({
  kisti_amount: z.coerce.number().min(0, { message: 'কিস্তি 0 বা তার বেশি হতে হবে' }),
  savings_amount: z.coerce.number().min(0, { message: 'সঞ্চয় 0 বা তার বেশি হতে হবে' }),
  reason: z.string().min(2, { message: 'সংশোধনের সঠিক কারণ উল্লেখ করা আবশ্যক' }).max(255),
});

/**
 * GET /api/days/today — এখন কোন তারিখের শিট চলছে (বিকাল ৩টায় দিন বদলায়)
 */
export function getBusinessToday(req, res) {
  const date = businessTodayStr();
  return res.json({ date, cutoff_hour: getCutoffHour(), window: businessWindow(date) });
}

/**
 * GET /api/days/:date
 */
export async function getDayByDate(req, res, next) {
  try {
    const { date } = req.params;
    const { collector_id, filter_by } = req.query;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        error: { message: 'তারিখ অবশ্যই YYYY-MM-DD ফরম্যাটে হতে হবে।' },
      });
    }

    const data = await dayService.getDayByDate(date, req.user, collector_id, filter_by);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/days/:date/pending
 */
export async function getDayPendingSheet(req, res, next) {
  try {
    const { date } = req.params;
    const { collector_id } = req.query;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        error: { message: 'তারিখ অবশ্যই YYYY-MM-DD ফরম্যাটে হতে হবে।' },
      });
    }

    const data = await dayService.getDayPendingSheet(date, req.user, collector_id);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}


/**
 * GET /api/days/:date/print
 */
export async function getDayPrintSheet(req, res, next) {
  try {
    const { date } = req.params;
    const { collector_id } = req.query;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        error: { message: 'তারিখ অবশ্যই YYYY-MM-DD ফরম্যাটে হতে হবে।' },
      });
    }

    const data = await dayService.getDayPrintSheet(date, req.user, collector_id);
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/days/:id/collect-single
 */
export async function collectSingle(req, res, next) {
  try {
    const dayId = parseInt(req.params.id, 10);
    const parsed = collectSingleSchema.parse(req.body);
    const result = await dayService.collectSingle(dayId, parsed, req.user);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/days/:id/members/:memberId/history
 */
export async function getMemberCollectionHistory(req, res, next) {
  try {
    const dayId = parseInt(req.params.id, 10);
    const memberId = parseInt(req.params.memberId, 10);
    const result = await dayService.getMemberCollectionHistory(dayId, memberId, req.user);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/days/:id/collections
 */
export async function updateCollections(req, res, next) {
  try {
    const dayId = parseInt(req.params.id, 10);
    const { collections } = updateCollectionsSchema.parse(req.body);
    const result = await dayService.updateCollections(dayId, collections, req.user.id);
    return res.json({ ...result, message: 'খসড়া কালেকশন সংরক্ষিত হয়েছে।' });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/days/:id/add-new-members
 */
export async function addNewMembers(req, res, next) {
  try {
    const dayId = parseInt(req.params.id, 10);
    const result = await dayService.addNewMembers(dayId, req.user.id);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/days/:id/confirm
 */
export async function confirmDay(req, res, next) {
  try {
    const dayId = parseInt(req.params.id, 10);
    const result = await dayService.confirmDay(dayId, req.user);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/days/:id/reopen (Admin only)
 */
export async function reopenDay(req, res, next) {
  try {
    const dayId = parseInt(req.params.id, 10);
    const result = await dayService.reopenDay(dayId, req.user);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/days/:id/retry-sms (Admin only)
 */
export async function retryDaySms(req, res, next) {
  try {
    const dayId = parseInt(req.params.id, 10);
    const result = await dayService.retryDaySms(dayId);
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/collections/:id/correct (Admin only)
 */
export async function correctCollection(req, res, next) {
  try {
    const collectionId = parseInt(req.params.id, 10);
    const { kisti_amount, savings_amount, reason } = correctCollectionSchema.parse(req.body);
    const result = await dayService.correctCollection(
      collectionId,
      { kisti_amount, savings_amount },
      reason,
      req.user.id
    );
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

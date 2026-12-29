import { z } from 'zod';
import * as memberService from '../services/memberService.js';

// খালি লেখা হলে null, নইলে trim করা লেখা
const optionalText = (max, label) =>
  z.string().max(max, { message: `${label} সর্বোচ্চ ${max} অক্ষরের হতে পারে` }).optional().nullable()
    .transform((val) => (val && val.trim() ? val.trim() : null));

// জামিনদারের তথ্য (সব ঐচ্ছিক)
const guarantorFields = {
  guarantor_name: optionalText(100, 'জামিনদারের নাম'),
  guarantor_relation: optionalText(50, 'জামিনদারের সম্পর্ক'),
  guarantor_phone: z.string().optional().nullable()
    .transform((val) => (val && val.trim() ? val.trim() : null))
    .refine((val) => val === null || /^01[3-9]\d{8}$/.test(val), { message: 'জামিনদারের সঠিক 11 ডিজিটের মোবাইল নম্বর দিন' }),
  guarantor_nid: optionalText(20, 'জামিনদারের NID'),
  guarantor_member_code: optionalText(20, 'জামিনদারের সদস্য কোড'),
};

export const createMemberSchema = z.object({
  member_code: z.string({ required_error: 'সদস্য আইডি দিন' }).trim().min(1, { message: 'সদস্য আইডি দিন' }).max(20, { message: 'সদস্য আইডি সর্বোচ্চ 20 অক্ষরের হতে পারে' }),
  name: z.string().min(2, { message: 'সদস্যের নাম কমপক্ষে 2 অক্ষরের হতে হবে' }),
  phone: z.string().regex(/^01[3-9]\d{8}$/, { message: 'সঠিক 11 ডিজিটের মোবাইল নম্বর দিন (যেমন: 017xxxxxxxx)' }),
  nid: z.string().optional().nullable().transform((val) => (val && val.trim() ? val.trim() : null)),
  area: z.string().optional().nullable().transform((val) => (val && val.trim() ? val.trim() : '')),
  address: z.string().optional().nullable(),
  nominee_name: z.string().optional().nullable(),
  nominee_phone: z.string().optional().nullable().transform((val) => {
    if (!val || !val.trim()) return null;
    return val.trim();
  }),
  daily_amount: z.coerce.number().min(0, { message: 'দৈনিক সঞ্চয়ের পরিমাণ 0 বা তার বেশি হতে হবে' }).optional(),
  loan_amount: z.coerce.number().min(0, { message: 'ঋণের পরিমাণ 0 বা তার বেশি হতে হবে' }).optional(),
  joined_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'ভর্তির তারিখ YYYY-MM-DD ফরম্যাটে দিন' }).optional().or(z.literal('').transform(() => undefined)),
  collector_id: z.coerce.number().optional().nullable(),
  ...guarantorFields,
});

export const updateMemberSchema = z.object({
  member_code: z.string({ required_error: 'সদস্য আইডি দিন' }).trim().min(1, { message: 'সদস্য আইডি দিন' }).max(20, { message: 'সদস্য আইডি সর্বোচ্চ 20 অক্ষরের হতে পারে' }),
  name: z.string().min(2, { message: 'সদস্যের নাম কমপক্ষে 2 অক্ষরের হতে হবে' }),
  phone: z.string().regex(/^01[3-9]\d{8}$/, { message: 'সঠিক 11 ডিজিটের মোবাইল নম্বর দিন' }),
  nid: z.string().optional().nullable().transform((val) => (val && val.trim() ? val.trim() : null)),
  area: z.string().optional().nullable().transform((val) => (val && val.trim() ? val.trim() : '')),
  address: z.string().optional().nullable(),
  nominee_name: z.string().optional().nullable(),
  nominee_phone: z.string().optional().nullable(),
  daily_amount: z.coerce.number().min(0, { message: 'দৈনিক সঞ্চয়ের পরিমাণ 0 বা তার বেশি হতে হবে' }).optional(),
  loan_amount: z.coerce.number().min(0, { message: 'ঋণের পরিমাণ 0 বা তার বেশি হতে হবে' }).optional(),
  joined_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'ভর্তির তারিখ সঠিক ফরম্যাটে দিন' }).optional().or(z.literal('').transform(() => undefined)),
  collector_id: z.coerce.number().optional().nullable(),
  ...guarantorFields,
});

export const updateStatusSchema = z.object({
  status: z.enum(['active', 'inactive'], { message: 'স্ট্যাটাস active বা inactive হতে হবে' }),
});

/**
 * GET /api/members
 */
export async function getMembers(req, res, next) {
  try {
    const { q, area, status, collector_id, page, limit } = req.query;
    const result = await memberService.getMembers({
      q,
      area,
      status,
      collector_id: collector_id ? parseInt(collector_id, 10) : undefined,
      page,
      limit,
      user: req.user,
    });
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/members/areas
 */
export async function getAreas(req, res, next) {
  try {
    const areas = await memberService.getAreas();
    return res.json({ areas });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/members
 */
export async function createMember(req, res, next) {
  try {
    const validatedData = createMemberSchema.parse(req.body);
    if (req.savedPhotos?.photo) validatedData.photo_path = req.savedPhotos.photo;
    if (req.savedPhotos?.guarantor_photo) validatedData.guarantor_photo_path = req.savedPhotos.guarantor_photo;

    const member = await memberService.createMember(validatedData, req.user.id);
    return res.status(201).json({
      member,
      message: 'নতুন সদস্য সফলভাবে ভর্তি করা হয়েছে।',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/members/:id
 */
export async function getMemberById(req, res, next) {
  try {
    const member = await memberService.getMemberById(parseInt(req.params.id, 10));
    return res.json({ member });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/members/:id
 */
export async function updateMember(req, res, next) {
  try {
    const validatedData = updateMemberSchema.parse(req.body);
    if (req.savedPhotos?.photo) validatedData.photo_path = req.savedPhotos.photo;
    if (req.savedPhotos?.guarantor_photo) validatedData.guarantor_photo_path = req.savedPhotos.guarantor_photo;

    const member = await memberService.updateMember(
      parseInt(req.params.id, 10),
      validatedData
    );
    return res.json({
      member,
      message: 'সদস্যের তথ্য সফলভাবে হালনাগাদ করা হয়েছে।',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/members/:id/status
 */
export async function updateMemberStatus(req, res, next) {
  try {
    const { status } = updateStatusSchema.parse(req.body);
    const result = await memberService.updateMemberStatus(
      parseInt(req.params.id, 10),
      status
    );
    return res.json({
      ...result,
      message: status === 'active' ? 'সদস্যকে সক্রিয় করা হয়েছে।' : 'সদস্যকে নিষ্ক্রিয় করা হয়েছে।',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/members/:id/transactions?from=&to=
 */
export async function getMemberTransactions(req, res, next) {
  try {
    const { from, to } = req.query;
    const transactions = await memberService.getMemberTransactions(
      parseInt(req.params.id, 10),
      from,
      to
    );
    // সঞ্চয় উত্তোলন ও ঋণে সমন্বয় — লেজারের "মোট সঞ্চয়/মোট কিস্তি" ঠিক রাখতে
    const adjust = await memberService.getMemberWithdrawalTotals(parseInt(req.params.id, 10));
    return res.json({ transactions, savings_withdrawn: adjust.withdrawn, loan_adjusted: adjust.loanAdjust });
  } catch (err) {
    next(err);
  }
}

import { z } from 'zod';
import * as loanService from '../services/loanService.js';

export const giveLoanSchema = z.object({
  amount: z.coerce.number({ invalid_type_error: 'ঋণের পরিমাণ দিন' }).positive({ message: 'ঋণের পরিমাণ ০-এর বেশি হতে হবে' }),
  given_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'ঋণের তারিখ YYYY-MM-DD ফরম্যাটে দিন' }),
  note: z.string().max(255, { message: 'মন্তব্য সর্বোচ্চ ২৫৫ অক্ষরের হতে পারে' }).optional().nullable()
    .transform((val) => (val && val.trim() ? val.trim() : null)),
});

/** GET /api/members/:id/loans */
export async function getMemberLoans(req, res, next) {
  try {
    const data = await loanService.getMemberLoans(parseInt(req.params.id, 10));
    return res.json(data);
  } catch (err) {
    next(err);
  }
}

/** POST /api/members/:id/loans (admin) */
export async function giveLoan(req, res, next) {
  try {
    const data = giveLoanSchema.parse(req.body);
    const result = await loanService.giveLoan(parseInt(req.params.id, 10), data, req.user.id);
    return res.status(201).json({ ...result, message: 'ঋণ সফলভাবে দেওয়া হয়েছে।' });
  } catch (err) {
    next(err);
  }
}

/** DELETE /api/members/:id/loans/:loanId (admin) */
export async function deleteLoan(req, res, next) {
  try {
    const result = await loanService.deleteLoan(
      parseInt(req.params.id, 10),
      parseInt(req.params.loanId, 10)
    );
    return res.json({ ...result, message: 'ঋণের রেকর্ড মুছে ফেলা হয়েছে।' });
  } catch (err) {
    next(err);
  }
}

import { Router } from 'express';
import {
  getBusinessToday,
  getDayByDate,
  getDayPendingSheet,
  getDayPrintSheet,
  collectSingle,
  getMemberCollectionHistory,
  updateCollections,
  addNewMembers,
  confirmDay,
  reopenDay,
  retryDaySms,
  correctCollection,
} from '../controllers/dayController.js';
import { authMiddleware, requireAdmin } from '../middleware/auth.js';

const router = Router();

// All daily collection endpoints require authenticated user
router.use(authMiddleware);

router.get('/today', getBusinessToday);
router.get('/:date/pending', getDayPendingSheet);
router.get('/:date/print', getDayPrintSheet);
router.get('/:date', getDayByDate);
router.post('/:id/collect-single', collectSingle);
router.get('/:id/members/:memberId/history', getMemberCollectionHistory);
// Editing drafts in bulk and confirming the day are admin-only; collectors only make first entries
router.put('/:id/collections', requireAdmin, updateCollections);
router.post('/:id/add-new-members', addNewMembers);
router.post('/:id/confirm', requireAdmin, confirmDay);
router.post('/:id/reopen', requireAdmin, reopenDay);
router.post('/:id/retry-sms', requireAdmin, retryDaySms);

export default router;

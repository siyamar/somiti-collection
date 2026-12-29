import { Router } from 'express';
import { authMiddleware, requireAdmin } from '../middleware/auth.js';
import * as ctrl from '../controllers/savingsController.js';

const router = Router();

router.use(authMiddleware);

router.get('/', ctrl.getSavingsList);
router.get('/:memberId/ledger', ctrl.getLedger);
router.post('/:memberId/withdrawals', requireAdmin, ctrl.createWithdrawal);
router.post('/withdrawals/:id/cancel', requireAdmin, ctrl.cancelWithdrawal);

export default router;

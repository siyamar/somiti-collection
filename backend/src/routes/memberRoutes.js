import { Router } from 'express';
import {
  getMembers,
  getAreas,
  createMember,
  getMemberById,
  updateMember,
  updateMemberStatus,
  getMemberTransactions,
} from '../controllers/memberController.js';
import { getMemberLoans, giveLoan, deleteLoan } from '../controllers/loanController.js';
import { authMiddleware, requireAdmin } from '../middleware/auth.js';
import { upload, processPhoto } from '../middleware/upload.js';

const router = Router();

// All member endpoints require authenticated user (admin or collector)
router.use(authMiddleware);

router.get('/areas', getAreas);
router.get('/', getMembers);
router.post('/', upload.single('photo'), processPhoto, createMember);
router.get('/:id', getMemberById);
router.put('/:id', upload.single('photo'), processPhoto, updateMember);
router.patch('/:id/status', updateMemberStatus);
router.get('/:id/transactions', getMemberTransactions);
router.get('/:id/loans', getMemberLoans);
router.post('/:id/loans', requireAdmin, giveLoan);
router.delete('/:id/loans/:loanId', requireAdmin, deleteLoan);

export default router;

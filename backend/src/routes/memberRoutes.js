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
import { uploadMemberPhotos, processMemberPhotos, uploadDocuments, processDocuments } from '../middleware/upload.js';
import { listDocuments, addDocuments, sendDocumentFile, deleteDocument } from '../controllers/documentController.js';

const router = Router();

// All member endpoints require authenticated user (admin or collector)
router.use(authMiddleware);

router.get('/areas', getAreas);
router.get('/', getMembers);
router.post('/', uploadMemberPhotos, processMemberPhotos, createMember);
router.get('/:id', getMemberById);
router.put('/:id', uploadMemberPhotos, processMemberPhotos, updateMember);
router.patch('/:id/status', updateMemberStatus);
router.get('/:id/transactions', getMemberTransactions);
router.get('/:id/loans', getMemberLoans);
router.post('/:id/loans', requireAdmin, giveLoan);
router.delete('/:id/loans/:loanId', requireAdmin, deleteLoan);
router.get('/:id/documents', listDocuments);
router.post('/:id/documents', uploadDocuments, processDocuments, addDocuments);
router.get('/:id/documents/:docId/file', sendDocumentFile);
router.delete('/:id/documents/:docId', requireAdmin, deleteDocument);

export default router;

import { Router } from 'express';
import {
  getUsers,
  getCollectors,
  createUser,
  updateUser,
  resetPassword,
  unlockUser,
  createUserSchema,
  updateUserSchema,
  resetPasswordSchema,
} from '../controllers/userController.js';
import { authMiddleware, requireAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = Router();

// Collectors endpoint accessible to authenticated users
router.use(authMiddleware);
router.get('/collectors', getCollectors);

// All other user management routes require admin role
router.get('/', requireAdmin, getUsers);
router.post('/', requireAdmin, validate(createUserSchema), createUser);
router.put('/:id', requireAdmin, validate(updateUserSchema), updateUser);
router.post('/:id/reset-password', requireAdmin, validate(resetPasswordSchema), resetPassword);
router.post('/:id/unlock', requireAdmin, unlockUser);

export default router;

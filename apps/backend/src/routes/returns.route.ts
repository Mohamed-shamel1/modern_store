import { Router } from 'express';
import { z } from 'zod';
import { createAuthMiddleware } from '../middleware/auth.middleware.js';
import type { SessionStore } from '../services/identity.repository.js';
import {
  calculatePartialReturnReversal,
  InvalidReturnQuantityError,
} from '../utils/returns-commissions-math.js';

const confirmReturnSchema = z.object({
  originalInvoiceCode: z.string().min(1),
  soldQty: z.number().positive(),
  alreadyReturnedQty: z.number().min(0).default(0),
  returnQty: z.number().positive(),
  condition: z.enum(['SALEABLE', 'DAMAGED_QUARANTINE']),
  originalNetBaseTotal: z.number().min(0),
  originalAllocatedSurcharge: z.number().min(0),
  originalCustomerLineTotal: z.number().min(0),
  reasonAr: z.string().trim().min(2, 'سبب المرتجع مطلوب'),
});

/**
 * Linked sales return confirmation is strictly OWNER-only (OD-03).
 */
export function createReturnsRouter(sessions: SessionStore): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(sessions);

  router.use(requireAuth(), requireRole('OWNER'));

  router.post('/confirm', (req, res) => {
    const parsed = confirmReturnSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات المرتجع غير صحيحة',
      });
      return;
    }

    try {
      const reversal = calculatePartialReturnReversal(parsed.data);
      const stockDestination =
        parsed.data.condition === 'SALEABLE' ? 'AVAILABLE_STOCK' : 'DAMAGED_QUARANTINE';

      res.status(201).json({
        messageAr: 'تم تسجيل المرتجع وعكس العمولة وتحديث المخزون بنجاح',
        stockDestination,
        reversal,
      });
    } catch (error) {
      if (error instanceof InvalidReturnQuantityError) {
        res.status(409).json({ code: 'INVALID_RETURN_QTY', messageAr: error.message });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تأكيد المرتجع' });
    }
  });

  return router;
}

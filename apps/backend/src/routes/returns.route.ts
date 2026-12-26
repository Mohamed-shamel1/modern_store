import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import { PrismaReturnsRepository, ReturnsDomainError } from '../services/returns.repository.js';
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

const dbConfirmReturnSchema = z.object({
  originalInvoiceCode: z.string().trim().min(1),
  salesInvoiceLineId: z.string().uuid().optional(),
  returnQty: z.number().positive(),
  condition: z.enum(['SALEABLE', 'DAMAGED_QUARANTINE']),
  reasonAr: z.string().trim().min(2, 'سبب المرتجع مطلوب'),
  idempotencyKey: z.string().trim().min(4).optional(),
});

/**
 * Linked sales return confirmation is strictly OWNER-only (OD-03).
 */
export function createReturnsRouter(
  sessions: SessionStore,
  repo: PrismaReturnsRepository = new PrismaReturnsRepository(),
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(sessions);

  router.use(requireAuth(), requireRole('OWNER'));

  router.get('/', async (_req, res) => {
    try {
      res.status(200).json({ returns: await repo.listReturns() });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل المرتجعات' });
    }
  });

  router.post('/db-confirm', async (req: AuthenticatedRequest, res) => {
    const parsed = dbConfirmReturnSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات المرتجع غير صحيحة',
      });
      return;
    }
    try {
      const result = await repo.confirmReturn({
        ...parsed.data,
        actorId: req.authUser?.userId ?? null,
      });
      res.status(result.replayed ? 200 : 201).json({
        messageAr: 'تم تسجيل المرتجع وعكس العمولة وتحديث المخزون بنجاح',
        ...result,
      });
    } catch (error) {
      if (error instanceof ReturnsDomainError) {
        res.status(error.statusCode).json({ code: error.code, messageAr: error.messageAr });
        return;
      }
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تأكيد المرتجع' });
    }
  });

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

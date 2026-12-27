import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import { InventoryDomainError } from '../services/inventory.repository.js';
import {
  allocateLandedCosts,
  calculateMovingWeightedAverage,
  roundMoney,
  roundQty,
} from '../utils/inventory-math.js';

export interface InMemoryBalance {
  productId: string;
  productNameAr: string;
  locationCode: string;
  onHandQty: number;
  reservedQty: number;
  damagedQty?: number;
  mwaCost: number;
}

export interface InMemoryMovement {
  id: string;
  productId: string;
  movementType: string;
  qtyDelta: number;
  balanceAfter: number;
  unitCost: number;
  referenceCode: string;
  createdAt: string;
}

export interface InMemoryPurchaseResult {
  code: string;
  replayed: boolean;
  totalAmount: number;
  remainingAmount: number;
}

export interface InventoryServicePort {
  listBalances(): Promise<InMemoryBalance[]>;
  listMovements(): Promise<InMemoryMovement[]>;
  confirmPurchaseReceipt(input: {
    idempotencyKey: string;
    supplierName: string;
    locationCode: string;
    landedCostAmount: number;
    paidAmount: number;
    paymentAccountCode?: 'CASH_MAIN' | 'VODAFONE_CASH' | 'INSTAPAY';
    actorId?: string | null;
    lines: Array<{ productId: string; qty: number; unitCost: number }>;
  }): Promise<InMemoryPurchaseResult>;
}

const confirmPurchaseSchema = z.object({
  idempotencyKey: z.string().trim().min(4, 'مفتاح منع التكرار مطلوب'),
  supplierName: z.string().trim().min(2, 'اسم المورد مطلوب'),
  locationCode: z.string().trim().default('WAREHOUSE'),
  landedCostAmount: z.number().min(0).default(0),
  paidAmount: z.number().min(0).default(0),
  paymentAccountCode: z.enum(['CASH_MAIN', 'VODAFONE_CASH', 'INSTAPAY']).default('CASH_MAIN'),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        qty: z.number().positive('الكمية يجب أن تكون أكبر من صفر'),
        unitCost: z.number().min(0),
      }),
    )
    .min(1, 'يجب إضافة صنف واحد على الأقل'),
});

/**
 * Lightweight deterministic store used by tests and pre-DB local preview.
 * Live PostgreSQL transactions run through Prisma schema (Phase 02).
 */
export function createMemoryInventoryStore(
  initialBalances: InMemoryBalance[] = [],
): InventoryServicePort {
  const balances = [...initialBalances];
  const movements: InMemoryMovement[] = [];
  const idempotentReceipts = new Map<string, InMemoryPurchaseResult>();
  let seq = 1;

  return {
    async listBalances() {
      return balances;
    },
    async listMovements() {
      return movements;
    },
    async confirmPurchaseReceipt(input) {
      const existing = idempotentReceipts.get(input.idempotencyKey);
      if (existing) {
        return { ...existing, replayed: true };
      }

      const code = `PUR-${String(seq++).padStart(6, '0')}`;
      const landed = allocateLandedCosts(
        input.lines.map((l, i) => ({
          id: `${i}`,
          netLineTotal: roundMoney(l.qty * l.unitCost),
          qty: l.qty,
        })),
        input.landedCostAmount,
      );

      let totalAmount = input.landedCostAmount;
      input.lines.forEach((line, idx) => {
        const net = roundMoney(line.qty * line.unitCost);
        totalAmount += net;
        const effectiveCost = landed[idx]?.effectiveUnitCost ?? line.unitCost;

        let bal = balances.find(
          (b) => b.productId === line.productId && b.locationCode === input.locationCode,
        );
        if (!bal) {
          bal = {
            productId: line.productId,
            productNameAr: line.productId,
            locationCode: input.locationCode,
            onHandQty: 0,
            reservedQty: 0,
            mwaCost: 0,
          };
          balances.push(bal);
        }
        bal.mwaCost = calculateMovingWeightedAverage(
          bal.onHandQty,
          bal.mwaCost,
          line.qty,
          effectiveCost,
        );
        bal.onHandQty = roundQty(bal.onHandQty + line.qty);

        movements.push({
          id: `mov-${movements.length + 1}`,
          productId: line.productId,
          movementType: 'PURCHASE_RECEIPT',
          qtyDelta: line.qty,
          balanceAfter: bal.onHandQty,
          unitCost: effectiveCost,
          referenceCode: code,
          createdAt: new Date().toISOString(),
        });
      });

      const finalTotal = roundMoney(totalAmount);
      const result: InMemoryPurchaseResult = {
        code,
        replayed: false,
        totalAmount: finalTotal,
        remainingAmount: roundMoney(Math.max(0, finalTotal - input.paidAmount)),
      };
      idempotentReceipts.set(input.idempotencyKey, result);
      return result;
    },
  };
}

export function createInventoryRouter(
  service: InventoryServicePort,
  sessions: SessionStore,
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(sessions);
  router.use(requireAuth());

  router.get('/purchases', requireRole('OWNER'), async (_req, res) => {
    try {
      const maybeRepo = service as InventoryServicePort & {
        listPurchases?: () => Promise<unknown[]>;
      };
      const purchases = maybeRepo.listPurchases ? await maybeRepo.listPurchases() : [];
      res.status(200).json({ purchases });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل فواتير الشراء' });
    }
  });

  router.get('/suppliers', requireRole('OWNER'), async (_req, res) => {
    try {
      const maybeRepo = service as InventoryServicePort & {
        listSuppliers?: () => Promise<unknown[]>;
      };
      const suppliers = maybeRepo.listSuppliers ? await maybeRepo.listSuppliers() : [];
      res.status(200).json({ suppliers });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل قائمة الموردين' });
    }
  });

  router.post('/suppliers', requireRole('OWNER'), async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2, 'اسم المورد مطلوب'),
      phone: z.string().trim().max(40).optional().nullable(),
      address: z.string().trim().max(250).optional().nullable(),
      notes: z.string().trim().max(500).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات المورد غير صحيحة',
      });
      return;
    }
    try {
      const maybeRepo = service as InventoryServicePort & {
        createSupplier?: (input: z.infer<typeof schema>) => Promise<unknown>;
      };
      if (!maybeRepo.createSupplier) {
        res.status(501).json({
          code: 'NOT_IMPLEMENTED',
          messageAr: 'إضافة الموردين تتطلب الاتصال بقاعدة البيانات المحلية',
        });
        return;
      }
      const supplier = await maybeRepo.createSupplier(parsed.data);
      res.status(201).json({ supplier, messageAr: 'تم إضافة المورد بنجاح' });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر إضافة المورد' });
    }
  });

  router.get('/balances', async (req: AuthenticatedRequest, res) => {
    try {
      const balances = await service.listBalances();
      const isOwner = req.authUser!.role === 'OWNER';
      res.status(200).json({
        balances: balances.map((b) => ({
          ...b,
          availableQty: roundQty(b.onHandQty - b.reservedQty),
          mwaCost: isOwner ? b.mwaCost : null,
        })),
      });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل أرصدة المخزون' });
    }
  });

  router.get('/movements', requireRole('OWNER'), async (_req, res) => {
    try {
      const movements = await service.listMovements();
      res.status(200).json({ movements });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل حركات المخزون' });
    }
  });

  router.post(
    '/purchases/confirm',
    requireRole('OWNER'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = confirmPurchaseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          messageAr: parsed.error.issues[0]?.message ?? 'بيانات فاتورة الشراء غير صحيحة',
        });
        return;
      }
      try {
        const receipt = await service.confirmPurchaseReceipt({
          ...parsed.data,
          actorId: req.authUser?.userId ?? null,
        });
        res.status(receipt.replayed ? 200 : 201).json({ receipt });
      } catch (error) {
        if (error instanceof InventoryDomainError) {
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
        res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تأكيد فاتورة الشراء' });
      }
    },
  );

  return router;
}

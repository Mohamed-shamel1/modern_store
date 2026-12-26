import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import {
  assertAvailableStock,
  calculateMovingWeightedAverage,
  InsufficientStockError,
  roundMoney,
  roundQty,
} from '../utils/inventory-math.js';

export interface AssemblyComponentLine {
  productId: string;
  productNameAr: string;
  actualQty: number;
}

export interface AssemblyOrderRecord {
  id: string;
  code: string;
  finishedProductId: string;
  outputQty: number;
  laborCostAmount: number;
  totalOutputCost: number;
  unitOutputCost: number;
  status: 'COMPLETED';
  components: Array<AssemblyComponentLine & { frozenUnitCost: number; lineCost: number }>;
}

const completeAssemblySchema = z.object({
  idempotencyKey: z.string().trim().min(4),
  finishedProductId: z.string().min(1),
  finishedProductNameAr: z.string().min(1),
  outputQty: z.number().positive(),
  laborCostAmount: z.number().min(0).default(0),
  components: z
    .array(
      z.object({
        productId: z.string().min(1),
        productNameAr: z.string().min(1),
        actualQty: z.number().positive(),
      }),
    )
    .min(1, 'يجب تحديد مكون واحد على الأقل للتجميع'),
});

export interface SimpleStockItem {
  productId: string;
  nameAr: string;
  onHandQty: number;
  reservedQty: number;
  mwaCost: number;
}

/**
 * Atomic assembly completion engine enforcing ERP-21:
 * - Verifies ALL components before deducting ANY (atomic rollback semantics).
 * - Consumes components once and receives finished SKU once.
 * - Selling the finished SKU deducts ONLY the finished SKU — never components again.
 */
export function createMemoryAssemblyStore(initialStock: SimpleStockItem[] = []) {
  const stock = new Map<string, SimpleStockItem>();
  for (const item of initialStock) {
    stock.set(item.productId, { ...item });
  }
  const orders: AssemblyOrderRecord[] = [];
  const byIdempotency = new Map<string, AssemblyOrderRecord>();
  let seq = 1;

  return {
    getStock: (productId: string) => stock.get(productId) ?? null,
    listOrders: () => orders,
    completeAssembly(input: z.infer<typeof completeAssemblySchema>) {
      if (byIdempotency.has(input.idempotencyKey)) {
        return { order: byIdempotency.get(input.idempotencyKey)!, replayed: true };
      }

      // Phase 1: Validate ALL components upfront (atomic — zero partial deduction!)
      for (const comp of input.components) {
        const item = stock.get(comp.productId);
        if (!item) {
          throw new InsufficientStockError(comp.productNameAr, 0, comp.actualQty);
        }
        assertAvailableStock(item.nameAr, item.onHandQty, item.reservedQty, comp.actualQty);
      }

      // Phase 2: Consume each component once at frozen MWA cost
      let componentsTotalCost = 0;
      const issuedComponents = input.components.map((comp) => {
        const item = stock.get(comp.productId)!;
        const frozenUnitCost = item.mwaCost;
        const lineCost = roundMoney(comp.actualQty * frozenUnitCost);
        componentsTotalCost += lineCost;
        item.onHandQty = roundQty(item.onHandQty - comp.actualQty);
        return {
          ...comp,
          frozenUnitCost,
          lineCost,
        };
      });

      // Phase 3: Receive finished equipment SKU once at actual component + labor cost
      const totalOutputCost = roundMoney(componentsTotalCost + input.laborCostAmount);
      const unitOutputCost = roundMoney(totalOutputCost / input.outputQty);
      const existingFinished = stock.get(input.finishedProductId);
      if (existingFinished) {
        existingFinished.mwaCost = calculateMovingWeightedAverage(
          existingFinished.onHandQty,
          existingFinished.mwaCost,
          input.outputQty,
          unitOutputCost,
        );
        existingFinished.onHandQty = roundQty(existingFinished.onHandQty + input.outputQty);
      } else {
        stock.set(input.finishedProductId, {
          productId: input.finishedProductId,
          nameAr: input.finishedProductNameAr,
          onHandQty: input.outputQty,
          reservedQty: 0,
          mwaCost: unitOutputCost,
        });
      }

      const order: AssemblyOrderRecord = {
        id: `asm-${orders.length + 1}`,
        code: `ASM-${String(seq++).padStart(6, '0')}`,
        finishedProductId: input.finishedProductId,
        outputQty: input.outputQty,
        laborCostAmount: input.laborCostAmount,
        totalOutputCost,
        unitOutputCost,
        status: 'COMPLETED',
        components: issuedComponents,
      };
      orders.push(order);
      byIdempotency.set(input.idempotencyKey, order);
      return { order, replayed: false };
    },
    sellFinishedSkuOnly(productId: string, qty: number) {
      const item = stock.get(productId);
      if (!item) {
        throw new InsufficientStockError(productId, 0, qty);
      }
      assertAvailableStock(item.nameAr, item.onHandQty, item.reservedQty, qty);
      item.onHandQty = roundQty(item.onHandQty - qty);
      return { productId, remainingQty: item.onHandQty };
    },
  };
}

export interface AssemblyServicePort {
  listOrders(): AssemblyOrderRecord[] | Promise<AssemblyOrderRecord[]>;
  completeAssembly(
    input: z.infer<typeof completeAssemblySchema>,
  ):
    | { order: AssemblyOrderRecord; replayed: boolean }
    | Promise<{ order: AssemblyOrderRecord; replayed: boolean }>;
}

export function createAssemblyRouter(store: AssemblyServicePort, sessions: SessionStore): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(sessions);
  router.use(requireAuth());

  router.get('/templates', async (_req, res) => {
    try {
      const maybeRepo = store as AssemblyServicePort & {
        listBomTemplates?: () => Promise<unknown[]>;
      };
      const templates = maybeRepo.listBomTemplates ? await maybeRepo.listBomTemplates() : [];
      res.status(200).json({ templates });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل قوالب التجميع' });
    }
  });

  router.post('/templates', async (req, res) => {
    const schema = z.object({
      nameAr: z.string().trim().min(2, 'اسم قالب التجميع مطلوب'),
      finishedProductId: z.string().uuid('اختر المنتج النهائي'),
      lines: z
        .array(
          z.object({
            componentProductId: z.string().uuid('اختر المكوّن'),
            standardQty: z.number().positive(),
          }),
        )
        .min(1, 'أضف مكوّناً واحداً على الأقل'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات قالب التجميع غير صحيحة',
      });
      return;
    }
    try {
      const maybeRepo = store as AssemblyServicePort & {
        createBomTemplate?: (input: z.infer<typeof schema>) => Promise<unknown>;
      };
      if (!maybeRepo.createBomTemplate) {
        res.status(501).json({
          code: 'NOT_IMPLEMENTED',
          messageAr: 'حفظ القوالب يتطلب الاتصال بقاعدة البيانات المحلية',
        });
        return;
      }
      const template = await maybeRepo.createBomTemplate(parsed.data);
      res.status(201).json({ template, messageAr: 'تم حفظ قالب التجميع بنجاح' });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر حفظ قالب التجميع' });
    }
  });

  router.get('/orders', async (_req, res) => {
    try {
      res.status(200).json({ orders: await store.listOrders() });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل أوامر التجميع' });
    }
  });

  router.post('/orders/complete', async (req: AuthenticatedRequest, res) => {
    const parsed = completeAssemblySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات أمر التجميع غير صحيحة',
      });
      return;
    }
    try {
      const result = await store.completeAssembly({
        ...parsed.data,
        actorId: req.authUser?.userId ?? null,
      } as Parameters<typeof store.completeAssembly>[0]);
      res.status(result.replayed ? 200 : 201).json(result);
    } catch (error) {
      if (error instanceof InsufficientStockError) {
        res.status(409).json({ code: 'INSUFFICIENT_STOCK', messageAr: error.message });
        return;
      }
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر إتمام أمر التجميع' });
    }
  });

  return router;
}

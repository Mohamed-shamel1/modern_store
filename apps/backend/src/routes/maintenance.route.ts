import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import {
  assertAvailableStock,
  InsufficientStockError,
  roundMoney,
  roundQty,
} from '../utils/inventory-math.js';

export interface MaintenanceUsedPart {
  id: string;
  productId: string;
  nameAr: string;
  usedQty: number;
  frozenUnitCost: number;
  chargedUnitPrice: number;
  lineTotal: number;
}

export interface MaintenanceOrderRecord {
  id: string;
  code: string;
  customerName: string;
  customerPhone: string;
  deviceTypeAr: string;
  deviceBrandModel: string | null;
  reportedDefectAr: string;
  status:
    | 'RECEIVED'
    | 'INSPECTING'
    | 'IN_REPAIR'
    | 'AWAITING_PARTS'
    | 'COMPLETED'
    | 'DELIVERED'
    | 'CANCELLED';
  intakeDateIso: string;
  deviceTagText: string;
  usedParts: MaintenanceUsedPart[];
  serviceLines: Array<{ descriptionAr: string; laborCharge: number }>;
  invoiceCode: string | null;
  invoiceTotal: number | null;
}

const createIntakeSchema = z.object({
  customerName: z.string().trim().min(2, 'اسم العميل مطلوب'),
  customerPhone: z.string().trim().min(7, 'رقم تليفون العميل إجباري عند استلام جهاز للصيانة'),
  deviceTypeAr: z.string().trim().min(2, 'نوع الجهاز مطلوب'),
  deviceBrandModel: z.string().trim().optional().nullable(),
  reportedDefectAr: z.string().trim().min(2, 'وصف العطل مطلوب'),
});

const issuePartSchema = z.object({
  idempotencyKey: z.string().trim().min(4),
  productId: z.string().min(1),
  nameAr: z.string().min(1),
  qty: z.number().positive(),
  chargedUnitPrice: z.number().min(0),
});

const updateStatusSchema = z.object({
  status: z.enum([
    'RECEIVED',
    'INSPECTING',
    'IN_REPAIR',
    'AWAITING_PARTS',
    'COMPLETED',
    'DELIVERED',
    'CANCELLED',
  ]),
});

const generateInvoiceSchema = z.object({
  laborCharge: z.number().min(0).default(0),
  laborDescriptionAr: z.string().trim().default('مصنعية صيانة'),
});

export function buildPhysicalDeviceTagText(order: {
  code: string;
  customerName: string;
  deviceTypeAr: string;
  deviceBrandModel: string | null;
  intakeDateIso: string;
}): string {
  // FR-MNT-02: Omit customer phone number on exposed physical workshop tags!
  const deviceLabel = order.deviceBrandModel
    ? `${order.deviceTypeAr} (${order.deviceBrandModel})`
    : order.deviceTypeAr;
  return [
    `رقم الصيانة: ${order.code}`,
    `العميل: ${order.customerName}`,
    `الجهاز: ${deviceLabel}`,
    `تاريخ الاستلام: ${order.intakeDateIso.slice(0, 10)}`,
  ].join('\n');
}

export function createMemoryMaintenanceStore(
  initialParts: Array<{
    productId: string;
    nameAr: string;
    onHandQty: number;
    mwaCost: number;
  }> = [],
) {
  const partsStock = new Map(initialParts.map((p) => [p.productId, { ...p }]));
  const orders: MaintenanceOrderRecord[] = [];
  const issuedIdempotency = new Map<string, MaintenanceUsedPart>();
  let seq = 1;
  let invSeq = 1;

  return {
    getPartStock: (productId: string) => partsStock.get(productId) ?? null,
    listOrders: () => orders,
    createIntake(input: z.infer<typeof createIntakeSchema>): MaintenanceOrderRecord {
      const code = `MNT-${String(seq++).padStart(6, '0')}`;
      const intakeDateIso = new Date().toISOString();
      const order: MaintenanceOrderRecord = {
        id: `mnt-${orders.length + 1}`,
        code,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        deviceTypeAr: input.deviceTypeAr,
        deviceBrandModel: input.deviceBrandModel ?? null,
        reportedDefectAr: input.reportedDefectAr,
        status: 'RECEIVED',
        intakeDateIso,
        deviceTagText: buildPhysicalDeviceTagText({
          code,
          customerName: input.customerName,
          deviceTypeAr: input.deviceTypeAr,
          deviceBrandModel: input.deviceBrandModel ?? null,
          intakeDateIso,
        }),
        usedParts: [],
        serviceLines: [],
        invoiceCode: null,
        invoiceTotal: null,
      };
      orders.push(order);
      return order;
    },
    issueActualPart(orderId: string, input: z.infer<typeof issuePartSchema>) {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return null;

      if (issuedIdempotency.has(input.idempotencyKey)) {
        return { part: issuedIdempotency.get(input.idempotencyKey)!, replayed: true };
      }

      const stockItem = partsStock.get(input.productId);
      if (!stockItem) {
        throw new InsufficientStockError(input.nameAr, 0, input.qty);
      }
      assertAvailableStock(stockItem.nameAr, stockItem.onHandQty, 0, input.qty);

      // ERP-29: Deduct spare part ONCE when actually confirmed used in the workshop
      stockItem.onHandQty = roundQty(stockItem.onHandQty - input.qty);
      const part: MaintenanceUsedPart = {
        id: `mp-${order.usedParts.length + 1}`,
        productId: input.productId,
        nameAr: input.nameAr,
        usedQty: input.qty,
        frozenUnitCost: stockItem.mwaCost,
        chargedUnitPrice: input.chargedUnitPrice,
        lineTotal: roundMoney(input.qty * input.chargedUnitPrice),
      };
      order.usedParts.push(part);
      issuedIdempotency.set(input.idempotencyKey, part);
      return { part, replayed: false };
    },
    updateOrderStatus(orderId: string, status: MaintenanceOrderRecord['status']) {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return null;
      order.status = status;
      return order;
    },
    generateCustomerInvoice(orderId: string, input: z.infer<typeof generateInvoiceSchema>) {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return null;

      // ERP-29: Creating or reprinting the maintenance invoice NEVER deducts stock again!
      if (!order.invoiceCode) {
        order.invoiceCode = `INV-M-${String(invSeq++).padStart(5, '0')}`;
        if (input.laborCharge > 0) {
          order.serviceLines.push({
            descriptionAr: input.laborDescriptionAr,
            laborCharge: input.laborCharge,
          });
        }
        const partsTotal = order.usedParts.reduce((s, p) => s + p.lineTotal, 0);
        const laborTotal = order.serviceLines.reduce((s, l) => s + l.laborCharge, 0);
        order.invoiceTotal = roundMoney(partsTotal + laborTotal);
        order.status = 'COMPLETED';
      }

      return {
        invoiceCode: order.invoiceCode,
        customerName: order.customerName,
        stockDeductionsOnInvoice: 0,
        usedParts: order.usedParts.map((p) => ({
          nameAr: p.nameAr,
          qty: p.usedQty,
          unitPrice: p.chargedUnitPrice,
          lineTotal: p.lineTotal,
          // frozenUnitCost intentionally omitted from customer-facing copy (FR-MNT-06)
        })),
        serviceLines: order.serviceLines,
        totalPayable: order.invoiceTotal,
      };
    },
  };
}

export interface MaintenanceServicePort {
  listOrders(): MaintenanceOrderRecord[] | Promise<MaintenanceOrderRecord[]>;
  createIntake(
    input: z.infer<typeof createIntakeSchema>,
  ): MaintenanceOrderRecord | Promise<MaintenanceOrderRecord>;
  issueActualPart(
    orderId: string,
    input: z.infer<typeof issuePartSchema>,
  ):
    | { part: MaintenanceUsedPart; replayed: boolean }
    | null
    | Promise<{ part: MaintenanceUsedPart; replayed: boolean } | null>;
  generateCustomerInvoice(
    orderId: string,
    input: z.infer<typeof generateInvoiceSchema>,
  ):
    | {
        invoiceCode: string;
        customerName: string;
        stockDeductionsOnInvoice: number;
        usedParts: Array<{ nameAr: string; qty: number; unitPrice: number; lineTotal: number }>;
        serviceLines: Array<{ descriptionAr: string; laborCharge: number }>;
        totalPayable: number | null;
      }
    | null
    | Promise<{
        invoiceCode: string;
        customerName: string;
        stockDeductionsOnInvoice: number;
        usedParts: Array<{ nameAr: string; qty: number; unitPrice: number; lineTotal: number }>;
        serviceLines: Array<{ descriptionAr: string; laborCharge: number }>;
        totalPayable: number | null;
      } | null>;
}

export function createMaintenanceRouter(
  store: MaintenanceServicePort,
  sessions: SessionStore,
): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(sessions);
  router.use(requireAuth());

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
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل طلبات الصيانة' });
    }
  });

  router.post('/orders', async (req: AuthenticatedRequest, res) => {
    const parsed = createIntakeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'PHONE_REQUIRED_FOR_MAINTENANCE',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات استلام الصيانة غير مكتملة',
      });
      return;
    }
    try {
      const order = await store.createIntake({
        ...parsed.data,
        actorId: req.authUser?.userId ?? null,
      } as Parameters<typeof store.createIntake>[0]);
      res.status(201).json({ order });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تسجيل استلام الصيانة' });
    }
  });

  router.post('/orders/:id/issue-part', async (req: AuthenticatedRequest, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const parsed = issuePartSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات صرف قطعة الغيار غير صحيحة',
      });
      return;
    }
    try {
      const result = await store.issueActualPart(id, {
        ...parsed.data,
        actorId: req.authUser?.userId ?? null,
      } as Parameters<typeof store.issueActualPart>[1]);
      if (!result) {
        res.status(404).json({ code: 'ORDER_NOT_FOUND', messageAr: 'طلب الصيانة غير موجود' });
        return;
      }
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
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر صرف قطعة الغيار' });
    }
  });

  router.patch('/orders/:id/status', async (req: AuthenticatedRequest, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: 'حالة الصيانة غير صالحة',
      });
      return;
    }
    try {
      const maybeStore = store as MaintenanceServicePort & {
        updateOrderStatus?: (
          orderId: string,
          status: MaintenanceOrderRecord['status'],
        ) => MaintenanceOrderRecord | null | Promise<MaintenanceOrderRecord | null>;
      };
      if (!maybeStore.updateOrderStatus) {
        res.status(501).json({ code: 'NOT_IMPLEMENTED', messageAr: 'تحديث الحالة غير مدعوم' });
        return;
      }
      const order = await maybeStore.updateOrderStatus(id, parsed.data.status);
      if (!order) {
        res.status(404).json({ code: 'ORDER_NOT_FOUND', messageAr: 'طلب الصيانة غير موجود' });
        return;
      }
      res.status(200).json({ order, messageAr: 'تم تحديث حالة الصيانة بنجاح' });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحديث حالة الصيانة' });
    }
  });

  router.post('/orders/:id/generate-invoice', async (req: AuthenticatedRequest, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const parsed = generateInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', messageAr: 'بيانات الفاتورة غير صحيحة' });
      return;
    }
    try {
      const invoice = await store.generateCustomerInvoice(id, parsed.data);
      if (!invoice) {
        res.status(404).json({ code: 'ORDER_NOT_FOUND', messageAr: 'طلب الصيانة غير موجود' });
        return;
      }
      res.status(200).json({ invoice });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر إصدار فاتورة الصيانة' });
    }
  });

  return router;
}

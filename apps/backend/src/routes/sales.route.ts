import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import { roundMoney } from '../utils/inventory-math.js';
import {
  buildCustomerReceiptText,
  calculateInvoiceTotalsWithSurcharge,
  type ComputedInvoiceTotals,
} from '../utils/sales-math.js';

export interface StoredSaleInvoice {
  id: string;
  code: string;
  sourceType?: 'POS_SALE' | 'MAINTENANCE';
  status: 'DRAFT' | 'CONFIRMED';
  customerName: string;
  customerPhone: string | null;
  paidAmount: number;
  remainingAmount: number;
  paymentMethod: 'CASH' | 'VODAFONE_CASH' | 'INSTAPAY' | 'CREDIT';
  totals: ComputedInvoiceTotals;
  customerReceiptText: string;
  idempotencyKey?: string;
  createdAt?: string;
  sellerName?: string;
}

const createSaleSchema = z.object({
  idempotencyKey: z.string().trim().min(4).optional(),
  sellerEmployeeId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().min(2, 'اسم العميل مطلوب في كل فاتورة'),
  customerPhone: z.string().trim().max(40).optional().nullable(),
  paymentMethod: z.enum(['CASH', 'VODAFONE_CASH', 'INSTAPAY', 'CREDIT']).default('CASH'),
  paidAmount: z.number().min(0).optional(),
  sellerCommissionRatePct: z.number().min(0).max(100).default(0),
  confirmNow: z.boolean().default(false),
  lines: z
    .array(
      z.object({
        id: z.string().min(1),
        descriptionAr: z.string().trim().min(1),
        qty: z.number().positive(),
        baseUnitPrice: z.number().min(0),
        discountAmount: z.number().min(0).optional(),
        isCommissionEligible: z.boolean().optional(),
      }),
    )
    .min(1, 'يجب إضافة بند واحد على الأقل للفاتورة'),
});

export interface SalesServicePort {
  listInvoices(): StoredSaleInvoice[] | Promise<StoredSaleInvoice[]>;
  getById(id: string): StoredSaleInvoice | null | Promise<StoredSaleInvoice | null>;
  createInvoice(
    input: z.infer<typeof createSaleSchema> & {
      actorId?: string | null;
      sellerEmployeeId?: string | null;
    },
  ):
    | {
        invoice: StoredSaleInvoice;
        replayed: boolean;
        error?: { status: number; code: string; messageAr: string };
      }
    | Promise<{
        invoice: StoredSaleInvoice;
        replayed: boolean;
        error?: { status: number; code: string; messageAr: string };
      }>;
  deleteDraft(id: string):
    | {
        ok: boolean;
        error?: { status: number; code: string; messageAr: string };
      }
    | Promise<{
        ok: boolean;
        error?: { status: number; code: string; messageAr: string };
      }>;
}

export function createMemorySalesStore(): SalesServicePort {
  const invoices: StoredSaleInvoice[] = [];
  const byIdempotency = new Map<string, StoredSaleInvoice>();
  let seq = 1;

  return {
    listInvoices: () => invoices,
    getById: (id) => invoices.find((inv) => inv.id === id) ?? null,
    createInvoice(input) {
      if (input.confirmNow && input.idempotencyKey && byIdempotency.has(input.idempotencyKey)) {
        return { invoice: byIdempotency.get(input.idempotencyKey)!, replayed: true };
      }

      const totals = calculateInvoiceTotalsWithSurcharge(
        input.lines,
        input.sellerCommissionRatePct,
      );
      const rawPaid =
        input.paidAmount !== undefined
          ? input.paidAmount
          : input.paymentMethod === 'CREDIT'
            ? 0
            : totals.customerPayable;
      const paidAmount = roundMoney(Math.min(totals.customerPayable, rawPaid));
      const remainingAmount = roundMoney(Math.max(0, totals.customerPayable - paidAmount));

      // OD-02: Phone mandatory on Credit sales (any unpaid remaining balance)
      if (
        input.confirmNow &&
        remainingAmount > 0 &&
        (!input.customerPhone || input.customerPhone.trim().length < 7)
      ) {
        return {
          invoice: null as unknown as StoredSaleInvoice,
          replayed: false,
          error: {
            status: 400,
            code: 'PHONE_REQUIRED_FOR_CREDIT',
            messageAr: 'رقم تليفون العميل إجباري في فواتير البيع الآجل أو المدفوعة جزئياً',
          },
        };
      }

      const code = `INV-${String(seq++).padStart(6, '0')}`;
      const invoice: StoredSaleInvoice = {
        id: `sale-${invoices.length + 1}`,
        code,
        status: input.confirmNow ? 'CONFIRMED' : 'DRAFT',
        customerName: input.customerName,
        customerPhone: input.customerPhone ?? null,
        paidAmount,
        remainingAmount,
        paymentMethod: input.paymentMethod,
        totals,
        customerReceiptText: buildCustomerReceiptText({
          invoiceCode: code,
          customerName: input.customerName,
          lines: totals.lines,
          customerPayable: totals.customerPayable,
          paidAmount,
          remainingAmount,
        }),
        idempotencyKey: input.idempotencyKey,
      };
      invoices.push(invoice);
      if (input.confirmNow && input.idempotencyKey) {
        byIdempotency.set(input.idempotencyKey, invoice);
      }
      return { invoice, replayed: false };
    },
    deleteDraft(id) {
      const idx = invoices.findIndex((i) => i.id === id);
      if (idx === -1) {
        return {
          ok: false,
          error: { status: 404, code: 'INVOICE_NOT_FOUND', messageAr: 'الفاتورة غير موجودة' },
        };
      }
      if (invoices[idx]!.status === 'CONFIRMED') {
        return {
          ok: false,
          error: {
            status: 409,
            code: 'IMMUTABLE_DOCUMENT',
            messageAr: 'لا يمكن حذف فاتورة مؤكدة — التصحيح يتم عبر مرتجع مرتبط فقط',
          },
        };
      }
      invoices.splice(idx, 1);
      return { ok: true };
    },
  };
}

function redactInvoiceForRole(inv: StoredSaleInvoice, role: 'OWNER' | 'STAFF') {
  if (role === 'OWNER') {
    return inv;
  }
  return {
    ...inv,
    totals: {
      customerPayable: inv.totals.customerPayable,
      lines: inv.totals.lines.map((l) => ({
        id: l.id,
        descriptionAr: l.descriptionAr,
        qty: l.qty,
        customerUnitPrice: l.customerUnitPrice,
        customerLineTotal: l.customerLineTotal,
      })),
    },
  };
}

export function createSalesRouter(service: SalesServicePort, sessions: SessionStore): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(sessions);
  router.use(requireAuth());

  router.get('/customers', async (_req, res) => {
    try {
      const maybeRepo = service as SalesServicePort & { listCustomers?: () => Promise<unknown[]> };
      const customers = maybeRepo.listCustomers ? await maybeRepo.listCustomers() : [];
      res.status(200).json({ customers });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل قائمة العملاء' });
    }
  });

  router.get('/daily-summary', async (req: AuthenticatedRequest, res) => {
    const dateParam = typeof req.query.date === 'string' ? req.query.date : undefined;
    try {
      const maybeRepo = service as SalesServicePort & {
        getDailySummary?: (date?: string) => Promise<{
          date: string;
          totals: {
            invoiceCount: number;
            salesCount: number;
            maintenanceCount: number;
            totalAmount: number;
            paidAmount: number;
            remainingAmount: number;
          };
          invoices: StoredSaleInvoice[];
        }>;
      };
      if (!maybeRepo.getDailySummary) {
        res.status(200).json({
          date: dateParam ?? new Date().toISOString().slice(0, 10),
          totals: {
            invoiceCount: 0,
            salesCount: 0,
            maintenanceCount: 0,
            totalAmount: 0,
            paidAmount: 0,
            remainingAmount: 0,
          },
          invoices: [],
        });
        return;
      }
      const summary = await maybeRepo.getDailySummary(dateParam);
      const role = req.authUser!.role;
      res.status(200).json({
        date: summary.date,
        totals: summary.totals,
        invoices: summary.invoices.map((i) => redactInvoiceForRole(i, role)),
      });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل ملخص مبيعات اليوم' });
    }
  });

  router.get('/customers/:id/invoices', async (req: AuthenticatedRequest, res) => {
    const customerId = typeof req.params.id === 'string' ? req.params.id : '';
    try {
      const maybeRepo = service as SalesServicePort & {
        listInvoicesByCustomer?: (id: string) => Promise<StoredSaleInvoice[]>;
      };
      const list = maybeRepo.listInvoicesByCustomer
        ? await maybeRepo.listInvoicesByCustomer(customerId)
        : [];
      const role = req.authUser!.role;
      res.status(200).json({ invoices: list.map((i) => redactInvoiceForRole(i, role)) });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل فواتير العميل' });
    }
  });

  router.get('/invoices', async (req: AuthenticatedRequest, res) => {
    try {
      const role = req.authUser!.role;
      const list = await service.listInvoices();
      res.status(200).json({ invoices: list.map((i) => redactInvoiceForRole(i, role)) });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل فواتير البيع' });
    }
  });

  router.post('/invoices', async (req: AuthenticatedRequest, res) => {
    const parsed = createSaleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات الفاتورة غير صحيحة',
      });
      return;
    }
    try {
      const isOwner = req.authUser!.role === 'OWNER';
      const hasDiscount = parsed.data.lines.some((l) => (l.discountAmount ?? 0) > 0);
      if (hasDiscount && !isOwner) {
        res.status(403).json({
          code: 'OWNER_REQUIRED_FOR_DISCOUNT',
          messageAr: 'إضافة خصم على الفاتورة متاحة لصاحب المحل (OWNER) فقط',
        });
        return;
      }
      // F2: STAFF cannot attribute a sale to another employee; commission rate is loaded server-side from Employee.
      const resolvedSellerEmployeeId = isOwner
        ? (parsed.data.sellerEmployeeId ?? req.authUser!.employeeId)
        : req.authUser!.employeeId;
      const result = await service.createInvoice({
        ...parsed.data,
        actorId: req.authUser!.userId,
        sellerEmployeeId: resolvedSellerEmployeeId,
      });
      if (result.error) {
        res.status(result.error.status).json({
          code: result.error.code,
          messageAr: result.error.messageAr,
        });
        return;
      }
      const role = req.authUser!.role;
      res.status(result.replayed ? 200 : 201).json({
        replayed: result.replayed,
        invoice: redactInvoiceForRole(result.invoice, role),
      });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      if (error instanceof Error && error.message.startsWith('INSUFFICIENT_STOCK:')) {
        const name = error.message.replace('INSUFFICIENT_STOCK:', '');
        res.status(409).json({
          code: 'INSUFFICIENT_STOCK',
          messageAr: `الكمية غير كافية للصنف "${name}" بسبب عملية بيع متزامنة — يرجى تحديث الأرصدة والمحاولة مجدداً`,
        });
        return;
      }
      if (
        error instanceof Error &&
        error.message.includes('chk_stock_balances_on_hand_non_negative')
      ) {
        res.status(409).json({
          code: 'INSUFFICIENT_STOCK',
          messageAr:
            'الكمية غير كافية في المخزون لإتمام البيع — يرجى تحديث الأرصدة والمحاولة مرة أخرى',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر إنشاء الفاتورة' });
    }
  });

  router.post('/invoices/:id/collect', async (req: AuthenticatedRequest, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const collectSchema = z.object({
      amount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
      accountCode: z.enum(['CASH_MAIN', 'VODAFONE_CASH', 'INSTAPAY']).default('CASH_MAIN'),
      idempotencyKey: z.string().trim().min(4).optional(),
    });
    const parsed = collectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات التحصيل غير صحيحة',
      });
      return;
    }
    try {
      const maybeRepo = service as SalesServicePort & {
        collectInvoicePayment?: (input: {
          invoiceId: string;
          amount: number;
          accountCode: 'CASH_MAIN' | 'VODAFONE_CASH' | 'INSTAPAY';
          idempotencyKey?: string;
          actorId?: string | null;
        }) => Promise<{
          invoice?: StoredSaleInvoice;
          error?: { status: number; code: string; messageAr: string };
        }>;
      };
      if (!maybeRepo.collectInvoicePayment) {
        res.status(501).json({
          code: 'NOT_IMPLEMENTED',
          messageAr: 'تحصيل الدفعات يتطلب الاتصال بقاعدة البيانات المحلية',
        });
        return;
      }
      const result = await maybeRepo.collectInvoicePayment({
        invoiceId: id,
        amount: parsed.data.amount,
        accountCode: parsed.data.accountCode,
        idempotencyKey: parsed.data.idempotencyKey,
        actorId: req.authUser!.userId,
      });
      if (result.error) {
        res.status(result.error.status).json({
          code: result.error.code,
          messageAr: result.error.messageAr,
        });
        return;
      }
      const role = req.authUser!.role;
      res.status(200).json({
        messageAr: 'تم تحصيل الدفعة وتسجيلها في الخزينة والوردية بنجاح',
        invoice: redactInvoiceForRole(result.invoice!, role),
      });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحصيل الدفعة' });
    }
  });

  router.delete('/invoices/:id', async (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    try {
      const result = await service.deleteDraft(id);
      if (!result.ok && result.error) {
        res.status(result.error.status).json({
          code: result.error.code,
          messageAr: result.error.messageAr,
        });
        return;
      }
      res.status(200).json({ messageAr: 'تم حذف المسودة بنجاح' });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر حذف المسودة' });
    }
  });

  return router;
}

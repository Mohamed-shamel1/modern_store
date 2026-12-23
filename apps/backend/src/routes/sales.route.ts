import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import type { SessionStore } from '../services/identity.repository.js';
import { roundMoney } from '../utils/inventory-math.js';
import {
  buildCustomerReceiptText,
  calculateInvoiceTotalsWithSurcharge,
  type ComputedInvoiceTotals,
} from '../utils/sales-math.js';

export interface StoredSaleInvoice {
  id: string;
  code: string;
  status: 'DRAFT' | 'CONFIRMED';
  customerName: string;
  customerPhone: string | null;
  paidAmount: number;
  remainingAmount: number;
  paymentMethod: 'CASH' | 'VODAFONE_CASH' | 'INSTAPAY' | 'CREDIT';
  totals: ComputedInvoiceTotals;
  customerReceiptText: string;
  idempotencyKey?: string;
}

const createSaleSchema = z.object({
  idempotencyKey: z.string().trim().min(4).optional(),
  customerName: z.string().trim().min(2, 'اسم العميل مطلوب في كل فاتورة'),
  customerPhone: z.string().trim().max(40).optional().nullable(),
  paymentMethod: z.enum(['CASH', 'VODAFONE_CASH', 'INSTAPAY', 'CREDIT']).default('CASH'),
  paidAmount: z.number().min(0).default(0),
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
  listInvoices(): StoredSaleInvoice[];
  getById(id: string): StoredSaleInvoice | null;
  createInvoice(input: z.infer<typeof createSaleSchema>): {
    invoice: StoredSaleInvoice;
    replayed: boolean;
    error?: { status: number; code: string; messageAr: string };
  };
  deleteDraft(id: string): {
    ok: boolean;
    error?: { status: number; code: string; messageAr: string };
  };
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
      const paidAmount = roundMoney(Math.min(totals.customerPayable, input.paidAmount));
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

  router.get('/invoices', (req: AuthenticatedRequest, res) => {
    const role = req.authUser!.role;
    res
      .status(200)
      .json({ invoices: service.listInvoices().map((i) => redactInvoiceForRole(i, role)) });
  });

  router.post('/invoices', (req: AuthenticatedRequest, res) => {
    const parsed = createSaleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات الفاتورة غير صحيحة',
      });
      return;
    }
    const result = service.createInvoice(parsed.data);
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
  });

  router.delete('/invoices/:id', (req, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const result = service.deleteDraft(id);
    if (!result.ok && result.error) {
      res.status(result.error.status).json({
        code: result.error.code,
        messageAr: result.error.messageAr,
      });
      return;
    }
    res.status(200).json({ messageAr: 'تم حذف المسودة بنجاح' });
  });

  return router;
}

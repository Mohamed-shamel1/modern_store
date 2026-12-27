import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import { roundMoney } from '../utils/inventory-math.js';

export type TreasuryAccountCode = 'CASH_MAIN' | 'VODAFONE_CASH' | 'INSTAPAY';

export interface TreasuryShiftRecord {
  id: string;
  status: 'OPEN' | 'CLOSED';
  openingCash: number;
  expectedCash: number;
  countedCash: number | null;
  varianceCash: number | null;
  varianceReason: string | null;
}

const openShiftSchema = z.object({
  openingCash: z.number().min(0).default(0),
});

const closeShiftSchema = z.object({
  countedCash: z.number().min(0),
  varianceReason: z.string().trim().optional().nullable(),
});

const recordTxSchema = z.object({
  accountCode: z.enum(['CASH_MAIN', 'VODAFONE_CASH', 'INSTAPAY']),
  amount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
  descriptionAr: z.string().trim().min(2, 'البيان مطلوب'),
  categoryAr: z.string().trim().min(2).max(60).optional(),
});

/**
 * Operational treasury & cashier shift engine (FR-FIN-01, FR-FIN-02).
 * Strictly separates physical CASH_MAIN drawer counts from electronic wallets.
 */
export function createMemoryTreasuryStore() {
  const balances: Record<TreasuryAccountCode, number> = {
    CASH_MAIN: 0,
    VODAFONE_CASH: 0,
    INSTAPAY: 0,
  };
  let activeShift: TreasuryShiftRecord | null = null;
  const expenses: Array<{
    id: string;
    accountCode: TreasuryAccountCode;
    amount: number;
    descriptionAr: string;
  }> = [];

  return {
    getBalances: () => ({ ...balances }),
    getActiveShift: () => activeShift,
    listExpenses: () => expenses,
    openShift(openingCash: number) {
      activeShift = {
        id: `shift-1`,
        status: 'OPEN',
        openingCash: roundMoney(openingCash),
        expectedCash: roundMoney(openingCash),
        countedCash: null,
        varianceCash: null,
        varianceReason: null,
      };
      balances.CASH_MAIN = roundMoney(openingCash);
      return activeShift;
    },
    recordCollection(accountCode: TreasuryAccountCode, amount: number) {
      balances[accountCode] = roundMoney(balances[accountCode] + amount);
      // Electronic wallets NEVER affect physical cash drawer expectedCash (FR-FIN-02)
      if (accountCode === 'CASH_MAIN' && activeShift?.status === 'OPEN') {
        activeShift.expectedCash = roundMoney(activeShift.expectedCash + amount);
      }
      return balances[accountCode];
    },
    recordExpense(accountCode: TreasuryAccountCode, amount: number, descriptionAr: string) {
      balances[accountCode] = roundMoney(balances[accountCode] - amount);
      if (accountCode === 'CASH_MAIN' && activeShift?.status === 'OPEN') {
        activeShift.expectedCash = roundMoney(activeShift.expectedCash - amount);
      }
      const exp = { id: `exp-${expenses.length + 1}`, accountCode, amount, descriptionAr };
      expenses.push(exp);
      return exp;
    },
    closeShift(countedCash: number, varianceReason?: string | null) {
      if (!activeShift || activeShift.status !== 'OPEN') {
        return { error: { status: 409, code: 'NO_OPEN_SHIFT', messageAr: 'لا توجد وردية مفتوحة' } };
      }
      const variance = roundMoney(countedCash - activeShift.expectedCash);
      if (variance !== 0 && (!varianceReason || varianceReason.trim().length < 2)) {
        return {
          error: {
            status: 400,
            code: 'VARIANCE_REASON_REQUIRED',
            messageAr: 'يجب كتابة سبب العجز أو الزيادة عند وجود فرق في جرد الدرج',
          },
        };
      }
      activeShift.countedCash = roundMoney(countedCash);
      activeShift.varianceCash = variance;
      activeShift.varianceReason = varianceReason ?? null;
      activeShift.status = 'CLOSED';
      return { shift: activeShift };
    },
  };
}

export interface TreasuryServicePort {
  getBalances(): Record<TreasuryAccountCode, number> | Promise<Record<TreasuryAccountCode, number>>;
  getActiveShift(): TreasuryShiftRecord | null | Promise<TreasuryShiftRecord | null>;
  openShift(
    openingCash: number,
    actorId?: string | null,
  ): TreasuryShiftRecord | Promise<TreasuryShiftRecord>;
  recordCollection(
    accountCode: TreasuryAccountCode,
    amount: number,
    descriptionAr: string,
    actorId?: string | null,
  ): number | Promise<number>;
  recordExpense(
    accountCode: TreasuryAccountCode,
    amount: number,
    descriptionAr: string,
    categoryAr?: string,
    actorId?: string | null,
  ):
    | { id: string; accountCode: TreasuryAccountCode; amount: number; descriptionAr: string }
    | Promise<{
        id: string;
        accountCode: TreasuryAccountCode;
        amount: number;
        descriptionAr: string;
      }>;
  closeShift(
    countedCash: number,
    varianceReason?: string | null,
  ):
    | {
        shift?: TreasuryShiftRecord;
        error?: { status: number; code: string; messageAr: string };
      }
    | Promise<{
        shift?: TreasuryShiftRecord;
        error?: { status: number; code: string; messageAr: string };
      }>;
}

export function createTreasuryRouter(store: TreasuryServicePort, sessions: SessionStore): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(sessions);
  router.use(requireAuth(), requireRole('OWNER'));

  router.get('/balances', async (_req, res) => {
    try {
      res.status(200).json({
        balances: await store.getBalances(),
        activeShift: await store.getActiveShift(),
      });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تحميل أرصدة الخزينة' });
    }
  });

  router.post('/shifts/open', async (req: AuthenticatedRequest, res) => {
    const parsed = openShiftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', messageAr: 'رصيد الافتتاح غير صحيح' });
      return;
    }
    try {
      res.status(201).json({
        shift: await store.openShift(parsed.data.openingCash, req.authUser?.userId ?? null),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error as Error & { code?: string }).code === 'SHIFT_ALREADY_OPEN'
      ) {
        res.status(409).json({
          code: 'SHIFT_ALREADY_OPEN',
          messageAr: error.message,
        });
        return;
      }
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر فتح الوردية' });
    }
  });

  router.post('/shifts/close', async (req: AuthenticatedRequest, res) => {
    const parsed = closeShiftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', messageAr: 'المبلغ الفعلي غير صحيح' });
      return;
    }
    try {
      const result = await store.closeShift(parsed.data.countedCash, parsed.data.varianceReason);
      if (result.error) {
        res.status(result.error.status).json({
          code: result.error.code,
          messageAr: result.error.messageAr,
        });
        return;
      }
      res.status(200).json({ shift: result.shift });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر إغلاق الوردية' });
    }
  });

  // S6: Legacy free-text collection endpoint; invoice-linked payments should use POST /sales/invoices/:id/collect
  router.post('/collections', async (req: AuthenticatedRequest, res) => {
    res.setHeader(
      'X-Deprecated-Endpoint',
      'Use POST /api/v1/sales/invoices/:id/collect for invoice-linked customer collections',
    );
    const parsed = recordTxSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', messageAr: 'بيانات التحصيل غير صحيحة' });
      return;
    }
    try {
      const balance = await store.recordCollection(
        parsed.data.accountCode,
        parsed.data.amount,
        parsed.data.descriptionAr,
        req.authUser?.userId ?? null,
      );
      res.status(201).json({ accountCode: parsed.data.accountCode, balance });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تسجيل التحصيل' });
    }
  });

  router.post('/expenses', async (req: AuthenticatedRequest, res) => {
    const parsed = recordTxSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', messageAr: 'بيانات المصروف غير صحيحة' });
      return;
    }
    try {
      const expense = await store.recordExpense(
        parsed.data.accountCode,
        parsed.data.amount,
        parsed.data.descriptionAr,
        parsed.data.categoryAr,
        req.authUser?.userId ?? null,
      );
      res.status(201).json({ expense, balances: await store.getBalances() });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر تسجيل المصروف' });
    }
  });

  return router;
}

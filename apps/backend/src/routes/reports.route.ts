import ExcelJS from 'exceljs';
import { Router } from 'express';
import { z } from 'zod';
import { createAuthMiddleware } from '../middleware/auth.middleware.js';
import { getPrismaClient } from '../services/database.service.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import { PrismaSettingsAndReportsRepository } from '../services/reports.repository.js';
import { roundMoney, roundQty } from '../utils/inventory-math.js';

/**
 * Operational profit formula (FR-REP-03):
 * - Uses immutable frozen COGS when goods are sold/consumed.
 * - Subtracts operating expenses separately.
 * - Unsold supplier inventory purchases are NOT double-counted as operating expenses.
 */
export function calculateOperationalProfit(params: {
  netBaseRevenue: number;
  cogsFrozenIssueCost: number;
  operatingExpenses: number;
}) {
  const grossProfit = roundMoney(params.netBaseRevenue - params.cogsFrozenIssueCost);
  const netOperationalProfit = roundMoney(grossProfit - params.operatingExpenses);
  return {
    netBaseRevenue: roundMoney(params.netBaseRevenue),
    cogsFrozenIssueCost: roundMoney(params.cogsFrozenIssueCost),
    grossProfit,
    operatingExpenses: roundMoney(params.operatingExpenses),
    netOperationalProfit,
  };
}

const approveStocktakeSchema = z.object({
  productNameAr: z.string().min(1),
  expectedQty: z.number().min(0),
  countedQty: z.number().min(0),
  snapshotLastMovementAt: z.string().nullable(),
  currentLastMovementAt: z.string().nullable(),
  reasonAr: z.string().trim().min(2, 'سبب فرق الجرد مطلوب'),
});

const profitSummarySchema = z.object({
  netBaseRevenue: z.number().min(0),
  cogsFrozenIssueCost: z.number().min(0),
  operatingExpenses: z.number().min(0),
});

export async function generateOfflineRtlExcelBuffer(
  sheetNameAr: string,
  headers: string[],
  rows: Array<Array<string | number>>,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Modern Store ERP (مودرن أستور)';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetNameAr, {
    views: [{ rightToLeft: true }],
  });
  sheet.addRow(headers);
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, name: 'Cairo' };
  for (const row of rows) {
    sheet.addRow(row);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * All cost/profit reports and stocktake approvals are strictly OWNER-only (OD-03).
 */
export function createReportsRouter(sessions: SessionStore): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(sessions);
  router.use(requireAuth(), requireRole('OWNER'));

  router.post('/stocktake/approve', (req, res) => {
    const parsed = approveStocktakeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات اعتماد الجرد غير صحيحة',
      });
      return;
    }

    // FR-INV-04: Reject stale counts if intervening movements occurred after snapshot!
    if (parsed.data.snapshotLastMovementAt !== parsed.data.currentLastMovementAt) {
      res.status(409).json({
        code: 'STALE_STOCKTAKE_CONFLICT',
        messageAr: `تعذر اعتماد الجرد للصنف "${parsed.data.productNameAr}" لحدوث حركات مخزون جديدة بعد لقطة الجرد — يرجى تحديث اللقطة وإعادة المراجعة`,
      });
      return;
    }

    const varianceQty = roundQty(parsed.data.countedQty - parsed.data.expectedQty);
    res.status(200).json({
      approved: true,
      varianceQty,
      reasonAr: parsed.data.reasonAr,
    });
  });

  router.get('/dashboard-analytics', async (req, res) => {
    const rawDays = Number(req.query.days);
    const days = rawDays === 7 || rawDays === 90 ? rawDays : 30;
    try {
      const analyticsRepo = new PrismaSettingsAndReportsRepository();
      const analytics = await analyticsRepo.getDashboardAnalytics(days);
      res.status(200).json({ analytics });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({
        code: 'INTERNAL_ERROR',
        messageAr: 'تعذر تحميل تحليلات لوحة التحكم',
      });
    }
  });

  router.get('/live-profit', async (req, res) => {
    const prisma = getPrismaClient();
    if (!prisma) {
      res.status(503).json({
        code: 'DATABASE_UNAVAILABLE',
        messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
      });
      return;
    }
    const fromParam =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : null;
    const toParam =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : null;

    const dateFilter =
      fromParam || toParam
        ? {
            gte: fromParam ? new Date(`${fromParam}T00:00:00.000+02:00`) : undefined,
            lte: toParam ? new Date(`${toParam}T23:59:59.999+02:00`) : undefined,
          }
        : undefined;

    try {
      const [invoices, expenses] = await Promise.all([
        prisma.salesInvoice.findMany({
          where: {
            status: 'CONFIRMED',
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
          include: {
            lines: { select: { qty: true, frozenUnitCost: true, returnedQty: true } },
          },
        }),
        prisma.expense.aggregate({
          where: dateFilter ? { expenseDate: dateFilter } : {},
          _sum: { amount: true },
        }),
      ]);

      const netBaseRevenue = roundMoney(
        invoices.reduce(
          (sum, inv) => sum + (Number(inv.baseSubtotal) - Number(inv.discountAmount)),
          0,
        ),
      );
      const cogsFrozenIssueCost = roundMoney(
        invoices.reduce(
          (sum, inv) =>
            sum +
            inv.lines.reduce((lineSum, l) => {
              const netQty = Math.max(0, Number(l.qty) - Number(l.returnedQty));
              return lineSum + netQty * Number(l.frozenUnitCost);
            }, 0),
          0,
        ),
      );
      const operatingExpenses = roundMoney(Number(expenses._sum.amount ?? 0));

      res.status(200).json({
        invoiceCount: invoices.length,
        report: calculateOperationalProfit({
          netBaseRevenue,
          cogsFrozenIssueCost,
          operatingExpenses,
        }),
      });
    } catch (error) {
      if (error instanceof DatabaseUnavailableError) {
        res.status(503).json({
          code: 'DATABASE_UNAVAILABLE',
          messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
        });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', messageAr: 'تعذر احتساب تقرير الأرباح' });
    }
  });

  router.post('/operational-profit', (req, res) => {
    const parsed = profitSummarySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', messageAr: 'بيانات التقرير غير صحيحة' });
      return;
    }
    res.status(200).json({ report: calculateOperationalProfit(parsed.data) });
  });

  router.get('/export-template-xlsx', async (_req, res) => {
    const buffer = await generateOfflineRtlExcelBuffer(
      'الأرصدة الافتتاحية',
      ['الكود الداخلي', 'اسم المنتج', 'الكمية الافتتاحية', 'تكلفة الشراء', 'سعر البيع القطاعي'],
      [],
    );
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="modern-store-opening-template.xlsx"',
    );
    res.status(200).send(buffer);
  });

  return router;
}

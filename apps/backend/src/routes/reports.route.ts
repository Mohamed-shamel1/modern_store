import ExcelJS from 'exceljs';
import { Router } from 'express';
import { z } from 'zod';
import { createAuthMiddleware } from '../middleware/auth.middleware.js';
import type { SessionStore } from '../services/identity.repository.js';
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

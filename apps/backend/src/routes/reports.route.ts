import { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import { Router } from 'express';
import { z } from 'zod';
import { type AuthenticatedRequest, createAuthMiddleware } from '../middleware/auth.middleware.js';
import { getPrismaClient } from '../services/database.service.js';
import { DatabaseUnavailableError, type SessionStore } from '../services/identity.repository.js';
import { PrismaSettingsAndReportsRepository } from '../services/reports.repository.js';
import { nextDocumentCode } from '../services/sequence.service.js';
import { getCairoStartOfDayUtc } from '../utils/cairo-date.js';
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
  commissionSurcharge?: number;
  damagedCost?: number;
}) {
  const commissionSurcharge = roundMoney(params.commissionSurcharge ?? 0);
  const damagedCost = roundMoney(params.damagedCost ?? 0);
  const netBaseRevenue = roundMoney(params.netBaseRevenue);
  const totalCustomerBilled = roundMoney(netBaseRevenue + commissionSurcharge);
  const grossProfit = roundMoney(netBaseRevenue - params.cogsFrozenIssueCost);
  // L1: Deduct quarantined damaged return cost without creating a duplicate treasury Expense row
  const netOperationalProfit = roundMoney(grossProfit - params.operatingExpenses - damagedCost);
  return {
    netBaseRevenue,
    commissionSurcharge,
    totalCustomerBilled,
    cogsFrozenIssueCost: roundMoney(params.cogsFrozenIssueCost),
    grossProfit,
    operatingExpenses: roundMoney(params.operatingExpenses),
    damagedCost,
    netOperationalProfit,
  };
}

const approveStocktakeSchema = z.object({
  productId: z.string().uuid().optional(),
  locationCode: z.string().trim().min(1).optional(),
  productNameAr: z.string().min(1),
  expectedQty: z.number().min(0),
  countedQty: z.number().min(0),
  snapshotLastMovementAt: z.string().nullable(),
  currentLastMovementAt: z.string().nullable(),
  reasonAr: z.string().trim().min(2, 'سبب فرق الجرد مطلوب'),
});

const approveStocktakeBatchSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  locationCode: z.string().trim().min(1).default('SHOWROOM'),
  reasonAr: z.string().trim().min(2, 'سبب فرق الجرد مطلوب'),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        productNameAr: z.string().min(1),
        countedQty: z.number().min(0),
      }),
    )
    .min(1, 'يجب إدخال صنف واحد على الأقل للجرد')
    .max(500, 'الحد الأقصى 500 صنف في جلسة الجرد الواحدة'),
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

  router.post('/stocktake/approve', async (req: AuthenticatedRequest, res) => {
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

    const prisma = getPrismaClient();

    // L2: Never return a fake 200 success when PostgreSQL is unavailable
    if (!prisma) {
      res.status(503).json({
        code: 'DATABASE_UNAVAILABLE',
        messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً — تعذر اعتماد الجرد',
      });
      return;
    }

    if (!parsed.data.productId) {
      res.status(400).json({
        code: 'PRODUCT_ID_REQUIRED',
        messageAr: 'معرف الصنف مطلوب لاعتماد الجرد في قاعدة البيانات',
      });
      return;
    }

    try {
      const result = await prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({ where: { id: parsed.data.productId! } });
        if (!product) {
          return {
            error: {
              status: 404,
              code: 'PRODUCT_NOT_FOUND',
              messageAr: 'الصنف المطلوب غير موجود في قاعدة البيانات',
            },
          };
        }

        const location =
          (parsed.data.locationCode
            ? await tx.location.findUnique({ where: { code: parsed.data.locationCode } })
            : null) ??
          (await tx.location.findFirst({ where: { isDefault: true } })) ??
          (await tx.location.findFirst());
        if (!location) {
          return {
            error: {
              status: 400,
              code: 'LOCATION_NOT_FOUND',
              messageAr: 'الموقع المخزني غير موجود',
            },
          };
        }

        const existingBalance = await tx.stockBalance.findUnique({
          where: {
            productId_locationId: {
              productId: product.id,
              locationId: location.id,
            },
          },
        });

        const balanceBefore = existingBalance ? Number(existingBalance.onHandQty) : 0;
        const varianceQty = roundQty(parsed.data.countedQty - balanceBefore);
        const now = new Date();
        const sessionCode = await nextDocumentCode(tx, 'STK', 6);

        const session = await tx.stocktakeSession.create({
          data: {
            code: sessionCode,
            locationId: location.id,
            status: 'APPROVED',
            notes: parsed.data.reasonAr,
            createdById: req.authUser?.userId ?? null,
            approvedAt: now,
            items: {
              create: [
                {
                  productId: product.id,
                  expectedQty: new Prisma.Decimal(balanceBefore.toFixed(3)),
                  countedQty: new Prisma.Decimal(parsed.data.countedQty.toFixed(3)),
                  varianceQty: new Prisma.Decimal(varianceQty.toFixed(3)),
                  snapshotLastMovementAt: existingBalance?.lastMovementAt ?? null,
                  reasonAr: parsed.data.reasonAr,
                },
              ],
            },
          },
        });

        if (varianceQty !== 0) {
          let balanceAfterDecimal: Prisma.Decimal;
          if (existingBalance) {
            // S4: Optimistic concurrency guard — fail if another movement occurred since read
            const guardUpdate = await tx.stockBalance.updateMany({
              where: {
                id: existingBalance.id,
                lastMovementAt: existingBalance.lastMovementAt,
              },
              data: {
                onHandQty: { increment: new Prisma.Decimal(varianceQty.toFixed(3)) },
                lastMovementAt: now,
              },
            });
            if (guardUpdate.count === 0) {
              throw new Error(`STALE_STOCKTAKE:${product.nameAr}`);
            }
            const refreshed = await tx.stockBalance.findUniqueOrThrow({
              where: { id: existingBalance.id },
            });
            balanceAfterDecimal = refreshed.onHandQty;
          } else {
            const created = await tx.stockBalance.create({
              data: {
                productId: product.id,
                locationId: location.id,
                onHandQty: new Prisma.Decimal(parsed.data.countedQty.toFixed(3)),
                reservedQty: new Prisma.Decimal(0),
                lastMovementAt: now,
              },
            });
            balanceAfterDecimal = created.onHandQty;
          }

          const unitCost = Number(product.movingAvgCost);
          await tx.stockMovement.create({
            data: {
              productId: product.id,
              locationId: location.id,
              movementType: 'STOCKTAKE_ADJUSTMENT',
              qtyDelta: new Prisma.Decimal(varianceQty.toFixed(3)),
              balanceAfter: balanceAfterDecimal,
              unitCost: new Prisma.Decimal(unitCost.toFixed(2)),
              totalCost: new Prisma.Decimal(
                roundMoney(Math.abs(varianceQty) * unitCost).toFixed(2),
              ),
              referenceType: 'STOCKTAKE',
              referenceId: session.id,
              referenceCode: sessionCode,
              actorId: req.authUser?.userId ?? null,
              reasonAr: parsed.data.reasonAr,
            },
          });
        }

        return {
          approved: true,
          persisted: true,
          sessionCode,
          varianceQty,
          balanceBefore,
          balanceAfter: roundQty(balanceBefore + varianceQty),
          reasonAr: parsed.data.reasonAr,
        };
      });

      if ('error' in result && result.error) {
        res.status(result.error.status).json({
          code: result.error.code,
          messageAr: result.error.messageAr,
        });
        return;
      }

      res.status(200).json(result);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('PRODUCT_NOT_FOUND:')) {
        const name = error.message.replace('PRODUCT_NOT_FOUND:', '');
        res.status(404).json({
          code: 'PRODUCT_NOT_FOUND',
          messageAr: `الصنف "${name}" غير موجود في قاعدة البيانات — تم إلغاء جلسة الجرد بالكامل`,
        });
        return;
      }
      if (error instanceof Error && error.message.startsWith('STALE_STOCKTAKE:')) {
        const name = error.message.replace('STALE_STOCKTAKE:', '');
        res.status(409).json({
          code: 'STALE_STOCKTAKE_CONFLICT',
          messageAr: `تعذر اعتماد الجرد للصنف "${name}" لحدوث حركة مخزون أخرى في نفس اللحظة — يرجى تحديث الأرصدة والمحاولة مجدداً`,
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
      res.status(500).json({
        code: 'INTERNAL_ERROR',
        messageAr: 'تعذر حفظ اعتماد الجرد في قاعدة البيانات',
      });
    }
  });

  // F3: Approve an entire multi-item stocktake count inside ONE StocktakeSession
  router.post('/stocktake/approve-batch', async (req: AuthenticatedRequest, res) => {
    const parsed = approveStocktakeBatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        messageAr: parsed.error.issues[0]?.message ?? 'بيانات اعتماد جلسة الجرد غير صحيحة',
      });
      return;
    }

    const seenProductIds = new Set<string>();
    for (const item of parsed.data.items) {
      if (seenProductIds.has(item.productId)) {
        res.status(400).json({
          code: 'DUPLICATE_PRODUCT_IN_BATCH',
          messageAr: `الصنف "${item.productNameAr}" مكرر داخل نفس جلسة الجرد`,
        });
        return;
      }
      seenProductIds.add(item.productId);
    }

    const prisma = getPrismaClient();
    if (!prisma) {
      res.status(503).json({
        code: 'DATABASE_UNAVAILABLE',
        messageAr: 'قاعدة البيانات المحلية غير متصلة حالياً',
      });
      return;
    }

    try {
      // L3: Replay existing session safely on timeout/retry so variance is never double-applied
      if (parsed.data.idempotencyKey) {
        const existingSession = await prisma.stocktakeSession.findUnique({
          where: { idempotencyKey: parsed.data.idempotencyKey },
          include: {
            items: {
              include: { product: { select: { nameAr: true } } },
            },
          },
        });
        if (existingSession) {
          res.status(200).json({
            approved: true,
            persisted: true,
            replayed: true,
            sessionCode: existingSession.code,
            itemCount: existingSession.items.length,
            items: existingSession.items.map((it) => ({
              productId: it.productId,
              productNameAr: it.product.nameAr,
              balanceBefore: Number(it.expectedQty),
              balanceAfter: Number(it.countedQty ?? it.expectedQty),
              varianceQty: Number(it.varianceQty ?? 0),
            })),
            reasonAr: existingSession.notes ?? parsed.data.reasonAr,
          });
          return;
        }
      }

      const result = await prisma.$transaction(async (tx) => {
        const location = await tx.location.findUnique({
          where: { code: parsed.data.locationCode },
        });
        if (!location) {
          return {
            error: {
              status: 400,
              code: 'LOCATION_NOT_FOUND',
              messageAr: `الموقع المخزني "${parsed.data.locationCode}" غير موجود`,
            },
          };
        }

        const now = new Date();
        const sessionCode = await nextDocumentCode(tx, 'STK', 6);
        const results: Array<{
          productId: string;
          productNameAr: string;
          balanceBefore: number;
          balanceAfter: number;
          varianceQty: number;
        }> = [];

        const session = await tx.stocktakeSession.create({
          data: {
            code: sessionCode,
            idempotencyKey: parsed.data.idempotencyKey ?? null,
            locationId: location.id,
            status: 'APPROVED',
            notes: parsed.data.reasonAr,
            createdById: req.authUser?.userId ?? null,
            approvedAt: now,
          },
        });

        for (const item of parsed.data.items) {
          const product = await tx.product.findUnique({ where: { id: item.productId } });
          if (!product) {
            throw new Error(`PRODUCT_NOT_FOUND:${item.productNameAr}`);
          }

          const existingBalance = await tx.stockBalance.findUnique({
            where: {
              productId_locationId: {
                productId: product.id,
                locationId: location.id,
              },
            },
          });

          const balanceBefore = existingBalance ? Number(existingBalance.onHandQty) : 0;
          const varianceQty = roundQty(item.countedQty - balanceBefore);

          await tx.stocktakeItem.create({
            data: {
              sessionId: session.id,
              productId: product.id,
              expectedQty: new Prisma.Decimal(balanceBefore.toFixed(3)),
              countedQty: new Prisma.Decimal(item.countedQty.toFixed(3)),
              varianceQty: new Prisma.Decimal(varianceQty.toFixed(3)),
              snapshotLastMovementAt: existingBalance?.lastMovementAt ?? null,
              reasonAr: parsed.data.reasonAr,
            },
          });

          if (varianceQty !== 0) {
            let balanceAfterDecimal: Prisma.Decimal;
            if (existingBalance) {
              // Optimistic concurrency guard: fail if another movement occurred since read
              const guardUpdate = await tx.stockBalance.updateMany({
                where: {
                  id: existingBalance.id,
                  lastMovementAt: existingBalance.lastMovementAt,
                },
                data: {
                  onHandQty: { increment: new Prisma.Decimal(varianceQty.toFixed(3)) },
                  lastMovementAt: now,
                },
              });
              if (guardUpdate.count === 0) {
                throw new Error(`STALE_STOCKTAKE:${product.nameAr}`);
              }
              const refreshed = await tx.stockBalance.findUniqueOrThrow({
                where: { id: existingBalance.id },
              });
              balanceAfterDecimal = refreshed.onHandQty;
            } else {
              const created = await tx.stockBalance.create({
                data: {
                  productId: product.id,
                  locationId: location.id,
                  onHandQty: new Prisma.Decimal(item.countedQty.toFixed(3)),
                  reservedQty: new Prisma.Decimal(0),
                  lastMovementAt: now,
                },
              });
              balanceAfterDecimal = created.onHandQty;
            }

            const unitCost = Number(product.movingAvgCost);
            await tx.stockMovement.create({
              data: {
                productId: product.id,
                locationId: location.id,
                movementType: 'STOCKTAKE_ADJUSTMENT',
                qtyDelta: new Prisma.Decimal(varianceQty.toFixed(3)),
                balanceAfter: balanceAfterDecimal,
                unitCost: new Prisma.Decimal(unitCost.toFixed(2)),
                totalCost: new Prisma.Decimal(
                  roundMoney(Math.abs(varianceQty) * unitCost).toFixed(2),
                ),
                referenceType: 'STOCKTAKE',
                referenceId: session.id,
                referenceCode: sessionCode,
                actorId: req.authUser?.userId ?? null,
                reasonAr: parsed.data.reasonAr,
              },
            });
          }

          results.push({
            productId: product.id,
            productNameAr: product.nameAr,
            balanceBefore,
            balanceAfter: roundQty(balanceBefore + varianceQty),
            varianceQty,
          });
        }

        return {
          approved: true,
          persisted: true,
          sessionCode,
          itemCount: results.length,
          items: results,
          reasonAr: parsed.data.reasonAr,
        };
      });

      if ('error' in result && result.error) {
        res.status(result.error.status).json({
          code: result.error.code,
          messageAr: result.error.messageAr,
        });
        return;
      }

      res.status(200).json(result);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('PRODUCT_NOT_FOUND:')) {
        const name = error.message.replace('PRODUCT_NOT_FOUND:', '');
        res.status(404).json({
          code: 'PRODUCT_NOT_FOUND',
          messageAr: `الصنف "${name}" غير موجود في قاعدة البيانات — تم إلغاء جلسة الجرد بالكامل`,
        });
        return;
      }
      if (error instanceof Error && error.message.startsWith('STALE_STOCKTAKE:')) {
        const name = error.message.replace('STALE_STOCKTAKE:', '');
        res.status(409).json({
          code: 'STALE_STOCKTAKE_CONFLICT',
          messageAr: `تعذر اعتماد الجرد للصنف "${name}" لحدوث حركة مخزون متزامنة — يرجى التحديث وإعادة المحاولة`,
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
      res.status(500).json({
        code: 'INTERNAL_ERROR',
        messageAr: 'تعذر حفظ جلسة الجرد في قاعدة البيانات',
      });
    }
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
            gte: fromParam ? getCairoStartOfDayUtc(fromParam) : undefined,
            lte: toParam
              ? new Date(getCairoStartOfDayUtc(toParam).getTime() + 24 * 60 * 60 * 1000 - 1)
              : undefined,
          }
        : undefined;

    try {
      const [invoices, expenses, expenseRows, damagedAgg] = await Promise.all([
        prisma.salesInvoice.findMany({
          where: {
            status: 'CONFIRMED',
            // M4: Filter by confirmedAt consistently with dashboard bucketing
            ...(dateFilter ? { confirmedAt: dateFilter } : {}),
          },
          orderBy: { confirmedAt: 'desc' },
          include: {
            customer: { select: { name: true } },
            lines: {
              select: {
                descriptionAr: true,
                qty: true,
                frozenUnitCost: true,
                returnedQty: true,
                baseUnitPrice: true,
                discountAmount: true,
              },
            },
          },
        }),
        prisma.expense.aggregate({
          where: dateFilter ? { expenseDate: dateFilter } : {},
          _sum: { amount: true },
        }),
        // L4: Remove take: 200 cap so itemized expenses always sum to operatingExpenses total
        prisma.expense.findMany({
          where: dateFilter ? { expenseDate: dateFilter } : {},
          orderBy: { expenseDate: 'desc' },
          select: {
            categoryAr: true,
            descriptionAr: true,
            amount: true,
            expenseDate: true,
          },
        }),
        // L1: Sum quarantined damaged return costs directly from stock_movements (zero double treasury debit)
        prisma.stockMovement.aggregate({
          _sum: { totalCost: true },
          where: {
            movementType: 'SALES_RETURN_QUARANTINE',
            ...(dateFilter ? { createdAt: dateFilter } : {}),
          },
        }),
      ]);

      // Build itemized breakdown of every sold/maintenance line so OWNER sees where every EGP came from
      const soldItems = invoices.flatMap((inv) =>
        inv.lines
          .map((l) => {
            const totalQty = Number(l.qty);
            const retQty = Number(l.returnedQty);
            const netQty = Math.max(0, totalQty - retQty);
            if (netQty <= 0 || totalQty <= 0) return null;
            const lineBase = Math.max(
              0,
              totalQty * Number(l.baseUnitPrice) - Number(l.discountAmount),
            );
            const netRevenue = roundMoney(lineBase * (netQty / totalQty));
            const frozenCost = roundMoney(netQty * Number(l.frozenUnitCost));
            return {
              invoiceCode: inv.code,
              sourceType: inv.sourceType,
              createdAt: inv.createdAt.toISOString(),
              customerName: inv.customer.name,
              descriptionAr: l.descriptionAr,
              qtySold: netQty,
              returnedQty: retQty,
              netRevenue,
              frozenCost,
              lineProfit: roundMoney(netRevenue - frozenCost),
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null),
      );

      const expensesBreakdown = expenseRows.map((e) => ({
        categoryAr: e.categoryAr,
        descriptionAr: e.descriptionAr,
        amount: roundMoney(Number(e.amount)),
        expenseDate: e.expenseDate.toISOString(),
      }));

      // #15: Subtract returned base amounts from revenue consistently with COGS
      const netBaseRevenue = roundMoney(
        invoices.reduce((sum, inv) => {
          const returnedBase = inv.lines.reduce((rSum, l) => {
            const totalQty = Number(l.qty);
            const retQty = Number(l.returnedQty);
            if (retQty <= 0 || totalQty <= 0) return rSum;
            const lineBase = Math.max(
              0,
              totalQty * Number(l.baseUnitPrice) - Number(l.discountAmount),
            );
            return rSum + lineBase * (retQty / totalQty);
          }, 0);
          return (
            sum + Math.max(0, Number(inv.baseSubtotal) - Number(inv.discountAmount) - returnedBase)
          );
        }, 0),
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
      const damagedCost = roundMoney(Number(damagedAgg._sum.totalCost ?? 0));
      // M1: Expose total seller commission surcharge separately so report reconciles with customerPayable
      const commissionSurchargeTotal = roundMoney(
        invoices.reduce((sum, inv) => sum + Number(inv.commissionAmount), 0),
      );

      res.status(200).json({
        invoiceCount: invoices.length,
        commissionSurchargeTotal,
        report: calculateOperationalProfit({
          netBaseRevenue,
          cogsFrozenIssueCost,
          operatingExpenses,
          commissionSurcharge: commissionSurchargeTotal,
          damagedCost,
        }),
        soldItems,
        expensesBreakdown,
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

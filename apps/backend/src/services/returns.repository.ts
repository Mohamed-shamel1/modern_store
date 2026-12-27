import { Prisma } from '@prisma/client';
import {
  calculatePartialReturnReversal,
  InvalidReturnQuantityError,
} from '../utils/returns-commissions-math.js';
import { roundMoney } from '../utils/inventory-math.js';
import { getPrismaClient } from './database.service.js';
import { DatabaseUnavailableError } from './identity.repository.js';
import { nextDocumentCode } from './sequence.service.js';

/**
 * R1: Pure return settlement math — reduces outstanding invoice debt FIRST,
 * and refunds ONLY the remaining excess in cash (never double-refunds partial payments).
 */
export function calculateReturnSettlement(params: {
  refundCustomerAmt: number;
  currentPaid: number;
  currentRemaining: number;
}): {
  debtReduction: number;
  cashRefundAmount: number;
  nextRemaining: number;
  nextPaid: number;
} {
  const refund = roundMoney(Math.max(0, params.refundCustomerAmt));
  const remaining = roundMoney(Math.max(0, params.currentRemaining));
  const paid = roundMoney(Math.max(0, params.currentPaid));
  const debtReduction = roundMoney(Math.min(remaining, refund));
  const cashRefundAmount = roundMoney(Math.min(paid, Math.max(0, refund - debtReduction)));
  return {
    debtReduction,
    cashRefundAmount,
    nextRemaining: roundMoney(Math.max(0, remaining - debtReduction)),
    nextPaid: roundMoney(Math.max(0, paid - cashRefundAmount)),
  };
}

function toNum(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

export class ReturnsDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    public readonly messageAr: string,
  ) {
    super(code);
  }
}

export interface ConfirmSalesReturnInput {
  originalInvoiceCode: string;
  soldQty?: number;
  alreadyReturnedQty?: number;
  returnQty: number;
  condition: 'SALEABLE' | 'DAMAGED_QUARANTINE';
  salesInvoiceLineId?: string;
  reasonAr: string;
  idempotencyKey?: string;
  actorId?: string | null;
}

/**
 * Production PostgreSQL repository for Linked Sales Returns (ERP-23, OD-03 OWNER-only).
 * - Validates returnQty <= soldQty - returnedQty per original invoice line.
 * - Routes SALEABLE items back to available stock; DAMAGED_QUARANTINE to damagedQty.
 * - Reverses proportional commission entitlement from the original invoice snapshot.
 * - Reduces customer remaining balance or records refund metadata inside one ACID tx.
 */
export class PrismaReturnsRepository {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async listReturns() {
    const client = this.getClient();
    const rows = await client.salesReturn.findMany({
      include: {
        salesInvoice: {
          select: {
            code: true,
            customer: { select: { name: true } },
          },
        },
        lines: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      invoiceCode: row.salesInvoice.code,
      customerName: row.salesInvoice.customer.name,
      refundCustomerAmt: toNum(row.refundCustomerAmt),
      reversedBaseAmt: toNum(row.reversedBaseAmt),
      reversedCommission: toNum(row.reversedCommission),
      reasonAr: row.reasonAr,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async confirmReturn(input: ConfirmSalesReturnInput) {
    const client = this.getClient();

    return client.$transaction(async (tx) => {
      if (input.idempotencyKey) {
        const existing = await tx.salesReturn.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (existing) {
          return {
            replayed: true,
            code: existing.code,
            stockDestination:
              input.condition === 'SALEABLE' ? 'AVAILABLE_STOCK' : 'DAMAGED_QUARANTINE',
            reversal: {
              reversedBaseAmt: toNum(existing.reversedBaseAmt),
              reversedCommission: toNum(existing.reversedCommission),
              refundCustomerAmt: toNum(existing.refundCustomerAmt),
            },
          };
        }
      }

      const invoice = await tx.salesInvoice.findUnique({
        where: { code: input.originalInvoiceCode.trim() },
        include: { lines: true, commissionEntries: true },
      });

      if (!invoice || invoice.status !== 'CONFIRMED') {
        throw new ReturnsDomainError(
          404,
          'INVOICE_NOT_FOUND',
          `الفاتورة المؤكدة غير موجودة (${input.originalInvoiceCode})`,
        );
      }

      const targetLine = input.salesInvoiceLineId
        ? invoice.lines.find((l) => l.id === input.salesInvoiceLineId)
        : invoice.lines.length === 1
          ? invoice.lines[0]
          : undefined;

      if (!input.salesInvoiceLineId && invoice.lines.length > 1) {
        throw new ReturnsDomainError(
          400,
          'INVOICE_LINE_REQUIRED',
          'تحتوي الفاتورة على أكثر من صنف — يجب تحديد البند المطلوب إرجاعه بدقة',
        );
      }

      if (!targetLine) {
        throw new ReturnsDomainError(404, 'INVOICE_LINE_NOT_FOUND', 'بند الفاتورة غير موجود');
      }

      const soldQty = toNum(targetLine.qty);
      const alreadyReturnedQty = toNum(targetLine.returnedQty);
      const originalNetBaseTotal = roundMoney(
        Math.max(0, soldQty * toNum(targetLine.baseUnitPrice) - toNum(targetLine.discountAmount)),
      );
      const originalAllocatedSurcharge = toNum(targetLine.allocatedSurcharge);
      const originalCustomerLineTotal = toNum(targetLine.customerLineTotal);

      let reversal;
      try {
        reversal = calculatePartialReturnReversal({
          soldQty,
          alreadyReturnedQty,
          returnQty: input.returnQty,
          originalNetBaseTotal,
          originalAllocatedSurcharge,
          originalCustomerLineTotal,
        });
      } catch (err) {
        if (err instanceof InvalidReturnQuantityError) {
          throw new ReturnsDomainError(409, 'INVALID_RETURN_QTY', err.message);
        }
        throw err;
      }

      const code = await nextDocumentCode(tx, 'RET', 6);
      const salesReturn = await tx.salesReturn.create({
        data: {
          code,
          salesInvoiceId: invoice.id,
          status: 'CONFIRMED',
          refundCustomerAmt: new Prisma.Decimal(reversal.refundCustomerAmt.toFixed(2)),
          reversedBaseAmt: new Prisma.Decimal(reversal.reversedBaseAmt.toFixed(2)),
          reversedCommission: new Prisma.Decimal(reversal.reversedCommissionAmt.toFixed(2)),
          reasonAr: input.reasonAr.trim(),
          idempotencyKey: input.idempotencyKey ?? null,
          lines: {
            create: {
              salesInvoiceLineId: targetLine.id,
              qty: new Prisma.Decimal(input.returnQty.toFixed(3)),
              condition: input.condition,
              reversedBaseAmt: new Prisma.Decimal(reversal.reversedBaseAmt.toFixed(2)),
              reversedCommission: new Prisma.Decimal(reversal.reversedCommissionAmt.toFixed(2)),
              refundCustomerAmt: new Prisma.Decimal(reversal.refundCustomerAmt.toFixed(2)),
            },
          },
        },
      });

      // R7: Optimistic concurrency guard + atomic increment on returnedQty
      const lineUpdate = await tx.salesInvoiceLine.updateMany({
        where: {
          id: targetLine.id,
          returnedQty: new Prisma.Decimal(alreadyReturnedQty.toFixed(3)),
        },
        data: {
          returnedQty: { increment: new Prisma.Decimal(input.returnQty.toFixed(3)) },
        },
      });
      if (lineUpdate.count === 0) {
        throw new ReturnsDomainError(
          409,
          'CONCURRENT_RETURN_CONFLICT',
          'تم تسجيل مرتجع آخر على نفس البند في نفس اللحظة — يرجى إعادة المحاولة',
        );
      }

      // R1 & R7: Reduce remaining debt FIRST, refund ONLY excess in cash, using atomic decrements
      const settlement = calculateReturnSettlement({
        refundCustomerAmt: reversal.refundCustomerAmt,
        currentPaid: toNum(invoice.paidAmount),
        currentRemaining: toNum(invoice.remainingAmount),
      });
      if (settlement.debtReduction > 0 || settlement.cashRefundAmount > 0) {
        await tx.salesInvoice.update({
          where: { id: invoice.id },
          data: {
            ...(settlement.debtReduction > 0
              ? {
                  remainingAmount: {
                    decrement: new Prisma.Decimal(settlement.debtReduction.toFixed(2)),
                  },
                }
              : {}),
            ...(settlement.cashRefundAmount > 0
              ? {
                  paidAmount: {
                    decrement: new Prisma.Decimal(settlement.cashRefundAmount.toFixed(2)),
                  },
                }
              : {}),
          },
        });
      }

      // Restore stock or quarantine damaged item (never for service lines or maintenance invoice lines)
      if (targetLine.productId && !targetLine.isService && !targetLine.skipStockDeduction) {
        const unitCost = toNum(targetLine.frozenUnitCost);
        const now = new Date();

        if (input.condition === 'SALEABLE') {
          const updatedBalance = await tx.stockBalance.upsert({
            where: {
              productId_locationId: {
                productId: targetLine.productId,
                locationId: invoice.locationId,
              },
            },
            update: {
              onHandQty: { increment: new Prisma.Decimal(input.returnQty.toFixed(3)) },
              lastMovementAt: now,
            },
            create: {
              productId: targetLine.productId,
              locationId: invoice.locationId,
              onHandQty: new Prisma.Decimal(input.returnQty.toFixed(3)),
              reservedQty: new Prisma.Decimal('0.000'),
              damagedQty: new Prisma.Decimal('0.000'),
              lastMovementAt: now,
            },
          });
          await tx.stockMovement.create({
            data: {
              productId: targetLine.productId,
              locationId: invoice.locationId,
              movementType: 'SALES_RETURN',
              qtyDelta: new Prisma.Decimal(input.returnQty.toFixed(3)),
              balanceAfter: updatedBalance.onHandQty,
              unitCost: new Prisma.Decimal(unitCost.toFixed(2)),
              totalCost: new Prisma.Decimal(roundMoney(input.returnQty * unitCost).toFixed(2)),
              referenceType: 'SALES_RETURN',
              referenceId: salesReturn.id,
              referenceCode: code,
              reasonAr: `مرتجع صالح للبيع من فاتورة ${invoice.code}: ${input.reasonAr}`,
              actorId: input.actorId ?? null,
            },
          });
        } else {
          const updatedBalance = await tx.stockBalance.upsert({
            where: {
              productId_locationId: {
                productId: targetLine.productId,
                locationId: invoice.locationId,
              },
            },
            update: {
              damagedQty: { increment: new Prisma.Decimal(input.returnQty.toFixed(3)) },
              lastMovementAt: now,
            },
            create: {
              productId: targetLine.productId,
              locationId: invoice.locationId,
              onHandQty: new Prisma.Decimal('0.000'),
              reservedQty: new Prisma.Decimal('0.000'),
              damagedQty: new Prisma.Decimal(input.returnQty.toFixed(3)),
              lastMovementAt: now,
            },
          });
          await tx.stockMovement.create({
            data: {
              productId: targetLine.productId,
              locationId: invoice.locationId,
              movementType: 'SALES_RETURN_QUARANTINE',
              qtyDelta: new Prisma.Decimal('0.000'),
              balanceAfter: updatedBalance.onHandQty,
              unitCost: new Prisma.Decimal(unitCost.toFixed(2)),
              totalCost: new Prisma.Decimal(roundMoney(input.returnQty * unitCost).toFixed(2)),
              referenceType: 'SALES_RETURN',
              referenceId: salesReturn.id,
              referenceCode: code,
              reasonAr: `مرتجع تالف (عزل — كمية: ${input.returnQty}) من فاتورة ${invoice.code}: ${input.reasonAr}`,
              actorId: input.actorId ?? null,
            },
          });
        }
      }

      // #10 & R1: Deduct ONLY the netted cash refund amount from Treasury & active shift
      const cashRefundAmount = settlement.cashRefundAmount;
      if (cashRefundAmount > 0) {
        const cashAccount = await tx.treasuryAccount.findUnique({ where: { code: 'CASH_MAIN' } });
        if (cashAccount) {
          const activeShift = await tx.cashShift.findFirst({
            where: { status: 'OPEN', accountId: cashAccount.id },
          });
          const trxCode = await nextDocumentCode(tx, 'TRX', 7);
          await tx.treasuryTransaction.create({
            data: {
              code: trxCode,
              accountId: cashAccount.id,
              cashShiftId: activeShift?.id ?? null,
              txType: 'SALES_REFUND',
              amount: new Prisma.Decimal((-cashRefundAmount).toFixed(2)),
              descriptionAr: `رد مبلغ مرتجع ${code} لفاتورة ${invoice.code}`,
              actorId: input.actorId ?? null,
            },
          });
          await tx.treasuryAccount.update({
            where: { id: cashAccount.id },
            data: {
              currentBalance: { decrement: new Prisma.Decimal(cashRefundAmount.toFixed(2)) },
            },
          });
          if (activeShift) {
            await tx.cashShift.update({
              where: { id: activeShift.id },
              data: {
                expectedCash: { decrement: new Prisma.Decimal(cashRefundAmount.toFixed(2)) },
              },
            });
          }
        }
      }

      // Reverse proportional commission entitlement on the original invoice entry
      if (reversal.reversedCommissionAmt > 0 && invoice.commissionEntries[0]) {
        const entry = invoice.commissionEntries[0];
        const nextReversed = roundMoney(
          toNum(entry.reversedAmount) + reversal.reversedCommissionAmt,
        );
        const accrued = toNum(entry.accruedAmount);
        await tx.commissionEntry.update({
          where: { id: entry.id },
          data: {
            reversedAmount: new Prisma.Decimal(nextReversed.toFixed(2)),
            status: nextReversed >= accrued ? 'REVERSED' : entry.status,
          },
        });
      }

      return {
        replayed: false,
        code,
        stockDestination: input.condition === 'SALEABLE' ? 'AVAILABLE_STOCK' : 'DAMAGED_QUARANTINE',
        reversal,
      };
    });
  }
}

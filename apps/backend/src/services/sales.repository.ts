import { Prisma } from '@prisma/client';
import type { SalesServicePort, StoredSaleInvoice } from '../routes/sales.route.js';
import { formatCairoDayKey, getCairoStartOfDayUtc } from '../utils/cairo-date.js';
import { roundMoney, roundQty } from '../utils/inventory-math.js';
import {
  buildCustomerReceiptText,
  calculateInvoiceTotalsWithSurcharge,
} from '../utils/sales-math.js';
import { getPrismaClient } from './database.service.js';
import { DatabaseUnavailableError } from './identity.repository.js';
import { nextDocumentCode } from './sequence.service.js';

function toNum(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

export interface CustomerSummaryDto {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  invoiceCount: number;
  totalSales: number;
  remainingDebt: number;
}

function mapInvoiceRow(row: {
  id: string;
  code: string;
  sourceType: 'POS_SALE' | 'MAINTENANCE';
  status: string;
  paidAmount: Prisma.Decimal;
  remainingAmount: Prisma.Decimal;
  baseSubtotal: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  commissionBase: Prisma.Decimal;
  commissionRatePct: Prisma.Decimal;
  commissionAmount: Prisma.Decimal;
  customerPayable: Prisma.Decimal;
  idempotencyKey: string | null;
  createdAt?: Date;
  customer: { name: string; phone: string | null };
  sellerEmployee?: { fullName: string } | null;
  lines: Array<{
    id: string;
    descriptionAr: string;
    qty: Prisma.Decimal;
    baseUnitPrice: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    allocatedSurcharge: Prisma.Decimal;
    customerUnitPrice: Prisma.Decimal;
    customerLineTotal: Prisma.Decimal;
  }>;
}): StoredSaleInvoice {
  const customerPayable = toNum(row.customerPayable);
  const paidAmount = toNum(row.paidAmount);
  const remainingAmount = toNum(row.remainingAmount);
  const mappedLines = row.lines.map((l) => {
    const qty = toNum(l.qty);
    const baseUnitPrice = toNum(l.baseUnitPrice);
    const discountAmount = toNum(l.discountAmount);
    const netBaseTotal = roundMoney(Math.max(0, qty * baseUnitPrice - discountAmount));
    return {
      id: l.id,
      descriptionAr: l.descriptionAr,
      qty,
      baseUnitPrice,
      discountAmount,
      netBaseTotal,
      allocatedSurcharge: toNum(l.allocatedSurcharge),
      customerUnitPrice: toNum(l.customerUnitPrice),
      customerLineTotal: toNum(l.customerLineTotal),
    };
  });

  return {
    id: row.id,
    code: row.code,
    sourceType: row.sourceType,
    status: row.status === 'CONFIRMED' ? 'CONFIRMED' : 'DRAFT',
    customerName: row.customer.name,
    customerPhone: row.customer.phone,
    paidAmount,
    remainingAmount,
    paymentMethod: remainingAmount > 0 ? 'CREDIT' : 'CASH',
    createdAt: row.createdAt ? row.createdAt.toISOString() : undefined,
    sellerName: row.sellerEmployee?.fullName ?? undefined,
    totals: {
      baseSubtotal: toNum(row.baseSubtotal),
      discountAmount: toNum(row.discountAmount),
      commissionBase: toNum(row.commissionBase),
      commissionRatePct: toNum(row.commissionRatePct),
      commissionAmount: toNum(row.commissionAmount),
      customerPayable,
      lines: mappedLines,
    },
    customerReceiptText: buildCustomerReceiptText({
      invoiceCode: row.code,
      customerName: row.customer.name,
      lines: mappedLines,
      customerPayable,
      paidAmount,
      remainingAmount,
    }),
    idempotencyKey: row.idempotencyKey ?? undefined,
  };
}

/**
 * Production PostgreSQL repository for Customers & Sales Invoices.
 * Enforces OD-02 (phone required on credit), ERP-24 (confirmed immutability),
 * ERP-28 (customer receipt hides commissions/costs), and OD-04 (credit commission accrual).
 */
export class PrismaSalesRepository {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async listInvoices(): Promise<StoredSaleInvoice[]> {
    const client = this.getClient();
    const rows = await client.salesInvoice.findMany({
      include: {
        customer: { select: { name: true, phone: true } },
        lines: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
    });
    return rows.map(mapInvoiceRow);
  }

  async getById(id: string): Promise<StoredSaleInvoice | null> {
    const client = this.getClient();
    const row = await client.salesInvoice.findUnique({
      where: { id },
      include: {
        customer: { select: { name: true, phone: true } },
        lines: true,
      },
    });
    return row ? mapInvoiceRow(row) : null;
  }

  async createInvoice(
    input: Parameters<SalesServicePort['createInvoice']>[0] & {
      actorId?: string | null;
      sellerEmployeeId?: string | null;
      locationCode?: string;
    },
  ): Promise<{
    invoice: StoredSaleInvoice;
    replayed: boolean;
    error?: { status: number; code: string; messageAr: string };
  }> {
    const client = this.getClient();

    return client.$transaction(async (tx) => {
      if (input.confirmNow && input.idempotencyKey) {
        const existing = await tx.salesInvoice.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          include: { customer: { select: { name: true, phone: true } }, lines: true },
        });
        if (existing) {
          return { invoice: mapInvoiceRow(existing), replayed: true };
        }
      }

      // F2: Resolve seller employee & commission rate strictly from DB (never trust client-supplied rate).
      let resolvedSellerEmployeeId: string | null = null;
      let serverCommissionRatePct = 0;
      if (input.sellerEmployeeId) {
        const sellerEmp = await tx.employee.findUnique({
          where: { id: input.sellerEmployeeId },
          select: { id: true, isActive: true, commissionRatePct: true },
        });
        if (sellerEmp && sellerEmp.isActive) {
          resolvedSellerEmployeeId = sellerEmp.id;
          serverCommissionRatePct = toNum(sellerEmp.commissionRatePct);
        }
      }

      // S7: Resolve products FIRST so DB catalog retailPrice is authoritative (never trust client baseUnitPrice)
      const frozenCosts = new Map<number, number>();
      const productMap = new Map<number, { id: string; isService: boolean; nameAr: string }>();
      const requestedByProduct = new Map<string, { qty: number; nameAr: string }>();
      const serverPricedLines = [...input.lines];

      for (let i = 0; i < input.lines.length; i++) {
        const line = input.lines[i]!;
        const maybeProduct = await tx.product.findFirst({
          where: {
            OR: [
              { id: line.id.match(/^[0-9a-f-]{36}$/i) ? line.id : undefined },
              { internalCode: line.id },
            ].filter((c): c is { id: string } | { internalCode: string } =>
              Object.values(c).some((v) => v !== undefined),
            ),
          },
        });

        if (!maybeProduct) {
          // H1: Reject unknown product lines instead of billing client-supplied price with zero stock/cost
          return {
            invoice: null as unknown as StoredSaleInvoice,
            replayed: false,
            error: {
              status: 400,
              code: 'UNKNOWN_PRODUCT_LINE',
              messageAr: `الصنف "${line.descriptionAr}" غير موجود في قاعدة البيانات — يرجى تحديث قائمة المنتجات والمحاولة مجدداً`,
            },
          };
        }

        const isService = maybeProduct.productType === 'SERVICE';
        productMap.set(i, { id: maybeProduct.id, isService, nameAr: maybeProduct.nameAr });
        frozenCosts.set(i, toNum(maybeProduct.movingAvgCost));
        serverPricedLines[i] = {
          ...line,
          baseUnitPrice: toNum(maybeProduct.retailPrice),
        };

        if (!isService) {
          const agg = requestedByProduct.get(maybeProduct.id) ?? {
            qty: 0,
            nameAr: maybeProduct.nameAr,
          };
          agg.qty = roundQty(agg.qty + line.qty);
          requestedByProduct.set(maybeProduct.id, agg);
        }
      }

      const totals = calculateInvoiceTotalsWithSurcharge(
        serverPricedLines,
        serverCommissionRatePct,
      );
      const rawPaid =
        input.paidAmount !== undefined
          ? input.paidAmount
          : input.paymentMethod === 'CREDIT'
            ? 0
            : totals.customerPayable;
      const paidAmount = roundMoney(Math.min(totals.customerPayable, rawPaid));
      const remainingAmount = roundMoney(Math.max(0, totals.customerPayable - paidAmount));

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

      const location =
        (input.locationCode
          ? await tx.location.findUnique({ where: { code: input.locationCode } })
          : null) ??
        (await tx.location.findFirst({ where: { isDefault: true } })) ??
        (await tx.location.findFirst());

      if (!location) {
        return {
          invoice: null as unknown as StoredSaleInvoice,
          replayed: false,
          error: {
            status: 400,
            code: 'LOCATION_NOT_FOUND',
            messageAr: 'لا يوجد موقع مخزني مهيأ للبيع',
          },
        };
      }

      // Resolve or create customer
      let customer = input.customerPhone
        ? await tx.customer.findFirst({ where: { phone: input.customerPhone.trim() } })
        : await tx.customer.findFirst({ where: { name: input.customerName.trim() } });

      if (!customer) {
        customer = await tx.customer.create({
          data: {
            name: input.customerName.trim(),
            phone: input.customerPhone?.trim() || null,
          },
        });
      }

      const code = await nextDocumentCode(tx, 'INV', 6);

      // Validate stock availability before confirming (F5: aggregate duplicate lines per productId)
      if (input.confirmNow) {
        for (const [prodId, reqInfo] of requestedByProduct.entries()) {
          const balance = await tx.stockBalance.findUnique({
            where: {
              productId_locationId: {
                productId: prodId,
                locationId: location.id,
              },
            },
          });
          const available = roundQty(toNum(balance?.onHandQty) - toNum(balance?.reservedQty));
          if (available < reqInfo.qty) {
            return {
              invoice: null as unknown as StoredSaleInvoice,
              replayed: false,
              error: {
                status: 409,
                code: 'INSUFFICIENT_STOCK',
                messageAr: `الكمية غير كافية للصنف "${reqInfo.nameAr}" — المطلوب: ${reqInfo.qty}، المتاح حالياً: ${available}`,
              },
            };
          }
        }
      }

      const created = await tx.salesInvoice.create({
        data: {
          code,
          sourceType: 'POS_SALE',
          customerId: customer.id,
          locationId: location.id,
          sellerEmployeeId: resolvedSellerEmployeeId,
          operatorId: input.actorId ?? null,
          status: input.confirmNow ? 'CONFIRMED' : 'DRAFT',
          baseSubtotal: new Prisma.Decimal(totals.baseSubtotal.toFixed(2)),
          discountAmount: new Prisma.Decimal(totals.discountAmount.toFixed(2)),
          commissionBase: new Prisma.Decimal(totals.commissionBase.toFixed(2)),
          commissionRatePct: new Prisma.Decimal(totals.commissionRatePct.toFixed(2)),
          commissionAmount: new Prisma.Decimal(totals.commissionAmount.toFixed(2)),
          customerPayable: new Prisma.Decimal(totals.customerPayable.toFixed(2)),
          paidAmount: new Prisma.Decimal(paidAmount.toFixed(2)),
          remainingAmount: new Prisma.Decimal(remainingAmount.toFixed(2)),
          idempotencyKey: input.confirmNow ? (input.idempotencyKey ?? null) : null,
          confirmedAt: input.confirmNow ? new Date() : null,
          lines: {
            create: totals.lines.map((l, i) => ({
              productId: productMap.get(i)?.id ?? null,
              descriptionAr: l.descriptionAr,
              isService: productMap.get(i)?.isService ?? false,
              skipStockDeduction: false,
              qty: new Prisma.Decimal(l.qty.toFixed(3)),
              frozenUnitCost: new Prisma.Decimal((frozenCosts.get(i) ?? 0).toFixed(2)),
              baseUnitPrice: new Prisma.Decimal(l.baseUnitPrice.toFixed(2)),
              discountAmount: new Prisma.Decimal(l.discountAmount.toFixed(2)),
              allocatedSurcharge: new Prisma.Decimal(l.allocatedSurcharge.toFixed(2)),
              customerUnitPrice: new Prisma.Decimal(l.customerUnitPrice.toFixed(2)),
              customerLineTotal: new Prisma.Decimal(l.customerLineTotal.toFixed(2)),
            })),
          },
        },
        include: {
          customer: { select: { name: true, phone: true } },
          sellerEmployee: { select: { fullName: true } },
          lines: true,
        },
      });

      if (input.confirmNow) {
        const now = new Date();
        for (let i = 0; i < totals.lines.length; i++) {
          const prod = productMap.get(i);
          if (!prod || prod.isService) continue;

          const line = totals.lines[i]!;
          const unitCost = frozenCosts.get(i) ?? 0;
          const balance = await tx.stockBalance.findUniqueOrThrow({
            where: {
              productId_locationId: {
                productId: prod.id,
                locationId: location.id,
              },
            },
          });
          // M6: Optimistic non-negative stock predicate prevents concurrent overselling of the last unit
          const decQty = new Prisma.Decimal(line.qty.toFixed(3));
          const guardUpdate = await tx.stockBalance.updateMany({
            where: {
              id: balance.id,
              onHandQty: { gte: decQty },
            },
            data: {
              onHandQty: { decrement: decQty },
              lastMovementAt: now,
            },
          });
          if (guardUpdate.count === 0) {
            throw new Error(`INSUFFICIENT_STOCK:${prod.nameAr}`);
          }
          const updatedBalance = await tx.stockBalance.findUniqueOrThrow({
            where: { id: balance.id },
          });
          await tx.stockMovement.create({
            data: {
              productId: prod.id,
              locationId: location.id,
              movementType: 'SALE_ISSUE',
              qtyDelta: new Prisma.Decimal((-line.qty).toFixed(3)),
              balanceAfter: updatedBalance.onHandQty,
              unitCost: new Prisma.Decimal(unitCost.toFixed(2)),
              totalCost: new Prisma.Decimal(roundMoney(line.qty * unitCost).toFixed(2)),
              referenceType: 'SALES_INVOICE',
              referenceId: created.id,
              referenceCode: code,
              idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:sale:${i}` : null,
              reasonAr: `بيع فاتورة ${code} للعميل ${customer.name}`,
              actorId: input.actorId ?? null,
            },
          });
        }

        // Record commission entry (OD-04: pending proportionally on credit sales)
        if (input.sellerEmployeeId && totals.commissionAmount > 0) {
          const paidRatio = totals.customerPayable > 0 ? paidAmount / totals.customerPayable : 1;
          const eligibleAmount = roundMoney(totals.commissionAmount * paidRatio);
          await tx.commissionEntry.create({
            data: {
              employeeId: input.sellerEmployeeId,
              salesInvoiceId: created.id,
              ratePct: new Prisma.Decimal(totals.commissionRatePct.toFixed(2)),
              baseAmount: new Prisma.Decimal(totals.commissionBase.toFixed(2)),
              accruedAmount: new Prisma.Decimal(totals.commissionAmount.toFixed(2)),
              eligibleAmount: new Prisma.Decimal(eligibleAmount.toFixed(2)),
              status: remainingAmount > 0 ? 'PENDING_COLLECTION' : 'ELIGIBLE_PAYABLE',
            },
          });
        }

        // Record treasury inflow
        if (paidAmount > 0) {
          const accountCode =
            input.paymentMethod === 'VODAFONE_CASH'
              ? 'VODAFONE_CASH'
              : input.paymentMethod === 'INSTAPAY'
                ? 'INSTAPAY'
                : 'CASH_MAIN';
          const account = await tx.treasuryAccount.findUnique({ where: { code: accountCode } });
          if (account) {
            const trxCode = await nextDocumentCode(tx, 'TRX', 7);
            await tx.treasuryTransaction.create({
              data: {
                code: trxCode,
                accountId: account.id,
                txType: 'SALE_PAYMENT',
                amount: new Prisma.Decimal(paidAmount.toFixed(2)),
                customerId: customer.id,
                referenceType: 'SALES_INVOICE',
                referenceId: created.id,
                descriptionAr: `تحصيل فاتورة ${code} من العميل ${customer.name}`,
                idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:pay` : null,
                actorId: input.actorId ?? null,
              },
            });
            await tx.treasuryAccount.update({
              where: { id: account.id },
              data: {
                currentBalance: { increment: new Prisma.Decimal(paidAmount.toFixed(2)) },
              },
            });
          }
        }
      }

      return { invoice: mapInvoiceRow(created), replayed: false };
    });
  }

  async deleteDraft(id: string) {
    const client = this.getClient();
    const existing = await client.salesInvoice.findUnique({ where: { id } });
    if (!existing) {
      return {
        ok: false,
        error: { status: 404, code: 'INVOICE_NOT_FOUND', messageAr: 'الفاتورة غير موجودة' },
      };
    }
    if (existing.status === 'CONFIRMED') {
      return {
        ok: false,
        error: {
          status: 409,
          code: 'IMMUTABLE_DOCUMENT',
          messageAr: 'لا يمكن حذف فاتورة مؤكدة — التصحيح يتم عبر مرتجع مرتبط فقط',
        },
      };
    }
    await client.salesInvoice.delete({ where: { id } });
    return { ok: true };
  }

  async collectInvoicePayment(input: {
    invoiceId: string;
    amount: number;
    accountCode: 'CASH_MAIN' | 'VODAFONE_CASH' | 'INSTAPAY';
    idempotencyKey?: string;
    actorId?: string | null;
  }): Promise<{
    invoice?: StoredSaleInvoice;
    error?: { status: number; code: string; messageAr: string };
  }> {
    const client = this.getClient();
    return client.$transaction(async (tx) => {
      // #12: Replay duplicate collection requests safely using unique idempotencyKey
      if (input.idempotencyKey) {
        const existingTrx = await tx.treasuryTransaction.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (existingTrx) {
          const existingInv = await tx.salesInvoice.findUnique({
            where: { id: input.invoiceId },
            include: {
              customer: { select: { name: true, phone: true } },
              sellerEmployee: { select: { fullName: true } },
              lines: true,
            },
          });
          if (existingInv) {
            return { invoice: mapInvoiceRow(existingInv) };
          }
        }
      }

      const invoice = await tx.salesInvoice.findUnique({
        where: { id: input.invoiceId },
        include: {
          customer: { select: { name: true, phone: true } },
          lines: true,
          commissionEntries: true,
        },
      });
      if (!invoice) {
        return {
          error: { status: 404, code: 'INVOICE_NOT_FOUND', messageAr: 'الفاتورة غير موجودة' },
        };
      }
      if (invoice.status !== 'CONFIRMED') {
        return {
          error: {
            status: 400,
            code: 'NOT_CONFIRMED',
            messageAr: 'لا يمكن تحصيل دفعة على فاتورة مسودة',
          },
        };
      }
      const remaining = toNum(invoice.remainingAmount);
      if (remaining <= 0) {
        return {
          error: {
            status: 400,
            code: 'ALREADY_PAID',
            messageAr: 'هذه الفاتورة مسددة بالكامل بالفعل',
          },
        };
      }
      const collectAmt = roundMoney(Math.min(remaining, input.amount));
      const nextPaid = roundMoney(toNum(invoice.paidAmount) + collectAmt);
      const nextRemaining = roundMoney(Math.max(0, remaining - collectAmt));

      const account = await tx.treasuryAccount.findUnique({ where: { code: input.accountCode } });
      if (!account) {
        return {
          error: {
            status: 400,
            code: 'ACCOUNT_NOT_FOUND',
            messageAr: 'حساب الخزينة المحدد غير موجود',
          },
        };
      }

      // S2: Optimistic concurrency guard BEFORE posting treasury/commission rows
      const guardUpdate = await tx.salesInvoice.updateMany({
        where: {
          id: invoice.id,
          remainingAmount: invoice.remainingAmount,
        },
        data: {
          paidAmount: new Prisma.Decimal(nextPaid.toFixed(2)),
          remainingAmount: new Prisma.Decimal(nextRemaining.toFixed(2)),
        },
      });
      if (guardUpdate.count === 0) {
        return {
          error: {
            status: 409,
            code: 'CONCURRENT_COLLECTION_CONFLICT',
            messageAr:
              'تم تحصيل دفعة أخرى على نفس الفاتورة في نفس اللحظة — يرجى تحديث الشاشة والمحاولة مجدداً',
          },
        };
      }

      const activeShift =
        input.accountCode === 'CASH_MAIN'
          ? await tx.cashShift.findFirst({ where: { status: 'OPEN', accountId: account.id } })
          : null;
      const trxCode = await nextDocumentCode(tx, 'TRX', 7);
      await tx.treasuryTransaction.create({
        data: {
          code: trxCode,
          accountId: account.id,
          cashShiftId: activeShift?.id ?? null,
          txType: 'CUSTOMER_COLLECTION',
          amount: new Prisma.Decimal(collectAmt.toFixed(2)),
          customerId: invoice.customerId,
          referenceType: 'SALES_INVOICE',
          referenceId: invoice.id,
          descriptionAr: `تحصيل دفعة آجل لفاتورة ${invoice.code} من ${invoice.customer.name}`,
          idempotencyKey: input.idempotencyKey ?? null,
          actorId: input.actorId ?? null,
        },
      });
      await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { currentBalance: { increment: new Prisma.Decimal(collectAmt.toFixed(2)) } },
      });
      if (activeShift) {
        await tx.cashShift.update({
          where: { id: activeShift.id },
          data: { expectedCash: { increment: new Prisma.Decimal(collectAmt.toFixed(2)) } },
        });
      }

      // Unlock proportional commission entitlement on credit collection (OD-04)
      const commEntry = invoice.commissionEntries[0];
      const totalPayable = toNum(invoice.customerPayable);
      if (commEntry && totalPayable > 0) {
        const netAccrued = Math.max(
          0,
          toNum(commEntry.accruedAmount) - toNum(commEntry.reversedAmount),
        );
        const eligible = roundMoney(netAccrued * (nextPaid / totalPayable));
        await tx.commissionEntry.update({
          where: { id: commEntry.id },
          data: {
            eligibleAmount: new Prisma.Decimal(eligible.toFixed(2)),
            status: nextRemaining <= 0 ? 'ELIGIBLE_PAYABLE' : 'PENDING_COLLECTION',
          },
        });
      }

      const updated = await tx.salesInvoice.findUniqueOrThrow({
        where: { id: invoice.id },
        include: {
          customer: { select: { name: true, phone: true } },
          sellerEmployee: { select: { fullName: true } },
          lines: true,
        },
      });
      return { invoice: mapInvoiceRow(updated) };
    });
  }

  async getDailySummary(dateIso?: string): Promise<{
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
  }> {
    const client = this.getClient();
    const todayCairo = formatCairoDayKey(new Date());
    const targetDate = dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : todayCairo;

    const startOfDay = getCairoStartOfDayUtc(targetDate);
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000 - 1);

    const rows = await client.salesInvoice.findMany({
      where: {
        status: 'CONFIRMED',
        // M4: Unified period rule — strictly confirmedAt (enforced non-null by DB CHECK constraint)
        confirmedAt: { gte: startOfDay, lte: endOfDay },
      },
      include: {
        customer: { select: { name: true, phone: true } },
        sellerEmployee: { select: { fullName: true } },
        lines: true,
      },
      orderBy: { confirmedAt: 'desc' },
    });

    const invoices = rows.map(mapInvoiceRow);
    const salesCount = invoices.filter((i) => i.sourceType !== 'MAINTENANCE').length;
    const maintenanceCount = invoices.filter((i) => i.sourceType === 'MAINTENANCE').length;
    const totalAmount = roundMoney(invoices.reduce((sum, i) => sum + i.totals.customerPayable, 0));
    const paidAmount = roundMoney(invoices.reduce((sum, i) => sum + i.paidAmount, 0));
    const remainingAmount = roundMoney(invoices.reduce((sum, i) => sum + i.remainingAmount, 0));

    return {
      date: targetDate,
      totals: {
        invoiceCount: invoices.length,
        salesCount,
        maintenanceCount,
        totalAmount,
        paidAmount,
        remainingAmount,
      },
      invoices,
    };
  }

  async listInvoicesByCustomer(customerId: string): Promise<StoredSaleInvoice[]> {
    const client = this.getClient();
    const rows = await client.salesInvoice.findMany({
      where: { customerId },
      include: {
        customer: { select: { name: true, phone: true } },
        lines: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(mapInvoiceRow);
  }

  async listCustomers(): Promise<CustomerSummaryDto[]> {
    const client = this.getClient();
    const rows = await client.customer.findMany({
      orderBy: { name: 'asc' },
      include: {
        salesInvoices: {
          where: { status: 'CONFIRMED' },
          select: { customerPayable: true, remainingAmount: true },
        },
      },
    });

    return rows.map((row) => {
      const totalSales = roundMoney(
        row.salesInvoices.reduce((sum, inv) => sum + toNum(inv.customerPayable), 0),
      );
      // R6: Derive customer debt strictly from sum(remainingAmount) maintained atomically on invoices
      const remainingDebt = roundMoney(
        row.salesInvoices.reduce((sum, inv) => sum + Math.max(0, toNum(inv.remainingAmount)), 0),
      );
      return {
        id: row.id,
        name: row.name,
        phone: row.phone,
        address: row.address,
        notes: row.notes,
        invoiceCount: row.salesInvoices.length,
        totalSales,
        remainingDebt,
      };
    });
  }
}

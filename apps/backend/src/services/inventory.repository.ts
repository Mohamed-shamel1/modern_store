import { Prisma } from '@prisma/client';
import type {
  InMemoryBalance,
  InMemoryMovement,
  InMemoryPurchaseResult,
  InventoryServicePort,
} from '../routes/inventory.route.js';
import {
  allocateLandedCosts,
  calculateMovingWeightedAverage,
  roundMoney,
} from '../utils/inventory-math.js';
import { getPrismaClient } from './database.service.js';
import { DatabaseUnavailableError } from './identity.repository.js';
import { nextDocumentCode } from './sequence.service.js';

function toNum(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

// L11: Normalize Arabic names so whitespace/alef/ya/ta-marbuta variants match one supplier
function normalizeArabicName(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase();
}

export class InventoryDomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    public readonly messageAr: string,
  ) {
    super(code);
  }
}

export interface PurchaseInvoiceSummaryDto {
  id: string;
  code: string;
  supplierName: string;
  locationCode: string;
  lineCount: number;
  landedCostAmount: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  createdAt: string;
}

export interface SupplierDto {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  isActive: boolean;
  totalPurchased: number;
  totalPaid: number;
  remainingBalance: number;
}

/**
 * Production PostgreSQL repository for Inventory Balances, Append-Only Stock Movements,
 * Suppliers, and Idempotent Purchase Receipts with Moving Weighted Average (MWA) costing.
 */
export class PrismaInventoryRepository implements InventoryServicePort {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async listBalances(): Promise<InMemoryBalance[]> {
    const client = this.getClient();
    const rows = await client.stockBalance.findMany({
      include: {
        product: { select: { nameAr: true, movingAvgCost: true } },
        location: { select: { code: true } },
      },
      orderBy: [{ product: { nameAr: 'asc' } }],
    });

    return rows.map((row) => ({
      productId: row.productId,
      productNameAr: row.product.nameAr,
      locationCode: row.location.code,
      onHandQty: toNum(row.onHandQty),
      reservedQty: toNum(row.reservedQty),
      damagedQty: toNum(row.damagedQty),
      mwaCost: toNum(row.product.movingAvgCost),
    }));
  }

  async listMovements(): Promise<InMemoryMovement[]> {
    const client = this.getClient();
    const rows = await client.stockMovement.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
    });

    return rows.map((row) => ({
      id: row.id,
      productId: row.productId,
      movementType: row.movementType,
      qtyDelta: toNum(row.qtyDelta),
      balanceAfter: toNum(row.balanceAfter),
      unitCost: toNum(row.unitCost),
      referenceCode: row.referenceCode ?? '',
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async confirmPurchaseReceipt(input: {
    idempotencyKey: string;
    supplierName: string;
    locationCode: string;
    landedCostAmount: number;
    paidAmount: number;
    paymentAccountCode?: 'CASH_MAIN' | 'VODAFONE_CASH' | 'INSTAPAY';
    actorId?: string | null;
    lines: Array<{ productId: string; qty: number; unitCost: number }>;
  }): Promise<InMemoryPurchaseResult> {
    const client = this.getClient();

    return client.$transaction(async (tx) => {
      // Idempotency guard: replay existing confirmed purchase receipt without double-posting
      const existing = await tx.purchaseInvoice.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existing) {
        return {
          code: existing.code,
          replayed: true,
          totalAmount: toNum(existing.totalAmount),
          remainingAmount: toNum(existing.remainingAmount),
        };
      }

      // Resolve location
      const location =
        (await tx.location.findUnique({ where: { code: input.locationCode } })) ??
        (await tx.location.findFirst({ where: { isDefault: true } })) ??
        (await tx.location.findFirst());

      if (!location) {
        throw new InventoryDomainError(
          400,
          'LOCATION_NOT_FOUND',
          'لا يوجد موقع مخزني مهيأ لاستلام البضاعة',
        );
      }

      // L11: Resolve supplier using normalized Arabic matching before creating a new row
      const trimmedSupplierName = input.supplierName.trim().replace(/\s+/g, ' ');
      const normalizedTarget = normalizeArabicName(trimmedSupplierName);
      const allSuppliers = await tx.supplier.findMany({ select: { id: true, name: true } });
      const matchedSupplier = allSuppliers.find(
        (s) => normalizeArabicName(s.name) === normalizedTarget,
      );
      const supplier = matchedSupplier
        ? await tx.supplier.findUniqueOrThrow({ where: { id: matchedSupplier.id } })
        : await tx.supplier.create({ data: { name: trimmedSupplierName } });

      const code = await nextDocumentCode(tx, 'PUR', 6);
      const landed = allocateLandedCosts(
        input.lines.map((l, i) => ({
          id: `${i}`,
          netLineTotal: roundMoney(l.qty * l.unitCost),
          qty: l.qty,
        })),
        input.landedCostAmount,
      );

      let subtotalAmount = 0;
      const preparedLines: Array<{
        productId: string;
        qty: number;
        unitCost: number;
        allocatedLandedCost: number;
        effectiveUnitCost: number;
        lineTotal: number;
      }> = [];

      for (let i = 0; i < input.lines.length; i++) {
        const line = input.lines[i]!;
        const product = await tx.product.findUnique({
          where: { id: line.productId },
        });
        if (!product) {
          throw new InventoryDomainError(
            404,
            'PRODUCT_NOT_FOUND',
            `الصنف المطلوب غير موجود في الكتالوج (${line.productId})`,
          );
        }
        if (product.productType === 'SERVICE') {
          throw new InventoryDomainError(
            400,
            'SERVICE_NOT_STOCKABLE',
            `لا يمكن استلام كمية مخزنية لخدمة: ${product.nameAr}`,
          );
        }

        const net = roundMoney(line.qty * line.unitCost);
        subtotalAmount += net;
        const allocatedLandedCost = landed[i]?.allocatedLandedCost ?? 0;
        const effectiveUnitCost = landed[i]?.effectiveUnitCost ?? line.unitCost;

        preparedLines.push({
          productId: line.productId,
          qty: line.qty,
          unitCost: roundMoney(line.unitCost),
          allocatedLandedCost,
          effectiveUnitCost,
          lineTotal: net,
        });
      }

      subtotalAmount = roundMoney(subtotalAmount);
      const totalAmount = roundMoney(subtotalAmount + input.landedCostAmount);
      const paidAmount = roundMoney(Math.min(totalAmount, input.paidAmount));
      const remainingAmount = roundMoney(Math.max(0, totalAmount - paidAmount));

      const purchase = await tx.purchaseInvoice.create({
        data: {
          code,
          supplierId: supplier.id,
          locationId: location.id,
          status: 'CONFIRMED',
          subtotalAmount: new Prisma.Decimal(subtotalAmount.toFixed(2)),
          discountAmount: new Prisma.Decimal('0.00'),
          landedCostAmount: new Prisma.Decimal(roundMoney(input.landedCostAmount).toFixed(2)),
          totalAmount: new Prisma.Decimal(totalAmount.toFixed(2)),
          paidAmount: new Prisma.Decimal(paidAmount.toFixed(2)),
          remainingAmount: new Prisma.Decimal(remainingAmount.toFixed(2)),
          idempotencyKey: input.idempotencyKey,
          operatorId: input.actorId ?? null,
          confirmedAt: new Date(),
          lines: {
            create: preparedLines.map((l) => ({
              productId: l.productId,
              qty: new Prisma.Decimal(l.qty.toFixed(3)),
              unitCost: new Prisma.Decimal(l.unitCost.toFixed(2)),
              allocatedLandedCost: new Prisma.Decimal(l.allocatedLandedCost.toFixed(2)),
              effectiveUnitCost: new Prisma.Decimal(l.effectiveUnitCost.toFixed(2)),
              lineTotal: new Prisma.Decimal(l.lineTotal.toFixed(2)),
            })),
          },
        },
      });

      const now = new Date();
      for (let i = 0; i < preparedLines.length; i++) {
        const line = preparedLines[i]!;
        const product = await tx.product.findUniqueOrThrow({ where: { id: line.productId } });
        const aggregateBalance = await tx.stockBalance.aggregate({
          where: { productId: line.productId },
          _sum: { onHandQty: true },
        });
        const currentTotalOnHand = toNum(aggregateBalance._sum.onHandQty);
        const currentMwa = toNum(product.movingAvgCost);
        const nextMwa = calculateMovingWeightedAverage(
          currentTotalOnHand,
          currentMwa,
          line.qty,
          line.effectiveUnitCost,
        );

        const updatedBalance = await tx.stockBalance.upsert({
          where: {
            productId_locationId: {
              productId: line.productId,
              locationId: location.id,
            },
          },
          update: {
            onHandQty: { increment: new Prisma.Decimal(line.qty.toFixed(3)) },
            lastMovementAt: now,
          },
          create: {
            productId: line.productId,
            locationId: location.id,
            onHandQty: new Prisma.Decimal(line.qty.toFixed(3)),
            reservedQty: new Prisma.Decimal('0.000'),
            damagedQty: new Prisma.Decimal('0.000'),
            lastMovementAt: now,
          },
        });

        // L10: Store landed effectiveUnitCost as purchaseCost so both cost fields share one basis
        await tx.product.update({
          where: { id: line.productId },
          data: {
            purchaseCost: new Prisma.Decimal(line.effectiveUnitCost.toFixed(2)),
            movingAvgCost: new Prisma.Decimal(nextMwa.toFixed(2)),
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: line.productId,
            locationId: location.id,
            movementType: 'PURCHASE_RECEIPT',
            qtyDelta: new Prisma.Decimal(line.qty.toFixed(3)),
            balanceAfter: updatedBalance.onHandQty,
            unitCost: new Prisma.Decimal(line.effectiveUnitCost.toFixed(2)),
            totalCost: new Prisma.Decimal(roundMoney(line.qty * line.effectiveUnitCost).toFixed(2)),
            referenceType: 'PURCHASE_INVOICE',
            referenceId: purchase.id,
            referenceCode: code,
            idempotencyKey: `${input.idempotencyKey}:line:${i}`,
            reasonAr: `استلام مشتريات من ${supplier.name}`,
            actorId: input.actorId ?? null,
          },
        });
      }

      if (paidAmount > 0) {
        // L10: Debit the actual payment account selected for the supplier (defaults to CASH_MAIN)
        const payAccountCode = input.paymentAccountCode ?? 'CASH_MAIN';
        const payAccount = await tx.treasuryAccount.findUnique({
          where: { code: payAccountCode },
        });
        if (payAccount) {
          const trxCode = await nextDocumentCode(tx, 'TRX', 7);
          await tx.treasuryTransaction.create({
            data: {
              code: trxCode,
              accountId: payAccount.id,
              txType: 'PURCHASE_PAYMENT',
              amount: new Prisma.Decimal((-paidAmount).toFixed(2)),
              supplierId: supplier.id,
              referenceType: 'PURCHASE_INVOICE',
              referenceId: purchase.id,
              descriptionAr: `دفعة فاتورة شراء ${code} للمورد ${supplier.name}`,
              idempotencyKey: `${input.idempotencyKey}:pay`,
              actorId: input.actorId ?? null,
            },
          });
          await tx.treasuryAccount.update({
            where: { id: payAccount.id },
            data: {
              currentBalance: {
                decrement: new Prisma.Decimal(paidAmount.toFixed(2)),
              },
            },
          });
        }
      }

      return {
        code,
        replayed: false,
        totalAmount,
        remainingAmount,
      };
    });
  }

  async listPurchases(): Promise<PurchaseInvoiceSummaryDto[]> {
    const client = this.getClient();
    const rows = await client.purchaseInvoice.findMany({
      include: {
        supplier: { select: { name: true } },
        location: { select: { code: true } },
        _count: { select: { lines: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 250,
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      supplierName: row.supplier.name,
      locationCode: row.location.code,
      lineCount: row._count.lines,
      landedCostAmount: toNum(row.landedCostAmount),
      totalAmount: toNum(row.totalAmount),
      paidAmount: toNum(row.paidAmount),
      remainingAmount: toNum(row.remainingAmount),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async listSuppliers(): Promise<SupplierDto[]> {
    const client = this.getClient();
    const rows = await client.supplier.findMany({
      orderBy: { name: 'asc' },
      include: {
        purchaseInvoices: {
          where: { status: 'CONFIRMED' },
          select: { totalAmount: true, paidAmount: true, remainingAmount: true },
        },
        treasuryTxs: {
          where: { txType: 'SUPPLIER_PAYMENT' },
          select: { amount: true },
        },
      },
    });

    return rows.map((row) => {
      const totalPurchased = roundMoney(
        row.purchaseInvoices.reduce((acc, inv) => acc + toNum(inv.totalAmount), 0),
      );
      const paidAtInvoice = row.purchaseInvoices.reduce(
        (acc, inv) => acc + toNum(inv.paidAmount),
        0,
      );
      const standalonePaid = row.treasuryTxs.reduce(
        (acc, tx) => acc + Math.abs(toNum(tx.amount)),
        0,
      );
      const totalPaid = roundMoney(paidAtInvoice + standalonePaid);
      return {
        id: row.id,
        name: row.name,
        phone: row.phone,
        address: row.address,
        notes: row.notes,
        isActive: row.isActive,
        totalPurchased,
        totalPaid,
        remainingBalance: roundMoney(Math.max(0, totalPurchased - totalPaid)),
      };
    });
  }

  async createSupplier(input: {
    name: string;
    phone?: string | null;
    address?: string | null;
    notes?: string | null;
  }) {
    const client = this.getClient();
    return client.supplier.create({
      data: {
        name: input.name.trim(),
        phone: input.phone?.trim() || null,
        address: input.address?.trim() || null,
        notes: input.notes?.trim() || null,
      },
    });
  }
}

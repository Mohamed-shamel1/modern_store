import { Prisma } from '@prisma/client';
import {
  buildPhysicalDeviceTagText,
  type MaintenanceOrderRecord,
  type MaintenanceUsedPart,
} from '../routes/maintenance.route.js';
import { InsufficientStockError, roundMoney, roundQty } from '../utils/inventory-math.js';
import { getPrismaClient } from './database.service.js';
import { DatabaseUnavailableError } from './identity.repository.js';
import { nextDocumentCode } from './sequence.service.js';

function toNum(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

function mapMaintenanceRow(row: {
  id: string;
  code: string;
  deviceTypeAr: string;
  deviceBrandModel: string | null;
  reportedDefectAr: string;
  status: string;
  createdAt: Date;
  customer: { name: string; phone: string | null };
  partUsages: Array<{
    id: string;
    productId: string;
    usedQty: Prisma.Decimal;
    frozenUnitCost: Prisma.Decimal;
    chargedUnitPrice: Prisma.Decimal;
    product: { nameAr: string };
  }>;
  serviceLines: Array<{
    descriptionAr: string;
    laborCharge: Prisma.Decimal;
  }>;
  salesInvoice: { code: string; customerPayable: Prisma.Decimal } | null;
}): MaintenanceOrderRecord {
  const intakeDateIso = row.createdAt.toISOString();
  const mappedStatus: MaintenanceOrderRecord['status'] =
    row.status === 'INSPECTING' ||
    row.status === 'IN_REPAIR' ||
    row.status === 'AWAITING_PARTS' ||
    row.status === 'COMPLETED' ||
    row.status === 'DELIVERED' ||
    row.status === 'CANCELLED'
      ? row.status
      : 'RECEIVED';

  return {
    id: row.id,
    code: row.code,
    customerName: row.customer.name,
    customerPhone: row.customer.phone ?? '',
    deviceTypeAr: row.deviceTypeAr,
    deviceBrandModel: row.deviceBrandModel,
    reportedDefectAr: row.reportedDefectAr,
    status: mappedStatus,
    intakeDateIso,
    deviceTagText: buildPhysicalDeviceTagText({
      code: row.code,
      customerName: row.customer.name,
      deviceTypeAr: row.deviceTypeAr,
      deviceBrandModel: row.deviceBrandModel,
      intakeDateIso,
    }),
    usedParts: row.partUsages.map((p) => {
      const usedQty = toNum(p.usedQty);
      const chargedUnitPrice = toNum(p.chargedUnitPrice);
      return {
        id: p.id,
        productId: p.productId,
        nameAr: p.product.nameAr,
        usedQty,
        frozenUnitCost: toNum(p.frozenUnitCost),
        chargedUnitPrice,
        lineTotal: roundMoney(usedQty * chargedUnitPrice),
      };
    }),
    serviceLines: row.serviceLines.map((s) => ({
      descriptionAr: s.descriptionAr,
      laborCharge: toNum(s.laborCharge),
    })),
    invoiceCode: row.salesInvoice?.code ?? null,
    invoiceTotal: row.salesInvoice ? toNum(row.salesInvoice.customerPayable) : null,
  };
}

/**
 * Production PostgreSQL repository for Maintenance Orders & Workshop (ERP-09, ERP-29, ERP-30).
 * - Consumes spare parts once when confirmed actually used in the workshop.
 * - Generating or reprinting the customer invoice NEVER deducts stock a second time.
 * - Exposed physical device tag omits customer phone number (FR-MNT-02).
 */
export class PrismaMaintenanceRepository {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async listOrders(): Promise<MaintenanceOrderRecord[]> {
    const client = this.getClient();
    const rows = await client.maintenanceOrder.findMany({
      include: {
        customer: { select: { name: true, phone: true } },
        partUsages: { include: { product: { select: { nameAr: true } } } },
        serviceLines: true,
        salesInvoice: { select: { code: true, customerPayable: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(mapMaintenanceRow);
  }

  async createIntake(input: {
    customerName: string;
    customerPhone: string;
    deviceTypeAr: string;
    deviceBrandModel?: string | null;
    reportedDefectAr: string;
    actorId?: string | null;
  }): Promise<MaintenanceOrderRecord> {
    const client = this.getClient();
    return client.$transaction(async (tx) => {
      let customer = await tx.customer.findFirst({
        where: { phone: input.customerPhone.trim() },
      });
      if (!customer) {
        customer = await tx.customer.create({
          data: {
            name: input.customerName.trim(),
            phone: input.customerPhone.trim(),
          },
        });
      }

      const code = await nextDocumentCode(tx, 'MNT', 6);
      const created = await tx.maintenanceOrder.create({
        data: {
          code,
          customerId: customer.id,
          deviceTypeAr: input.deviceTypeAr.trim(),
          deviceBrandModel: input.deviceBrandModel?.trim() || null,
          reportedDefectAr: input.reportedDefectAr.trim(),
          status: 'RECEIVED',
          operatorId: input.actorId ?? null,
        },
        include: {
          customer: { select: { name: true, phone: true } },
          partUsages: { include: { product: { select: { nameAr: true } } } },
          serviceLines: true,
          salesInvoice: { select: { code: true, customerPayable: true } },
        },
      });
      return mapMaintenanceRow(created);
    });
  }

  async issueActualPart(
    orderId: string,
    input: {
      idempotencyKey: string;
      productId: string;
      nameAr: string;
      qty: number;
      chargedUnitPrice: number;
      locationCode?: string;
      actorId?: string | null;
    },
  ): Promise<{ part: MaintenanceUsedPart; replayed: boolean } | null> {
    const client = this.getClient();
    return client.$transaction(async (tx) => {
      const order = await tx.maintenanceOrder.findUnique({ where: { id: orderId } });
      if (!order) return null;

      const existingUsage = await tx.maintenancePartUsage.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: { product: { select: { nameAr: true } } },
      });
      if (existingUsage) {
        const usedQty = toNum(existingUsage.usedQty);
        const chargedUnitPrice = toNum(existingUsage.chargedUnitPrice);
        return {
          replayed: true,
          part: {
            id: existingUsage.id,
            productId: existingUsage.productId,
            nameAr: existingUsage.product.nameAr,
            usedQty,
            frozenUnitCost: toNum(existingUsage.frozenUnitCost),
            chargedUnitPrice,
            lineTotal: roundMoney(usedQty * chargedUnitPrice),
          },
        };
      }

      const product = await tx.product.findUnique({ where: { id: input.productId } });
      if (!product) {
        throw new InsufficientStockError(input.nameAr, 0, input.qty);
      }

      // Check preferred location first; if insufficient, fall back to whichever location actually holds the stock
      // (fixes SHOWROOM opening stock appearing available in dropdown while WORKSHOP had 0).
      const allBalances = await tx.stockBalance.findMany({
        where: { productId: input.productId },
      });
      const preferred = input.locationCode
        ? await tx.location.findUnique({ where: { code: input.locationCode } })
        : await tx.location.findUnique({ where: { code: 'WORKSHOP' } });

      const sortedBalances = [...allBalances].sort((a, b) => {
        const aAvail = toNum(a.onHandQty) - toNum(a.reservedQty);
        const bAvail = toNum(b.onHandQty) - toNum(b.reservedQty);
        if (preferred) {
          if (a.locationId === preferred.id && aAvail >= input.qty) return -1;
          if (b.locationId === preferred.id && bAvail >= input.qty) return 1;
        }
        return bAvail - aAvail;
      });

      const balance = sortedBalances[0] ?? null;
      const totalAvailable = roundQty(
        allBalances.reduce(
          (sum, b) => sum + Math.max(0, toNum(b.onHandQty) - toNum(b.reservedQty)),
          0,
        ),
      );
      const onHand = toNum(balance?.onHandQty);
      const reserved = toNum(balance?.reservedQty);
      const available = roundQty(onHand - reserved);

      if (!balance || available < input.qty) {
        throw new InsufficientStockError(product.nameAr, totalAvailable, input.qty);
      }

      const locationId = balance.locationId;
      const frozenUnitCost = toNum(product.movingAvgCost);
      const nextOnHand = roundQty(onHand - input.qty);
      const now = new Date();

      await tx.stockBalance.update({
        where: { id: balance.id },
        data: {
          onHandQty: new Prisma.Decimal(nextOnHand.toFixed(3)),
          lastMovementAt: now,
        },
      });

      const usage = await tx.maintenancePartUsage.create({
        data: {
          maintenanceOrderId: order.id,
          productId: product.id,
          locationId,
          usedQty: new Prisma.Decimal(input.qty.toFixed(3)),
          frozenUnitCost: new Prisma.Decimal(frozenUnitCost.toFixed(2)),
          chargedUnitPrice: new Prisma.Decimal(roundMoney(input.chargedUnitPrice).toFixed(2)),
          idempotencyKey: input.idempotencyKey,
        },
      });

      await tx.stockMovement.create({
        data: {
          productId: product.id,
          locationId,
          movementType: 'MAINTENANCE_PART_ISSUE',
          qtyDelta: new Prisma.Decimal((-input.qty).toFixed(3)),
          balanceAfter: new Prisma.Decimal(nextOnHand.toFixed(3)),
          unitCost: new Prisma.Decimal(frozenUnitCost.toFixed(2)),
          totalCost: new Prisma.Decimal(roundMoney(input.qty * frozenUnitCost).toFixed(2)),
          referenceType: 'MAINTENANCE_ORDER',
          referenceId: order.id,
          referenceCode: order.code,
          idempotencyKey: `${input.idempotencyKey}:mov`,
          reasonAr: `صرف قطعة غيار فعلية لطلب صيانة ${order.code}`,
          actorId: input.actorId ?? null,
        },
      });

      return {
        replayed: false,
        part: {
          id: usage.id,
          productId: product.id,
          nameAr: product.nameAr,
          usedQty: input.qty,
          frozenUnitCost,
          chargedUnitPrice: roundMoney(input.chargedUnitPrice),
          lineTotal: roundMoney(input.qty * input.chargedUnitPrice),
        },
      };
    });
  }

  async updateOrderStatus(
    orderId: string,
    status:
      | 'RECEIVED'
      | 'INSPECTING'
      | 'IN_REPAIR'
      | 'AWAITING_PARTS'
      | 'COMPLETED'
      | 'DELIVERED'
      | 'CANCELLED',
  ): Promise<MaintenanceOrderRecord | null> {
    const client = this.getClient();
    const existing = await client.maintenanceOrder.findUnique({ where: { id: orderId } });
    if (!existing) return null;

    const updated = await client.maintenanceOrder.update({
      where: { id: orderId },
      data: {
        status,
        deliveredAt: status === 'DELIVERED' ? new Date() : existing.deliveredAt,
      },
      include: {
        customer: { select: { name: true, phone: true } },
        partUsages: { include: { product: { select: { nameAr: true } } } },
        serviceLines: true,
        salesInvoice: { select: { code: true, customerPayable: true } },
      },
    });
    return mapMaintenanceRow(updated);
  }

  async generateCustomerInvoice(
    orderId: string,
    input: { laborCharge: number; laborDescriptionAr: string; actorId?: string | null },
  ) {
    const client = this.getClient();
    return client.$transaction(async (tx) => {
      const order = await tx.maintenanceOrder.findUnique({
        where: { id: orderId },
        include: {
          customer: true,
          partUsages: { include: { product: true } },
          serviceLines: true,
          salesInvoice: { include: { lines: true } },
        },
      });
      if (!order) return null;

      if (order.salesInvoice) {
        return {
          invoiceCode: order.salesInvoice.code,
          customerName: order.customer.name,
          stockDeductionsOnInvoice: 0,
          usedParts: order.partUsages.map((p) => {
            const qty = toNum(p.usedQty);
            const price = toNum(p.chargedUnitPrice);
            return {
              nameAr: p.product.nameAr,
              qty,
              unitPrice: price,
              lineTotal: roundMoney(qty * price),
            };
          }),
          serviceLines: order.serviceLines.map((s) => ({
            descriptionAr: s.descriptionAr,
            laborCharge: toNum(s.laborCharge),
          })),
          totalPayable: toNum(order.salesInvoice.customerPayable),
        };
      }

      if (input.laborCharge > 0) {
        await tx.maintenanceServiceLine.create({
          data: {
            maintenanceOrderId: order.id,
            descriptionAr: input.laborDescriptionAr,
            laborCharge: new Prisma.Decimal(roundMoney(input.laborCharge).toFixed(2)),
          },
        });
      }

      const allServices = await tx.maintenanceServiceLine.findMany({
        where: { maintenanceOrderId: order.id },
      });

      const partsTotal = order.partUsages.reduce(
        (sum, p) => sum + roundMoney(toNum(p.usedQty) * toNum(p.chargedUnitPrice)),
        0,
      );
      const laborTotal = allServices.reduce((sum, s) => sum + toNum(s.laborCharge), 0);
      const totalPayable = roundMoney(partsTotal + laborTotal);

      const defaultLocation =
        (await tx.location.findUnique({ where: { code: 'WORKSHOP' } })) ??
        (await tx.location.findFirst({ where: { isDefault: true } })) ??
        (await tx.location.findFirstOrThrow());

      const invoiceCode = await nextDocumentCode(tx, 'INV', 6);
      // ERP-29: skipStockDeduction = true — ZERO second deduction on maintenance invoice!
      const invoice = await tx.salesInvoice.create({
        data: {
          code: invoiceCode,
          sourceType: 'MAINTENANCE',
          customerId: order.customerId,
          locationId: defaultLocation.id,
          operatorId: input.actorId ?? null,
          status: 'CONFIRMED',
          baseSubtotal: new Prisma.Decimal(totalPayable.toFixed(2)),
          discountAmount: new Prisma.Decimal('0.00'),
          commissionBase: new Prisma.Decimal('0.00'),
          commissionRatePct: new Prisma.Decimal('0.00'),
          commissionAmount: new Prisma.Decimal('0.00'),
          customerPayable: new Prisma.Decimal(totalPayable.toFixed(2)),
          paidAmount: new Prisma.Decimal('0.00'),
          remainingAmount: new Prisma.Decimal(totalPayable.toFixed(2)),
          confirmedAt: new Date(),
          lines: {
            create: [
              ...order.partUsages.map((p) => {
                const qty = toNum(p.usedQty);
                const price = toNum(p.chargedUnitPrice);
                const lineTotal = roundMoney(qty * price);
                return {
                  productId: p.productId,
                  descriptionAr: p.product.nameAr,
                  isService: false,
                  skipStockDeduction: true,
                  qty: new Prisma.Decimal(qty.toFixed(3)),
                  frozenUnitCost: p.frozenUnitCost,
                  baseUnitPrice: new Prisma.Decimal(price.toFixed(2)),
                  customerUnitPrice: new Prisma.Decimal(price.toFixed(2)),
                  customerLineTotal: new Prisma.Decimal(lineTotal.toFixed(2)),
                };
              }),
              ...allServices.map((s) => ({
                productId: null,
                descriptionAr: s.descriptionAr,
                isService: true,
                skipStockDeduction: true,
                qty: new Prisma.Decimal('1.000'),
                frozenUnitCost: new Prisma.Decimal('0.00'),
                baseUnitPrice: s.laborCharge,
                customerUnitPrice: s.laborCharge,
                customerLineTotal: s.laborCharge,
              })),
            ],
          },
        },
      });

      await tx.maintenanceOrder.update({
        where: { id: order.id },
        data: {
          salesInvoiceId: invoice.id,
          status: 'COMPLETED',
        },
      });

      return {
        invoiceCode,
        customerName: order.customer.name,
        stockDeductionsOnInvoice: 0,
        usedParts: order.partUsages.map((p) => {
          const qty = toNum(p.usedQty);
          const price = toNum(p.chargedUnitPrice);
          return {
            nameAr: p.product.nameAr,
            qty,
            unitPrice: price,
            lineTotal: roundMoney(qty * price),
          };
        }),
        serviceLines: allServices.map((s) => ({
          descriptionAr: s.descriptionAr,
          laborCharge: toNum(s.laborCharge),
        })),
        totalPayable,
      };
    });
  }
}

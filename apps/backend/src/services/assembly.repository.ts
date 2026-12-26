import { Prisma } from '@prisma/client';
import type { AssemblyOrderRecord } from '../routes/assembly.route.js';
import {
  calculateMovingWeightedAverage,
  InsufficientStockError,
  roundMoney,
  roundQty,
} from '../utils/inventory-math.js';
import { getPrismaClient } from './database.service.js';
import { DatabaseUnavailableError } from './identity.repository.js';
import { nextDocumentCode } from './sequence.service.js';

function toNum(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

export interface CompleteAssemblyInput {
  idempotencyKey: string;
  finishedProductId: string;
  finishedProductNameAr: string;
  outputQty: number;
  laborCostAmount: number;
  locationCode?: string;
  actorId?: string | null;
  components: Array<{
    productId: string;
    productNameAr: string;
    actualQty: number;
  }>;
}

/**
 * Production PostgreSQL repository for Equipment Assembly & BOM Orders (ERP-21).
 * Atomically consumes components once and receives the finished SKU once inside
 * a single prisma.$transaction block.
 */
export class PrismaAssemblyRepository {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async listBomTemplates() {
    const client = this.getClient();
    const rows = await client.bomTemplate.findMany({
      include: {
        finishedProduct: { select: { nameAr: true, internalCode: true } },
        lines: {
          include: { componentProduct: { select: { nameAr: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      nameAr: row.nameAr,
      finishedProductId: row.finishedProductId,
      finishedProductNameAr: row.finishedProduct.nameAr,
      version: row.version,
      isActive: row.isActive,
      lines: row.lines.map((l) => ({
        componentProductId: l.componentProductId,
        componentNameAr: l.componentProduct.nameAr,
        standardQty: toNum(l.standardQty),
      })),
    }));
  }

  async createBomTemplate(input: {
    nameAr: string;
    finishedProductId: string;
    lines: Array<{ componentProductId: string; standardQty: number }>;
  }) {
    const client = this.getClient();
    const latest = await client.bomTemplate.findFirst({
      where: { finishedProductId: input.finishedProductId },
      orderBy: { version: 'desc' },
    });
    const nextVersion = (latest?.version ?? 0) + 1;
    const created = await client.bomTemplate.create({
      data: {
        nameAr: input.nameAr.trim(),
        finishedProductId: input.finishedProductId,
        version: nextVersion,
        isActive: true,
        lines: {
          create: input.lines.map((l) => ({
            componentProductId: l.componentProductId,
            standardQty: new Prisma.Decimal(l.standardQty.toFixed(3)),
          })),
        },
      },
      include: {
        finishedProduct: { select: { nameAr: true } },
        lines: { include: { componentProduct: { select: { nameAr: true } } } },
      },
    });
    return {
      id: created.id,
      nameAr: created.nameAr,
      finishedProductId: created.finishedProductId,
      finishedProductNameAr: created.finishedProduct.nameAr,
      version: created.version,
      isActive: created.isActive,
      lines: created.lines.map((l) => ({
        componentProductId: l.componentProductId,
        componentNameAr: l.componentProduct.nameAr,
        standardQty: toNum(l.standardQty),
      })),
    };
  }

  async listOrders(): Promise<AssemblyOrderRecord[]> {
    const client = this.getClient();
    const rows = await client.assemblyOrder.findMany({
      include: {
        components: {
          include: { product: { select: { nameAr: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return rows.map((row) => {
      const outputQty = toNum(row.outputQty);
      const totalOutputCost = toNum(row.totalOutputCost);
      return {
        id: row.id,
        code: row.code,
        finishedProductId: row.finishedProductId,
        outputQty,
        laborCostAmount: toNum(row.laborCostAmount),
        totalOutputCost,
        unitOutputCost: outputQty > 0 ? roundMoney(totalOutputCost / outputQty) : 0,
        status: 'COMPLETED',
        components: row.components.map((c) => ({
          productId: c.productId,
          productNameAr: c.product.nameAr,
          actualQty: toNum(c.actualQty),
          frozenUnitCost: toNum(c.frozenUnitCost),
          lineCost: toNum(c.lineCost),
        })),
      };
    });
  }

  async completeAssembly(input: CompleteAssemblyInput): Promise<{
    order: AssemblyOrderRecord;
    replayed: boolean;
  }> {
    const client = this.getClient();

    return client.$transaction(async (tx) => {
      const existing = await tx.assemblyOrder.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: {
          components: {
            include: { product: { select: { nameAr: true } } },
          },
        },
      });
      if (existing) {
        const outputQty = toNum(existing.outputQty);
        const totalOutputCost = toNum(existing.totalOutputCost);
        return {
          replayed: true,
          order: {
            id: existing.id,
            code: existing.code,
            finishedProductId: existing.finishedProductId,
            outputQty,
            laborCostAmount: toNum(existing.laborCostAmount),
            totalOutputCost,
            unitOutputCost: outputQty > 0 ? roundMoney(totalOutputCost / outputQty) : 0,
            status: 'COMPLETED',
            components: existing.components.map((c) => ({
              productId: c.productId,
              productNameAr: c.product.nameAr,
              actualQty: toNum(c.actualQty),
              frozenUnitCost: toNum(c.frozenUnitCost),
              lineCost: toNum(c.lineCost),
            })),
          },
        };
      }

      const location =
        (input.locationCode
          ? await tx.location.findUnique({ where: { code: input.locationCode } })
          : null) ??
        (await tx.location.findUnique({ where: { code: 'WORKSHOP' } })) ??
        (await tx.location.findFirst({ where: { isDefault: true } })) ??
        (await tx.location.findFirst());

      if (!location) {
        throw new Error('LOCATION_NOT_FOUND');
      }

      // Phase 1: Validate all components upfront before deducting any (multi-location fallback)
      const componentSnapshots: Array<{
        productId: string;
        productNameAr: string;
        actualQty: number;
        frozenUnitCost: number;
        lineCost: number;
        balanceId: string;
        locationId: string;
        nextOnHand: number;
      }> = [];

      // #30: Aggregate repeated components by productId before checking stock & deducting
      const aggregatedMap = new Map<
        string,
        { productId: string; productNameAr: string; actualQty: number }
      >();
      for (const comp of input.components) {
        const existing = aggregatedMap.get(comp.productId);
        if (existing) {
          existing.actualQty = roundQty(existing.actualQty + comp.actualQty);
        } else {
          aggregatedMap.set(comp.productId, { ...comp });
        }
      }
      const uniqueComponents = Array.from(aggregatedMap.values());

      let componentsTotalCost = 0;
      for (const comp of uniqueComponents) {
        const product = await tx.product.findUnique({ where: { id: comp.productId } });
        const allBalances = await tx.stockBalance.findMany({
          where: { productId: comp.productId },
        });
        const sortedBalances = [...allBalances].sort((a, b) => {
          const aAvail = toNum(a.onHandQty) - toNum(a.reservedQty);
          const bAvail = toNum(b.onHandQty) - toNum(b.reservedQty);
          if (a.locationId === location.id && aAvail >= comp.actualQty) return -1;
          if (b.locationId === location.id && bAvail >= comp.actualQty) return 1;
          return bAvail - aAvail;
        });
        const balance = sortedBalances[0] ?? null;
        const onHand = toNum(balance?.onHandQty);
        const reserved = toNum(balance?.reservedQty);
        const available = roundQty(onHand - reserved);
        const totalAvailable = roundQty(
          allBalances.reduce(
            (sum, b) => sum + Math.max(0, toNum(b.onHandQty) - toNum(b.reservedQty)),
            0,
          ),
        );

        if (!product || !balance || available < comp.actualQty) {
          throw new InsufficientStockError(
            product?.nameAr ?? comp.productNameAr,
            totalAvailable,
            comp.actualQty,
          );
        }

        const frozenUnitCost = toNum(product.movingAvgCost);
        const lineCost = roundMoney(comp.actualQty * frozenUnitCost);
        componentsTotalCost += lineCost;

        componentSnapshots.push({
          productId: comp.productId,
          productNameAr: product.nameAr,
          actualQty: comp.actualQty,
          frozenUnitCost,
          lineCost,
          balanceId: balance.id,
          locationId: balance.locationId,
          nextOnHand: roundQty(onHand - comp.actualQty),
        });
      }

      const code = await nextDocumentCode(tx, 'ASM', 6);
      const totalOutputCost = roundMoney(componentsTotalCost + input.laborCostAmount);
      const unitOutputCost = roundMoney(totalOutputCost / input.outputQty);
      const now = new Date();

      const created = await tx.assemblyOrder.create({
        data: {
          code,
          finishedProductId: input.finishedProductId,
          locationId: location.id,
          outputQty: new Prisma.Decimal(input.outputQty.toFixed(3)),
          laborCostAmount: new Prisma.Decimal(roundMoney(input.laborCostAmount).toFixed(2)),
          totalOutputCost: new Prisma.Decimal(totalOutputCost.toFixed(2)),
          status: 'COMPLETED',
          operatorId: input.actorId ?? null,
          idempotencyKey: input.idempotencyKey,
          completedAt: now,
          components: {
            create: componentSnapshots.map((c) => ({
              productId: c.productId,
              actualQty: new Prisma.Decimal(c.actualQty.toFixed(3)),
              frozenUnitCost: new Prisma.Decimal(c.frozenUnitCost.toFixed(2)),
              lineCost: new Prisma.Decimal(c.lineCost.toFixed(2)),
            })),
          },
        },
      });

      // Phase 2: Consume components once
      for (let i = 0; i < componentSnapshots.length; i++) {
        const snap = componentSnapshots[i]!;
        const updatedBalance = await tx.stockBalance.update({
          where: { id: snap.balanceId },
          data: {
            onHandQty: { decrement: new Prisma.Decimal(snap.actualQty.toFixed(3)) },
            lastMovementAt: now,
          },
        });
        await tx.stockMovement.create({
          data: {
            productId: snap.productId,
            locationId: snap.locationId,
            movementType: 'ASSEMBLY_COMPONENT_ISSUE',
            qtyDelta: new Prisma.Decimal((-snap.actualQty).toFixed(3)),
            balanceAfter: updatedBalance.onHandQty,
            unitCost: new Prisma.Decimal(snap.frozenUnitCost.toFixed(2)),
            totalCost: new Prisma.Decimal(snap.lineCost.toFixed(2)),
            referenceType: 'ASSEMBLY_ORDER',
            referenceId: created.id,
            referenceCode: code,
            idempotencyKey: `${input.idempotencyKey}:comp:${i}`,
            reasonAr: `صرف مكون لأمر تجميع ${code}`,
            actorId: input.actorId ?? null,
          },
        });
      }

      // Phase 3: Receive finished equipment SKU once and update its MWA cost
      const finishedProduct = await tx.product.findUniqueOrThrow({
        where: { id: input.finishedProductId },
      });
      const finishedAgg = await tx.stockBalance.aggregate({
        where: { productId: input.finishedProductId },
        _sum: { onHandQty: true },
      });
      const nextFinishedMwa = calculateMovingWeightedAverage(
        toNum(finishedAgg._sum.onHandQty),
        toNum(finishedProduct.movingAvgCost),
        input.outputQty,
        unitOutputCost,
      );

      const finishedBal = await tx.stockBalance.findUnique({
        where: {
          productId_locationId: {
            productId: input.finishedProductId,
            locationId: location.id,
          },
        },
      });
      const nextFinishedOnHand = roundQty(toNum(finishedBal?.onHandQty) + input.outputQty);

      await tx.stockBalance.upsert({
        where: {
          productId_locationId: {
            productId: input.finishedProductId,
            locationId: location.id,
          },
        },
        update: {
          onHandQty: new Prisma.Decimal(nextFinishedOnHand.toFixed(3)),
          lastMovementAt: now,
        },
        create: {
          productId: input.finishedProductId,
          locationId: location.id,
          onHandQty: new Prisma.Decimal(nextFinishedOnHand.toFixed(3)),
          reservedQty: new Prisma.Decimal('0.000'),
          damagedQty: new Prisma.Decimal('0.000'),
          lastMovementAt: now,
        },
      });

      await tx.product.update({
        where: { id: input.finishedProductId },
        data: {
          movingAvgCost: new Prisma.Decimal(nextFinishedMwa.toFixed(2)),
        },
      });

      await tx.stockMovement.create({
        data: {
          productId: input.finishedProductId,
          locationId: location.id,
          movementType: 'ASSEMBLY_OUTPUT_RECEIPT',
          qtyDelta: new Prisma.Decimal(input.outputQty.toFixed(3)),
          balanceAfter: new Prisma.Decimal(nextFinishedOnHand.toFixed(3)),
          unitCost: new Prisma.Decimal(unitOutputCost.toFixed(2)),
          totalCost: new Prisma.Decimal(totalOutputCost.toFixed(2)),
          referenceType: 'ASSEMBLY_ORDER',
          referenceId: created.id,
          referenceCode: code,
          idempotencyKey: `${input.idempotencyKey}:output`,
          reasonAr: `استلام منتج مجمّع من أمر تجميع ${code}`,
          actorId: input.actorId ?? null,
        },
      });

      return {
        replayed: false,
        order: {
          id: created.id,
          code,
          finishedProductId: input.finishedProductId,
          outputQty: input.outputQty,
          laborCostAmount: input.laborCostAmount,
          totalOutputCost,
          unitOutputCost,
          status: 'COMPLETED',
          components: componentSnapshots.map((c) => ({
            productId: c.productId,
            productNameAr: c.productNameAr,
            actualQty: c.actualQty,
            frozenUnitCost: c.frozenUnitCost,
            lineCost: c.lineCost,
          })),
        },
      };
    });
  }
}

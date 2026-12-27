import { Prisma } from '@prisma/client';
import type { TreasuryAccountCode, TreasuryShiftRecord } from '../routes/treasury.route.js';
import { roundMoney } from '../utils/inventory-math.js';
import { getPrismaClient } from './database.service.js';
import { DatabaseUnavailableError } from './identity.repository.js';
import { nextDocumentCode } from './sequence.service.js';

function toNum(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

/**
 * Production PostgreSQL repository for Operational Treasury, Cashier Shifts & Expenses
 * (FR-FIN-01, FR-FIN-02). Separates physical CASH_MAIN drawer counts from electronic wallets.
 */
export class PrismaTreasuryRepository {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async getBalances(): Promise<Record<TreasuryAccountCode, number>> {
    const client = this.getClient();
    const accounts = await client.treasuryAccount.findMany();
    const map: Record<TreasuryAccountCode, number> = {
      CASH_MAIN: 0,
      VODAFONE_CASH: 0,
      INSTAPAY: 0,
    };
    for (const acc of accounts) {
      if (acc.code === 'CASH_MAIN' || acc.code === 'VODAFONE_CASH' || acc.code === 'INSTAPAY') {
        map[acc.code] = toNum(acc.currentBalance);
      }
    }
    return map;
  }

  async getActiveShift(): Promise<TreasuryShiftRecord | null> {
    const client = this.getClient();
    const shift = await client.cashShift.findFirst({
      where: { status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });
    if (!shift) return null;
    return {
      id: shift.id,
      status: 'OPEN',
      openingCash: toNum(shift.openingCash),
      expectedCash: toNum(shift.expectedCash ?? shift.openingCash),
      countedCash: shift.countedCash ? toNum(shift.countedCash) : null,
      varianceCash: shift.varianceCash ? toNum(shift.varianceCash) : null,
      varianceReason: shift.varianceReason,
    };
  }

  async openShift(openingCash: number, actorId?: string | null): Promise<TreasuryShiftRecord> {
    const client = this.getClient();
    return client.$transaction(async (tx) => {
      const cashAccount = await tx.treasuryAccount.findUniqueOrThrow({
        where: { code: 'CASH_MAIN' },
      });
      // #9: Enforce single open shift per cash drawer
      const existingOpen = await tx.cashShift.findFirst({
        where: { accountId: cashAccount.id, status: 'OPEN' },
      });
      if (existingOpen) {
        const err = new Error(
          'توجد وردية مفتوحة بالفعل — يرجى إغلاق الوردية الحالية أولاً',
        ) as Error & {
          status?: number;
          code?: string;
        };
        err.status = 409;
        err.code = 'SHIFT_ALREADY_OPEN';
        throw err;
      }
      // #8: Do NOT overwrite CASH_MAIN currentBalance when opening a shift
      const rounded = roundMoney(openingCash);
      const created = await tx.cashShift.create({
        data: {
          accountId: cashAccount.id,
          status: 'OPEN',
          openingCash: new Prisma.Decimal(rounded.toFixed(2)),
          expectedCash: new Prisma.Decimal(rounded.toFixed(2)),
          openedById: actorId ?? null,
        },
      });
      return {
        id: created.id,
        status: 'OPEN',
        openingCash: rounded,
        expectedCash: rounded,
        countedCash: null,
        varianceCash: null,
        varianceReason: null,
      };
    });
  }

  async recordCollection(
    accountCode: TreasuryAccountCode,
    amount: number,
    descriptionAr: string,
    actorId?: string | null,
  ): Promise<number> {
    const client = this.getClient();
    return client.$transaction(async (tx) => {
      const account = await tx.treasuryAccount.findUniqueOrThrow({ where: { code: accountCode } });
      const activeShift =
        accountCode === 'CASH_MAIN'
          ? await tx.cashShift.findFirst({ where: { status: 'OPEN', accountId: account.id } })
          : null;
      const rounded = roundMoney(amount);
      const trxCode = await nextDocumentCode(tx, 'TRX', 7);

      await tx.treasuryTransaction.create({
        data: {
          code: trxCode,
          accountId: account.id,
          cashShiftId: activeShift?.id ?? null,
          txType: 'CUSTOMER_COLLECTION',
          amount: new Prisma.Decimal(rounded.toFixed(2)),
          descriptionAr,
          actorId: actorId ?? null,
        },
      });

      const updated = await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { currentBalance: { increment: new Prisma.Decimal(rounded.toFixed(2)) } },
      });

      if (activeShift) {
        await tx.cashShift.update({
          where: { id: activeShift.id },
          data: { expectedCash: { increment: new Prisma.Decimal(rounded.toFixed(2)) } },
        });
      }

      return toNum(updated.currentBalance);
    });
  }

  async recordExpense(
    accountCode: TreasuryAccountCode,
    amount: number,
    descriptionAr: string,
    categoryAr = 'مصروف تشغيل',
    actorId?: string | null,
    idempotencyKey?: string | null,
  ) {
    const client = this.getClient();
    return client.$transaction(async (tx) => {
      // M3: Dedupe retried expense requests using TreasuryTransaction.idempotencyKey
      if (idempotencyKey) {
        const existingTrx = await tx.treasuryTransaction.findUnique({
          where: { idempotencyKey },
        });
        if (existingTrx) {
          const existingExp = await tx.expense.findFirst({
            where: { treasuryTransactionId: existingTrx.id },
          });
          if (existingExp) {
            return {
              id: existingExp.id,
              accountCode,
              amount: toNum(existingExp.amount),
              descriptionAr: existingExp.descriptionAr,
            };
          }
        }
      }

      const account = await tx.treasuryAccount.findUniqueOrThrow({ where: { code: accountCode } });
      const activeShift =
        accountCode === 'CASH_MAIN'
          ? await tx.cashShift.findFirst({ where: { status: 'OPEN', accountId: account.id } })
          : null;
      const rounded = roundMoney(amount);
      const trxCode = await nextDocumentCode(tx, 'TRX', 7);

      const trx = await tx.treasuryTransaction.create({
        data: {
          code: trxCode,
          accountId: account.id,
          cashShiftId: activeShift?.id ?? null,
          txType: 'EXPENSE',
          amount: new Prisma.Decimal((-rounded).toFixed(2)),
          descriptionAr,
          idempotencyKey: idempotencyKey ?? null,
          actorId: actorId ?? null,
        },
      });

      const expense = await tx.expense.create({
        data: {
          categoryAr,
          descriptionAr,
          amount: new Prisma.Decimal(rounded.toFixed(2)),
          treasuryTransactionId: trx.id,
        },
      });

      await tx.treasuryAccount.update({
        where: { id: account.id },
        data: { currentBalance: { decrement: new Prisma.Decimal(rounded.toFixed(2)) } },
      });

      if (activeShift) {
        await tx.cashShift.update({
          where: { id: activeShift.id },
          data: { expectedCash: { decrement: new Prisma.Decimal(rounded.toFixed(2)) } },
        });
      }

      return {
        id: expense.id,
        accountCode,
        amount: rounded,
        descriptionAr,
      };
    });
  }

  async closeShift(
    countedCash: number,
    varianceReason?: string | null,
    actorId?: string | null,
  ): Promise<{
    shift?: TreasuryShiftRecord;
    error?: { status: number; code: string; messageAr: string };
  }> {
    const client = this.getClient();
    return client.$transaction(async (tx) => {
      const activeShift = await tx.cashShift.findFirst({
        where: { status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
      });
      if (!activeShift) {
        return { error: { status: 409, code: 'NO_OPEN_SHIFT', messageAr: 'لا توجد وردية مفتوحة' } };
      }

      const expected = toNum(activeShift.expectedCash ?? activeShift.openingCash);
      const counted = roundMoney(countedCash);
      const variance = roundMoney(counted - expected);
      if (variance !== 0 && (!varianceReason || varianceReason.trim().length < 2)) {
        return {
          error: {
            status: 400,
            code: 'VARIANCE_REASON_REQUIRED',
            messageAr: 'يجب كتابة سبب العجز أو الزيادة عند وجود فرق في جرد الدرج',
          },
        };
      }

      const closed = await tx.cashShift.update({
        where: { id: activeShift.id },
        data: {
          status: 'CLOSED',
          expectedCash: new Prisma.Decimal(expected.toFixed(2)),
          countedCash: new Prisma.Decimal(counted.toFixed(2)),
          varianceCash: new Prisma.Decimal(variance.toFixed(2)),
          varianceReason: varianceReason?.trim() || null,
          closedById: actorId ?? null,
          closedAt: new Date(),
        },
      });

      return {
        shift: {
          id: closed.id,
          status: 'CLOSED',
          openingCash: toNum(closed.openingCash),
          expectedCash: expected,
          countedCash: counted,
          varianceCash: variance,
          varianceReason: closed.varianceReason,
        },
      };
    });
  }
}

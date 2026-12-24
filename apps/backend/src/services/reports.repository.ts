import type { Prisma } from '@prisma/client';
import { roundMoney } from '../utils/inventory-math.js';
import { getPrismaClient } from './database.service.js';
import { DatabaseUnavailableError } from './identity.repository.js';

function toNum(value: Prisma.Decimal | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'number' ? value : value.toNumber();
}

export interface ShopSettingsDto {
  shopNameAr: string;
  shopSubtitleAr: string | null;
  shopNameEn: string | null;
  addressAr: string | null;
  phonePrimary: string | null;
  phoneSecondary: string | null;
  receiptFooterAr: string | null;
  maintenanceTermsAr: string | null;
  thermalPrinterName: string | null;
  thermalWidthMm: number;
  backupDirectory: string | null;
  backupRetentionDays: number;
  dailyBackupEnabled: boolean;
  autoLockMinutes: number;
}

/**
 * Production PostgreSQL repository for Shop Settings (OD-05, OD-06, OD-07)
 * and live operational profit / dashboard summary queries (FR-REP-02/03).
 */
export class PrismaSettingsAndReportsRepository {
  private getClient() {
    const client = getPrismaClient();
    if (!client) {
      throw new DatabaseUnavailableError();
    }
    return client;
  }

  async getShopSettings(): Promise<ShopSettingsDto | null> {
    const client = this.getClient();
    const row = await client.shopSettings.findFirst();
    if (!row) return null;
    return {
      shopNameAr: row.shopNameAr,
      shopSubtitleAr: row.shopSubtitleAr,
      shopNameEn: row.shopNameEn,
      addressAr: row.addressAr,
      phonePrimary: row.phonePrimary,
      phoneSecondary: row.phoneSecondary,
      receiptFooterAr: row.receiptFooterAr,
      maintenanceTermsAr: row.maintenanceTermsAr,
      thermalPrinterName: row.thermalPrinterName,
      thermalWidthMm: row.thermalWidthMm,
      backupDirectory: row.backupDirectory,
      backupRetentionDays: row.backupRetentionDays,
      dailyBackupEnabled: row.dailyBackupEnabled,
      autoLockMinutes: row.autoLockMinutes,
    };
  }

  async updateShopSettings(input: Partial<ShopSettingsDto>): Promise<ShopSettingsDto> {
    const client = this.getClient();
    const existing = await client.shopSettings.findFirst();
    const row = existing
      ? await client.shopSettings.update({
          where: { id: existing.id },
          data: input,
        })
      : await client.shopSettings.create({
          data: {
            shopNameAr: input.shopNameAr ?? 'مودرن أستور',
            shopSubtitleAr: input.shopSubtitleAr ?? null,
            shopNameEn: input.shopNameEn ?? 'Modern Store',
            addressAr: input.addressAr ?? null,
            phonePrimary: input.phonePrimary ?? null,
            phoneSecondary: input.phoneSecondary ?? null,
            receiptFooterAr: input.receiptFooterAr ?? null,
            maintenanceTermsAr: input.maintenanceTermsAr ?? null,
            thermalPrinterName: input.thermalPrinterName ?? null,
            thermalWidthMm: input.thermalWidthMm ?? 80,
            backupDirectory: input.backupDirectory ?? null,
            backupRetentionDays: input.backupRetentionDays ?? 30,
            dailyBackupEnabled: input.dailyBackupEnabled ?? true,
            autoLockMinutes: input.autoLockMinutes ?? 15,
          },
        });
    return {
      shopNameAr: row.shopNameAr,
      shopSubtitleAr: row.shopSubtitleAr,
      shopNameEn: row.shopNameEn,
      addressAr: row.addressAr,
      phonePrimary: row.phonePrimary,
      phoneSecondary: row.phoneSecondary,
      receiptFooterAr: row.receiptFooterAr,
      maintenanceTermsAr: row.maintenanceTermsAr,
      thermalPrinterName: row.thermalPrinterName,
      thermalWidthMm: row.thermalWidthMm,
      backupDirectory: row.backupDirectory,
      backupRetentionDays: row.backupRetentionDays,
      dailyBackupEnabled: row.dailyBackupEnabled,
      autoLockMinutes: row.autoLockMinutes,
    };
  }

  async getLiveDashboardSummary() {
    const client = this.getClient();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [todaySales, allOpenMaintenance, treasuryAccounts, openInvoicesDebt] = await Promise.all([
      client.salesInvoice.aggregate({
        where: { status: 'CONFIRMED', confirmedAt: { gte: startOfDay } },
        _sum: { customerPayable: true, paidAmount: true },
        _count: { id: true },
      }),
      client.maintenanceOrder.count({
        where: { status: { in: ['RECEIVED', 'INSPECTING', 'IN_REPAIR', 'AWAITING_PARTS'] } },
      }),
      client.treasuryAccount.findMany({
        select: { code: true, currentBalance: true },
      }),
      client.salesInvoice.aggregate({
        where: { status: 'CONFIRMED', remainingAmount: { gt: 0 } },
        _sum: { remainingAmount: true },
      }),
    ]);

    const balances: Record<string, number> = {};
    for (const acc of treasuryAccounts) {
      balances[acc.code] = toNum(acc.currentBalance);
    }

    return {
      todayInvoiceCount: todaySales._count.id,
      todaySalesTotal: roundMoney(toNum(todaySales._sum.customerPayable)),
      todayCollectedTotal: roundMoney(toNum(todaySales._sum.paidAmount)),
      customerReceivablesTotal: roundMoney(toNum(openInvoicesDebt._sum.remainingAmount)),
      openMaintenanceCount: allOpenMaintenance,
      treasuryBalances: balances,
    };
  }
}

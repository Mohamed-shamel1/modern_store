import type { Prisma } from '@prisma/client';
import { formatCairoDayKey, getCairoStartOfDayUtc } from '../utils/cairo-date.js';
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
 * and live operational profit / dashboard analytics queries (FR-REP-02/03).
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

  async getDashboardAnalytics(days = 30) {
    const client = this.getClient();
    const safeDays = days === 7 || days === 90 ? days : 30;
    const now = new Date();
    // Compute start-of-day boundary consistently in Africa/Cairo (DST-aware: UTC+2 winter / UTC+3 summer)
    const dayKey = formatCairoDayKey;
    const cairoTodayStr = dayKey(now);
    const cairoStartUtc = getCairoStartOfDayUtc(cairoTodayStr);
    const since = new Date(cairoStartUtc.getTime() - (safeDays - 1) * 24 * 60 * 60 * 1000);

    const [
      invoices,
      expenses,
      treasuryAccounts,
      maintenanceGroups,
      openDebtInvoices,
      supplierDebtAgg,
      productsWithBalances,
    ] = await Promise.all([
      client.salesInvoice.findMany({
        // M4: Filter on confirmedAt consistently with bucketing
        where: { status: 'CONFIRMED', confirmedAt: { gte: since } },
        include: {
          sellerEmployee: { select: { fullName: true } },
          lines: {
            select: {
              productId: true,
              descriptionAr: true,
              qty: true,
              returnedQty: true,
              frozenUnitCost: true,
              baseUnitPrice: true,
              discountAmount: true,
              customerLineTotal: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      client.expense.findMany({
        where: { expenseDate: { gte: since } },
        select: { amount: true, expenseDate: true, categoryAr: true },
      }),
      client.treasuryAccount.findMany({
        select: { code: true, nameAr: true, currentBalance: true },
      }),
      client.maintenanceOrder.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
      client.salesInvoice.findMany({
        where: { status: 'CONFIRMED', remainingAmount: { gt: 0 } },
        select: { remainingAmount: true, confirmedAt: true, createdAt: true },
      }),
      client.purchaseInvoice.aggregate({
        where: { status: 'CONFIRMED', remainingAmount: { gt: 0 } },
        _sum: { remainingAmount: true },
      }),
      client.product.findMany({
        where: { isActive: true, productType: { not: 'SERVICE' } },
        select: {
          id: true,
          internalCode: true,
          nameAr: true,
          movingAvgCost: true,
          minStockAlert: true,
          stockBalances: { select: { onHandQty: true, reservedQty: true } },
        },
      }),
    ]);

    const trendMap = new Map<
      string,
      {
        date: string;
        sales: number;
        maintenance: number;
        grossProfit: number;
        expenses: number;
        profit: number;
      }
    >();

    for (let i = 0; i < safeDays; i++) {
      const d = new Date(since);
      d.setDate(since.getDate() + i);
      const key = dayKey(d);
      trendMap.set(key, {
        date: key,
        sales: 0,
        maintenance: 0,
        grossProfit: 0,
        expenses: 0,
        profit: 0,
      });
    }

    let totalSalesRevenue = 0;
    let totalMaintenanceRevenue = 0;
    let totalBaseRevenue = 0;
    let totalCogs = 0;
    const productStats = new Map<string, { nameAr: string; revenue: number; qty: number }>();
    const sellerStats = new Map<string, { name: string; sales: number; commissions: number }>();

    for (const inv of invoices) {
      if (!inv.confirmedAt) continue;
      // M4: Unified period rule — strictly confirmedAt
      const key = dayKey(inv.confirmedAt);
      const bucket = trendMap.get(key) ?? {
        date: key,
        sales: 0,
        maintenance: 0,
        grossProfit: 0,
        expenses: 0,
        profit: 0,
      };
      const payable = toNum(inv.customerPayable);
      let invCogs = 0;
      let invReturnedBase = 0;
      for (const l of inv.lines) {
        const totalQty = toNum(l.qty);
        const retQty = toNum(l.returnedQty);
        const netQty = Math.max(0, totalQty - retQty);
        invCogs += netQty * toNum(l.frozenUnitCost);
        if (retQty > 0 && totalQty > 0) {
          const lineNetBase = Math.max(
            0,
            totalQty * toNum(l.baseUnitPrice) - toNum(l.discountAmount),
          );
          invReturnedBase += lineNetBase * (retQty / totalQty);
        }
        if (netQty > 0) {
          const productKey = l.productId ?? l.descriptionAr;
          const prev = productStats.get(productKey) ?? {
            nameAr: l.descriptionAr,
            revenue: 0,
            qty: 0,
          };
          const unitBase =
            totalQty > 0
              ? Math.max(0, totalQty * toNum(l.baseUnitPrice) - toNum(l.discountAmount)) / totalQty
              : 0;
          prev.revenue = roundMoney(prev.revenue + netQty * unitBase);
          prev.qty += netQty;
          productStats.set(productKey, prev);
        }
      }
      const baseNet = roundMoney(
        Math.max(0, toNum(inv.baseSubtotal) - toNum(inv.discountAmount) - invReturnedBase),
      );

      const invGrossProfit = roundMoney(baseNet - invCogs);
      if (inv.sourceType === 'MAINTENANCE') {
        bucket.maintenance = roundMoney(bucket.maintenance + payable);
        totalMaintenanceRevenue = roundMoney(totalMaintenanceRevenue + payable);
      } else {
        bucket.sales = roundMoney(bucket.sales + payable);
        totalSalesRevenue = roundMoney(totalSalesRevenue + payable);
      }
      bucket.grossProfit = roundMoney(bucket.grossProfit + invGrossProfit);
      bucket.profit = roundMoney(bucket.profit + invGrossProfit);
      totalBaseRevenue = roundMoney(totalBaseRevenue + baseNet);
      totalCogs = roundMoney(totalCogs + invCogs);
      trendMap.set(key, bucket);

      const sellerName = inv.sellerEmployee?.fullName ?? 'غير محدد';
      const seller = sellerStats.get(sellerName) ?? {
        name: sellerName,
        sales: 0,
        commissions: 0,
      };
      seller.sales = roundMoney(seller.sales + payable);
      seller.commissions = roundMoney(seller.commissions + toNum(inv.commissionAmount));
      sellerStats.set(sellerName, seller);
    }

    let totalExpenses = 0;
    const expenseCatMap = new Map<string, number>();
    for (const exp of expenses) {
      const amt = toNum(exp.amount);
      totalExpenses = roundMoney(totalExpenses + amt);
      expenseCatMap.set(exp.categoryAr, roundMoney((expenseCatMap.get(exp.categoryAr) ?? 0) + amt));
      const key = dayKey(exp.expenseDate);
      const bucket = trendMap.get(key);
      if (bucket) {
        bucket.expenses = roundMoney(bucket.expenses + amt);
        bucket.profit = roundMoney(bucket.profit - amt);
      }
    }

    // Accounts Receivable (AR) Aging buckets
    const agingBuckets = [
      { label: '0–30 يوم', amount: 0, count: 0 },
      { label: '31–60 يوم', amount: 0, count: 0 },
      { label: '61–90 يوم', amount: 0, count: 0 },
      { label: '+90 يوم', amount: 0, count: 0 },
    ];
    let customerReceivables = 0;
    for (const debtInv of openDebtInvoices) {
      const rem = toNum(debtInv.remainingAmount);
      customerReceivables = roundMoney(customerReceivables + rem);
      const refDate = debtInv.confirmedAt ?? debtInv.createdAt;
      const ageDays = Math.max(
        0,
        Math.floor((now.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24)),
      );
      const bucketIdx = ageDays <= 30 ? 0 : ageDays <= 60 ? 1 : ageDays <= 90 ? 2 : 3;
      agingBuckets[bucketIdx]!.amount = roundMoney(agingBuckets[bucketIdx]!.amount + rem);
      agingBuckets[bucketIdx]!.count += 1;
    }

    const STATUS_AR: Record<string, string> = {
      DRAFT: 'مسودة',
      RECEIVED: 'تم الاستلام',
      INSPECTING: 'تحت الفحص',
      IN_REPAIR: 'جاري الإصلاح',
      AWAITING_PARTS: 'بانتظار قطع',
      COMPLETED: 'تم التصليح',
      DELIVERED: 'تم التسليم',
      CANCELLED: 'ملغي',
    };

    const FUNNEL_ORDER = [
      'RECEIVED',
      'INSPECTING',
      'IN_REPAIR',
      'AWAITING_PARTS',
      'COMPLETED',
      'DELIVERED',
    ];
    const maintCountByStatus = new Map<string, number>();
    for (const g of maintenanceGroups) {
      maintCountByStatus.set(g.status, g._count.id);
    }

    let inventoryValuation = 0;
    const lowStockItems: Array<{
      id: string;
      internalCode: string;
      nameAr: string;
      availableQty: number;
      minStockAlert: number;
    }> = [];

    for (const p of productsWithBalances) {
      const onHand = p.stockBalances.reduce((s, b) => s + toNum(b.onHandQty), 0);
      const reserved = p.stockBalances.reduce((s, b) => s + toNum(b.reservedQty), 0);
      const availableQty = Math.max(0, onHand - reserved);
      inventoryValuation = roundMoney(inventoryValuation + onHand * toNum(p.movingAvgCost));
      if (availableQty <= toNum(p.minStockAlert)) {
        lowStockItems.push({
          id: p.id,
          internalCode: p.internalCode,
          nameAr: p.nameAr,
          availableQty,
          minStockAlert: toNum(p.minStockAlert),
        });
      }
    }

    const totalRevenue = roundMoney(totalSalesRevenue + totalMaintenanceRevenue);
    const grossProfit = roundMoney(totalBaseRevenue - totalCogs);
    const netOperationalProfit = roundMoney(grossProfit - totalExpenses);
    const averageTransactionValue =
      invoices.length > 0 ? roundMoney(totalRevenue / invoices.length) : 0;
    const grossMarginPct =
      totalBaseRevenue > 0 ? roundMoney((grossProfit / totalBaseRevenue) * 100) : 0;

    return {
      periodDays: safeDays,
      kpis: {
        totalRevenue,
        totalSalesRevenue,
        totalMaintenanceRevenue,
        totalExpenses,
        netOperationalProfit,
        customerReceivables,
        supplierPayables: roundMoney(toNum(supplierDebtAgg._sum.remainingAmount)),
        inventoryValuation,
        invoiceCount: invoices.length,
        lowStockCount: lowStockItems.length,
        averageTransactionValue,
        grossMarginPct,
      },
      dailyTrend: Array.from(trendMap.values()),
      sourceBreakdown: [
        { name: 'مبيعات', value: totalSalesRevenue },
        { name: 'صيانة', value: totalMaintenanceRevenue },
      ].filter((item) => item.value > 0),
      profitWaterfall: [
        { name: 'الإيرادات', value: roundMoney(totalBaseRevenue), fill: '#2563EB' },
        { name: 'تكلفة البضاعة', value: roundMoney(-totalCogs), fill: '#F59E0B' },
        { name: 'المصروفات', value: roundMoney(-totalExpenses), fill: '#DC2626' },
        {
          name: 'صافي الربح',
          value: netOperationalProfit,
          fill: netOperationalProfit >= 0 ? '#10B981' : '#EF4444',
        },
      ],
      arAging: agingBuckets,
      expensesBreakdown: Array.from(expenseCatMap.entries()).map(([name, value]) => ({
        name,
        value,
      })),
      employeePerformance: Array.from(sellerStats.values())
        .sort((a, b) => b.sales - a.sales)
        .slice(0, 6),
      treasuryBreakdown: treasuryAccounts.map((acc) => ({
        code: acc.code,
        name: acc.nameAr,
        balance: roundMoney(toNum(acc.currentBalance)),
      })),
      maintenanceByStatus: FUNNEL_ORDER.map((status) => ({
        status,
        label: STATUS_AR[status] ?? status,
        count: maintCountByStatus.get(status) ?? 0,
      })).filter((g) => g.count > 0),
      topProducts: Array.from(productStats.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 6),
      lowStockItems: lowStockItems.slice(0, 8),
    };
  }

  async getLiveDashboardSummary() {
    const client = this.getClient();
    // L5: Use Africa/Cairo DST-aware midnight instead of server local setHours()
    const startOfDay = getCairoStartOfDayUtc(formatCairoDayKey(new Date()));

    const [todaySales, todayCollections, allOpenMaintenance, treasuryAccounts, openInvoicesDebt] =
      await Promise.all([
        client.salesInvoice.aggregate({
          where: { status: 'CONFIRMED', confirmedAt: { gte: startOfDay } },
          _sum: { customerPayable: true, paidAmount: true },
          _count: { id: true },
        }),
        // M2: True cash collected today includes old credit invoice collections (not only today's invoices)
        client.treasuryTransaction.aggregate({
          where: {
            txType: { in: ['SALE_PAYMENT', 'CUSTOMER_COLLECTION'] },
            createdAt: { gte: startOfDay },
          },
          _sum: { amount: true },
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
      todayCollectedTotal: roundMoney(toNum(todayCollections._sum.amount)),
      customerReceivablesTotal: roundMoney(toNum(openInvoicesDebt._sum.remainingAmount)),
      openMaintenanceCount: allOpenMaintenance,
      treasuryBalances: balances,
    };
  }
}

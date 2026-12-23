/**
 * Modern Store Desktop ERP — Safe Idempotent Bootstrap Seed (Phase 02)
 *
 * STRICT GOVERNANCE (ERP-19 / FR-DAT-01):
 * - Seeds structural defaults ONLY:
 *   1. Shop settings profile (Modern Store / مودرن أستور)
 *   2. Document numbering sequences (PRD, INV, RET, PO, PUR, PRET, ASM, MNT, STK, TRX)
 *   3. Logical locations (المعرض، المخزن الرئيسي، ورشة الصيانة والتجميع)
 *   4. Default Treasury accounts (درج النقدية، فودافون كاش، إنستا باي) with 0 opening balance
 *   5. Equipment & spare-parts category taxonomy derived from visual discovery
 *   6. Bootstrap Owner account (username: "owner", PIN: "1234", mustChangePin: true)
 *
 * - STRICTLY ZERO fabricated stock counts, purchase costs, selling prices, or debts.
 */
import crypto from 'node:crypto';
import { PrismaClient, TreasuryAccountType } from '@prisma/client';

const prisma = new PrismaClient();

function hashBootstrapPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

const DEFAULT_LOCATIONS = [
  { code: 'SHOWROOM', nameAr: 'المعرض', isDefault: true },
  { code: 'WAREHOUSE', nameAr: 'المخزن الرئيسي', isDefault: false },
  { code: 'WORKSHOP', nameAr: 'ورشة الصيانة والتجميع', isDefault: false },
];

const DEFAULT_SEQUENCES = [
  { prefix: 'PRD', padding: 5 },
  { prefix: 'INV', padding: 6 },
  { prefix: 'RET', padding: 6 },
  { prefix: 'PO', padding: 6 },
  { prefix: 'PUR', padding: 6 },
  { prefix: 'PRET', padding: 6 },
  { prefix: 'ASM', padding: 6 },
  { prefix: 'MNT', padding: 6 },
  { prefix: 'STK', padding: 5 },
  { prefix: 'TRX', padding: 7 },
];

const DEFAULT_TREASURY_ACCOUNTS = [
  {
    code: 'CASH_MAIN',
    nameAr: 'درج النقدية الرئيسي',
    accountType: TreasuryAccountType.CASH_DRAWER,
  },
  {
    code: 'VODAFONE_CASH',
    nameAr: 'فودافون كاش',
    accountType: TreasuryAccountType.VODAFONE_CASH,
  },
  { code: 'INSTAPAY', nameAr: 'إنستا باي', accountType: TreasuryAccountType.INSTAPAY },
];

const DEFAULT_CATEGORIES = [
  { code: 'CAT_COMP_READY', nameAr: 'ضواغط هواء جاهزة', nameEn: 'Ready Air Compressors', order: 1 },
  {
    code: 'CAT_COMP_ASM',
    nameAr: 'ضواغط هواء مجمّعة',
    nameEn: 'Assembled Air Compressors',
    order: 2,
  },
  { code: 'CAT_HEADS', nameAr: 'رؤوس ضواغط الهواء', nameEn: 'Compressor Heads', order: 3 },
  { code: 'CAT_MOTORS', nameAr: 'مواتير كهربائية', nameEn: 'Electric Motors', order: 4 },
  { code: 'CAT_TANKS', nameAr: 'خزانات هواء وخزانات فوم', nameEn: 'Air & Foam Tanks', order: 5 },
  {
    code: 'CAT_SPARES_MECH',
    nameAr: 'قطع غيار ميكانيكية للضواغط',
    nameEn: 'Compressor Mechanical Spares',
    order: 6,
  },
  {
    code: 'CAT_VALVES_GAUGES',
    nameAr: 'مفاتيح ضغط وعدادات وصمامات',
    nameEn: 'Pressure Switches, Gauges & Valves',
    order: 7,
  },
  {
    code: 'CAT_BELTS_HOSES',
    nameAr: 'سيور وخراطيم ووصلات',
    nameEn: 'Belts, Hoses & Fittings',
    order: 8,
  },
  {
    code: 'CAT_WASH_EQUIP',
    nameAr: 'طلمبات ومعدات غسيل السيارات',
    nameEn: 'Washer Pumps & Vacuums',
    order: 9,
  },
  {
    code: 'CAT_DETAILING_TOOLS',
    nameAr: 'عدد وأدوات تفصيل السيارات',
    nameEn: 'Detailing & Workshop Tools',
    order: 10,
  },
  {
    code: 'CAT_CHEMICALS',
    nameAr: 'مواد ومستلزمات تنظيف وتلميع',
    nameEn: 'Cleaning Chemicals',
    order: 11,
  },
  {
    code: 'CAT_SERVICES',
    nameAr: 'خدمات الصيانة والتجميع والمصنعية',
    nameEn: 'Maintenance & Labor Services',
    order: 12,
  },
];

async function runSeed(): Promise<void> {
  // 1. Runtime metadata
  await prisma.systemRuntimeMeta.upsert({
    where: { key: 'bootstrap_status' },
    update: { schemaVersion: '0.2.0-phase02' },
    create: {
      key: 'bootstrap_status',
      value: 'seeded_structural_defaults_only',
      schemaVersion: '0.2.0-phase02',
    },
  });

  // 2. Shop settings (if none exists yet)
  const settingsCount = await prisma.shopSettings.count();
  if (settingsCount === 0) {
    await prisma.shopSettings.create({
      data: {
        shopNameAr: 'مودرن أستور',
        shopSubtitleAr: 'معدات ومستلزمات مغاسل السيارات وضواغط الهواء',
        shopNameEn: 'MODERN STORE',
        maintenanceTermsAr:
          'المحل غير مسؤول عن الأجهزة التي لم تُستلم بعد مرور 30 يوماً من إبلاغ العميل بانتهاء الصيانة.',
        currency: 'EGP',
        timezone: 'Africa/Cairo',
        thermalWidthMm: 80,
        backupRetentionDays: 30,
        dailyBackupEnabled: true,
        autoLockMinutes: 15,
      },
    });
  }

  // 3. Document sequences
  for (const seq of DEFAULT_SEQUENCES) {
    await prisma.documentSequence.upsert({
      where: { prefix: seq.prefix },
      update: {},
      create: { prefix: seq.prefix, lastValue: 0, padding: seq.padding },
    });
  }

  // 4. Logical locations
  for (const loc of DEFAULT_LOCATIONS) {
    await prisma.location.upsert({
      where: { code: loc.code },
      update: {},
      create: loc,
    });
  }

  // 5. Default Treasury accounts (0 opening balance — merchant sets actual balance in First-Run Setup)
  for (const acc of DEFAULT_TREASURY_ACCOUNTS) {
    await prisma.treasuryAccount.upsert({
      where: { code: acc.code },
      update: {},
      create: {
        code: acc.code,
        nameAr: acc.nameAr,
        accountType: acc.accountType,
        openingBalance: 0,
        currentBalance: 0,
      },
    });
  }

  // 6. Category taxonomy (no invented products/stock/prices)
  for (const cat of DEFAULT_CATEGORIES) {
    await prisma.category.upsert({
      where: { code: cat.code },
      update: {},
      create: {
        code: cat.code,
        nameAr: cat.nameAr,
        nameEn: cat.nameEn,
        sortOrder: cat.order,
      },
    });
  }

  // 7. Bootstrap OWNER account (PIN 1234 — forced change on first login!)
  const existingOwner = await prisma.userAccount.findUnique({ where: { username: 'owner' } });
  if (!existingOwner) {
    const ownerEmployee = await prisma.employee.create({
      data: {
        fullName: 'صاحب المحل',
        jobTitleAr: 'إدارة عليا',
        commissionRatePct: 0,
        isActive: true,
      },
    });

    await prisma.userAccount.create({
      data: {
        employeeId: ownerEmployee.id,
        username: 'owner',
        displayNameAr: 'صاحب المحل',
        role: 'OWNER',
        pinHash: hashBootstrapPin('1234'),
        mustChangePin: true,
        isActive: true,
      },
    });
  }

  console.info('[seed] Structural defaults ready (zero invented stock/prices).');
}

runSeed()
  .catch((error) => {
    console.error('[seed] Failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

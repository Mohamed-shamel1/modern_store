import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createSettingsRouter } from './settings.route.js';
import { SessionStore } from '../services/identity.repository.js';
import type { PrismaSettingsAndReportsRepository } from '../services/reports.repository.js';

function createTestApp(repoOverrides?: Partial<PrismaSettingsAndReportsRepository>) {
  const sessions = new SessionStore();
  const ownerToken = sessions.create({
    userId: 'u-owner',
    employeeId: 'e-owner',
    username: 'owner',
    displayNameAr: 'صاحب المحل',
    role: 'OWNER',
    mustChangePin: false,
  }).token;
  const staffToken = sessions.create({
    userId: 'u-staff',
    employeeId: 'e-staff',
    username: 'staff',
    displayNameAr: 'موظف',
    role: 'STAFF',
    mustChangePin: false,
  }).token;

  const defaultSettings = {
    shopNameAr: 'مودرن أستور',
    shopSubtitleAr: 'معدات ومستلزمات مغاسل السيارات وضواغط الهواء',
    shopNameEn: 'Modern Store',
    addressAr: 'القاهرة',
    phonePrimary: '01000000000',
    phoneSecondary: null,
    receiptFooterAr: 'شكراً لتعاملكم معنا',
    maintenanceTermsAr: 'المحل غير مسؤول عن الأجهزة بعد 30 يوماً.',
    thermalPrinterName: 'XP-80C',
    thermalWidthMm: 80,
    backupDirectory: null,
    backupRetentionDays: 30,
    dailyBackupEnabled: true,
    autoLockMinutes: 15,
  };

  const repo = {
    getShopSettings: vi.fn().mockResolvedValue(defaultSettings),
    updateShopSettings: vi.fn().mockImplementation(async (input) => ({
      ...defaultSettings,
      ...input,
    })),
    getLiveDashboardSummary: vi.fn().mockResolvedValue({
      todayInvoiceCount: 3,
      todaySalesTotal: 5200,
      todayCollectedTotal: 4000,
      customerReceivablesTotal: 1200,
      openMaintenanceCount: 2,
      treasuryBalances: { CASH_MAIN: 4000, VODAFONE_CASH: 500, INSTAPAY: 0 },
    }),
    ...repoOverrides,
  } as unknown as PrismaSettingsAndReportsRepository;

  const app = express();
  app.use(express.json());
  app.use('/api/v1/settings', createSettingsRouter(repo, sessions));

  return { app, ownerToken, staffToken, repo };
}

describe('Settings & Dashboard Summary API (OD-03 / OD-05 / OD-07)', () => {
  it('blocks unauthenticated requests (401)', async () => {
    const { app } = createTestApp();
    await request(app).get('/api/v1/settings').expect(401);
    await request(app).get('/api/v1/settings/dashboard-summary').expect(401);
  });

  it('allows STAFF to read dashboard summary but blocks STAFF from shop settings (403)', async () => {
    const { app, staffToken } = createTestApp();

    const summaryRes = await request(app)
      .get('/api/v1/settings/dashboard-summary')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(summaryRes.body.summary.openMaintenanceCount).toBe(2);

    await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ shopNameAr: 'محاولة غير مصرح بها' })
      .expect(403);
  });

  it('allows OWNER to read and update shop settings with validation', async () => {
    const { app, ownerToken } = createTestApp();

    const getRes = await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(getRes.body.settings.shopNameAr).toBe('مودرن أستور');

    const putRes = await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ shopNameAr: 'مودرن أستور للمعدات', thermalWidthMm: 80, backupRetentionDays: 30 })
      .expect(200);
    expect(putRes.body.settings.shopNameAr).toBe('مودرن أستور للمعدات');

    // Invalid thermal printer width rejected
    await request(app)
      .put('/api/v1/settings')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ thermalWidthMm: 20 })
      .expect(400);
  });
});

import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import * as dbService from '../services/database.service.js';
import { SessionStore } from '../services/identity.repository.js';
import { calculateOperationalProfit } from './reports.route.js';

describe('Phase 11 Stocktake Stale Guard, Operational Profit & Offline ExcelJS Export', () => {
  it('computes operational profit accurately without double-counting unsold purchases', () => {
    const profit = calculateOperationalProfit({
      netBaseRevenue: 10000,
      cogsFrozenIssueCost: 6500,
      operatingExpenses: 1000,
    });
    expect(profit.grossProfit).toBe(3500);
    expect(profit.netOperationalProfit).toBe(2500);
  });

  it('blocks STAFF (403), rejects stale stocktake counts (409), and exports real offline XLSX', async () => {
    const sessions = new SessionStore();
    const ownerToken = sessions.create({
      userId: 'u-o',
      employeeId: 'e-o',
      username: 'owner',
      displayNameAr: 'صاحب المحل',
      role: 'OWNER',
      mustChangePin: false,
    }).token;
    const staffToken = sessions.create({
      userId: 'u-s',
      employeeId: 'e-s',
      username: 'staff',
      displayNameAr: 'موظف',
      role: 'STAFF',
      mustChangePin: false,
    }).token;

    const app = createApp({ sessions });

    await request(app)
      .post('/api/v1/reports/operational-profit')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ netBaseRevenue: 100, cogsFrozenIssueCost: 50, operatingExpenses: 10 })
      .expect(403);

    // Intervening movement occurred after snapshot -> MUST return 409!
    await request(app)
      .post('/api/v1/reports/stocktake/approve')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        productNameAr: 'خزان 200 لتر',
        expectedQty: 5,
        countedQty: 4,
        snapshotLastMovementAt: '2026-12-22T10:00:00.000Z',
        currentLastMovementAt: '2026-12-22T11:30:00.000Z',
        reasonAr: 'عجز جرد',
      })
      .expect(409);

    // N1 + L2: Strict deterministic test — returns 503 when DB is unavailable (never fake 200)
    const nullSpy = vi.spyOn(dbService, 'getPrismaClient').mockReturnValueOnce(null);
    await request(app)
      .post('/api/v1/reports/stocktake/approve')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        productNameAr: 'خزان 200 لتر',
        expectedQty: 5,
        countedQty: 4,
        snapshotLastMovementAt: '2026-12-22T10:00:00.000Z',
        currentLastMovementAt: '2026-12-22T10:00:00.000Z',
        reasonAr: 'عجز جرد',
      })
      .expect(503);
    nullSpy.mockRestore();

    // N1 + L2: Strict deterministic test — returns 400 PRODUCT_ID_REQUIRED when DB is connected and productId is missing
    const stubSpy = vi
      .spyOn(dbService, 'getPrismaClient')
      .mockReturnValueOnce({} as ReturnType<typeof dbService.getPrismaClient>);
    const missingIdRes = await request(app)
      .post('/api/v1/reports/stocktake/approve')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        productNameAr: 'خزان 200 لتر',
        expectedQty: 5,
        countedQty: 4,
        snapshotLastMovementAt: '2026-12-22T10:00:00.000Z',
        currentLastMovementAt: '2026-12-22T10:00:00.000Z',
        reasonAr: 'عجز جرد',
      })
      .expect(400);
    expect(missingIdRes.body.code).toBe('PRODUCT_ID_REQUIRED');
    stubSpy.mockRestore();

    // Offline ExcelJS export returns valid XLSX ZIP buffer (starts with "PK")
    const xlsxRes = await request(app)
      .get('/api/v1/reports/export-template-xlsx')
      .set('Authorization', `Bearer ${ownerToken}`)
      .responseType('blob')
      .expect(200);

    const buf = xlsxRes.body as Buffer;
    expect(buf.length).toBeGreaterThan(1000);
    expect(buf.subarray(0, 2).toString('ascii')).toBe('PK');
  });
});

import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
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

    // Matching snapshot without productId: returns 400 PRODUCT_ID_REQUIRED when DB is connected (L2),
    // or 200 persisted:false in pure DB-less unit test environments (e.g., CI).
    const approved = await request(app)
      .post('/api/v1/reports/stocktake/approve')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        productNameAr: 'خزان 200 لتر',
        expectedQty: 5,
        countedQty: 4,
        snapshotLastMovementAt: '2026-12-22T10:00:00.000Z',
        currentLastMovementAt: '2026-12-22T10:00:00.000Z',
        reasonAr: 'عجز جرد',
      });
    if (approved.status === 200) {
      expect(approved.body.varianceQty).toBe(-1);
    } else {
      expect(approved.status).toBe(400);
      expect(approved.body.code).toBe('PRODUCT_ID_REQUIRED');
    }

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

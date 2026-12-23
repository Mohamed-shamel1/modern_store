import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { SessionStore } from '../services/identity.repository.js';
import { createMemoryInventoryStore } from './inventory.route.js';

describe('Phase 05 Inventory & Purchase Receipt Idempotency API', () => {
  it('posts purchase receipt exactly once on retry and updates MWA cost', async () => {
    const inventoryStore = createMemoryInventoryStore([
      {
        productId: 'prd-motor',
        productNameAr: 'موتور كهربائي 3 حصان',
        locationCode: 'WAREHOUSE',
        onHandQty: 10,
        reservedQty: 0,
        mwaCost: 1000,
      },
    ]);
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

    const app = createApp({ inventoryStore, sessions });

    // STAFF blocked from purchase confirmation and movements ledger
    await request(app)
      .get('/api/v1/inventory/movements')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    const payload = {
      idempotencyKey: 'PUR-KEY-001',
      supplierName: 'مورد المعدات',
      locationCode: 'WAREHOUSE',
      landedCostAmount: 0,
      paidAmount: 4000,
      lines: [{ productId: 'prd-motor', qty: 10, unitCost: 1400 }],
    };

    const first = await request(app)
      .post('/api/v1/inventory/purchases/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send(payload)
      .expect(201);
    expect(first.body.receipt.replayed).toBe(false);
    expect(first.body.receipt.remainingAmount).toBe(10000);

    // Retry with SAME idempotency key — must NOT double stock!
    const retry = await request(app)
      .post('/api/v1/inventory/purchases/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send(payload)
      .expect(200);
    expect(retry.body.receipt.replayed).toBe(true);

    const balances = await request(app)
      .get('/api/v1/inventory/balances')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(balances.body.balances[0].onHandQty).toBe(20);
    expect(balances.body.balances[0].mwaCost).toBe(1200);

    // STAFF sees availability but NOT mwaCost
    const staffBalances = await request(app)
      .get('/api/v1/inventory/balances')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(staffBalances.body.balances[0].mwaCost).toBeNull();
  });
});

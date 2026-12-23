import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { SessionStore } from '../services/identity.repository.js';
import { createMemoryTreasuryStore } from './treasury.route.js';

describe('Phase 10 Treasury, Cash Shift Separation & Expenses (FR-FIN-02)', () => {
  it('separates Vodafone Cash / InstaPay from physical drawer and requires variance reason', async () => {
    const treasuryStore = createMemoryTreasuryStore();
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

    const app = createApp({ treasuryStore, sessions });

    // STAFF blocked from treasury (OD-03)
    await request(app)
      .get('/api/v1/treasury/balances')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    await request(app)
      .post('/api/v1/treasury/shifts/open')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ openingCash: 1000 })
      .expect(201);

    // Cash collection increases drawer expectedCash
    await request(app)
      .post('/api/v1/treasury/collections')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ accountCode: 'CASH_MAIN', amount: 500, descriptionAr: 'تحصيل نقدي' })
      .expect(201);

    // Vodafone Cash MUST NOT mix into physical drawer expectedCash!
    await request(app)
      .post('/api/v1/treasury/collections')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ accountCode: 'VODAFONE_CASH', amount: 800, descriptionAr: 'تحويل فودافون كاش' })
      .expect(201);

    // Expense from cash drawer: 1500 - 200 = 1300 expected
    await request(app)
      .post('/api/v1/treasury/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ accountCode: 'CASH_MAIN', amount: 200, descriptionAr: 'كهرباء المحل' })
      .expect(201);

    // Closing with variance (-50) WITHOUT reason must fail
    await request(app)
      .post('/api/v1/treasury/shifts/close')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ countedCash: 1250 })
      .expect(400);

    // Closing WITH reason succeeds and records exact variance
    const closed = await request(app)
      .post('/api/v1/treasury/shifts/close')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ countedCash: 1250, varianceReason: 'عجز فكة بالدرج' })
      .expect(200);

    expect(closed.body.shift.expectedCash).toBe(1300);
    expect(closed.body.shift.varianceCash).toBe(-50);
    expect(treasuryStore.getBalances().VODAFONE_CASH).toBe(800);
  });
});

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

    // M5: Legacy unlinked collection endpoint must return 410 GONE
    await request(app)
      .post('/api/v1/treasury/collections')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ accountCode: 'CASH_MAIN', amount: 500, descriptionAr: 'تحصيل نقدي' })
      .expect(410);

    // M3: Expense without a valid categoryAr from EXPENSE_CATEGORIES must fail (400)
    await request(app)
      .post('/api/v1/treasury/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ accountCode: 'CASH_MAIN', amount: 200, descriptionAr: 'كهرباء المحل' })
      .expect(400);

    await request(app)
      .post('/api/v1/treasury/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        accountCode: 'CASH_MAIN',
        amount: 200,
        descriptionAr: 'كهرباء المحل',
        categoryAr: 'تصنيف عشوائي غير مسموح',
      })
      .expect(400);

    // Valid expense from cash drawer: 1000 - 200 = 800 expected
    await request(app)
      .post('/api/v1/treasury/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        accountCode: 'CASH_MAIN',
        amount: 200,
        descriptionAr: 'كهرباء المحل',
        categoryAr: 'كهرباء ومياه',
      })
      .expect(201);

    // Vodafone Cash expense MUST NOT mix into physical drawer expectedCash!
    await request(app)
      .post('/api/v1/treasury/expenses')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        accountCode: 'VODAFONE_CASH',
        amount: 300,
        descriptionAr: 'مواصلات وشحن',
        categoryAr: 'مواصلات ونقل',
      })
      .expect(201);

    // Closing with variance (-50) WITHOUT reason must fail
    await request(app)
      .post('/api/v1/treasury/shifts/close')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ countedCash: 750 })
      .expect(400);

    // Closing WITH reason succeeds and records exact variance
    const closed = await request(app)
      .post('/api/v1/treasury/shifts/close')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ countedCash: 750, varianceReason: 'عجز فكة بالدرج' })
      .expect(200);

    expect(closed.body.shift.expectedCash).toBe(800);
    expect(closed.body.shift.varianceCash).toBe(-50);
    expect(treasuryStore.getBalances().VODAFONE_CASH).toBe(-300);
  });
});

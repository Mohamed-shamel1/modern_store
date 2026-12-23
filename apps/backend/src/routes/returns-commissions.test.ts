import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { SessionStore } from '../services/identity.repository.js';
import {
  calculateEligibleCommissionOnCollection,
  calculatePartialReturnReversal,
  InvalidReturnQuantityError,
} from '../utils/returns-commissions-math.js';

describe('Phase 09 Sales Returns & OD-04 Commission Rules', () => {
  it('reverses 50% of (1,000 + 2% = 1,020) as (500 base + 10 commission = 510 total)', () => {
    const rev = calculatePartialReturnReversal({
      soldQty: 2,
      alreadyReturnedQty: 0,
      returnQty: 1,
      originalNetBaseTotal: 1000,
      originalAllocatedSurcharge: 20,
      originalCustomerLineTotal: 1020,
    });
    expect(rev.reversedBaseAmt).toBe(500);
    expect(rev.reversedCommissionAmt).toBe(10);
    expect(rev.refundCustomerAmt).toBe(510);
    expect(rev.newReturnedQty).toBe(1);
  });

  it('rejects returning more than net sold quantity', () => {
    expect(() =>
      calculatePartialReturnReversal({
        soldQty: 2,
        alreadyReturnedQty: 1,
        returnQty: 2,
        originalNetBaseTotal: 1000,
        originalAllocatedSurcharge: 20,
        originalCustomerLineTotal: 1020,
      }),
    ).toThrowError(InvalidReturnQuantityError);
  });

  it('unlocks credit-sale commission proportionally upon collection (OD-04)', () => {
    expect(
      calculateEligibleCommissionOnCollection({
        customerPayable: 1020,
        totalCollected: 0,
        netAccruedCommission: 20,
      }),
    ).toEqual({ eligibleAmount: 0, status: 'PENDING_COLLECTION' });

    expect(
      calculateEligibleCommissionOnCollection({
        customerPayable: 1020,
        totalCollected: 510,
        netAccruedCommission: 20,
      }),
    ).toEqual({ eligibleAmount: 10, status: 'ELIGIBLE_PAYABLE' });
  });

  it('blocks STAFF from confirming final sales returns (403) and routes damaged items to quarantine', async () => {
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

    const body = {
      originalInvoiceCode: 'INV-000001',
      soldQty: 2,
      alreadyReturnedQty: 0,
      returnQty: 1,
      condition: 'DAMAGED_QUARANTINE',
      originalNetBaseTotal: 1000,
      originalAllocatedSurcharge: 20,
      originalCustomerLineTotal: 1020,
      reasonAr: 'كسر أثناء الاستخدام',
    };

    await request(app)
      .post('/api/v1/returns/confirm')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(body)
      .expect(403);

    const ownerRes = await request(app)
      .post('/api/v1/returns/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send(body)
      .expect(201);

    expect(ownerRes.body.stockDestination).toBe('DAMAGED_QUARANTINE');
    expect(ownerRes.body.reversal.refundCustomerAmt).toBe(510);
  });
});

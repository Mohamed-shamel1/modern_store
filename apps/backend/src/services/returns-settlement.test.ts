import { describe, expect, it } from 'vitest';
import { calculateReturnSettlement } from './returns.repository.js';

describe('calculateReturnSettlement (R1 — prevent double refund on partial payments)', () => {
  it('reduces debt first and refunds ZERO cash when refund <= remaining debt (1,000 inv, paid 200, rem 800, return 300)', () => {
    const res = calculateReturnSettlement({
      refundCustomerAmt: 300,
      currentPaid: 200,
      currentRemaining: 800,
    });
    expect(res.debtReduction).toBe(300);
    expect(res.cashRefundAmount).toBe(0);
    expect(res.nextRemaining).toBe(500);
    expect(res.nextPaid).toBe(200);
  });

  it('nets remaining debt and refunds only the excess in cash when refund > remaining debt', () => {
    const res = calculateReturnSettlement({
      refundCustomerAmt: 600,
      currentPaid: 700,
      currentRemaining: 300,
    });
    expect(res.debtReduction).toBe(300);
    expect(res.cashRefundAmount).toBe(300);
    expect(res.nextRemaining).toBe(0);
    expect(res.nextPaid).toBe(400);
  });

  it('refunds full cash and reduces paidAmount on a fully paid invoice', () => {
    const res = calculateReturnSettlement({
      refundCustomerAmt: 1000,
      currentPaid: 1000,
      currentRemaining: 0,
    });
    expect(res.debtReduction).toBe(0);
    expect(res.cashRefundAmount).toBe(1000);
    expect(res.nextRemaining).toBe(0);
    expect(res.nextPaid).toBe(0);
  });

  it('refunds zero cash on a completely unpaid credit invoice', () => {
    const res = calculateReturnSettlement({
      refundCustomerAmt: 400,
      currentPaid: 0,
      currentRemaining: 1000,
    });
    expect(res.debtReduction).toBe(400);
    expect(res.cashRefundAmount).toBe(0);
    expect(res.nextRemaining).toBe(600);
    expect(res.nextPaid).toBe(0);
  });
});

import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { SessionStore } from '../services/identity.repository.js';
import { createMemorySalesStore } from './sales.route.js';

describe('Phase 06 Sales API: Credit Phone Rule, Immutability & Commission Confidentiality', () => {
  it('enforces phone on credit, blocks deleting confirmed invoices, and hides commission from STAFF', async () => {
    const salesStore = createMemorySalesStore();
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

    const app = createApp({ salesStore, sessions });

    // Credit sale without phone MUST be rejected (OD-02)
    await request(app)
      .post('/api/v1/sales/invoices')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        customerName: 'عميل آجل',
        paymentMethod: 'CREDIT',
        paidAmount: 0,
        confirmNow: true,
        lines: [{ id: '1', descriptionAr: 'كمبروسر', qty: 1, baseUnitPrice: 1000 }],
      })
      .expect(400);

    // Valid confirmed sale with 2% seller commission
    const created = await request(app)
      .post('/api/v1/sales/invoices')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        idempotencyKey: 'SALE-IDEM-1',
        customerName: 'أحمد محمود',
        customerPhone: '01012345678',
        paymentMethod: 'CASH',
        paidAmount: 1020,
        sellerCommissionRatePct: 2,
        confirmNow: true,
        lines: [{ id: '1', descriptionAr: 'كمبروسر', qty: 1, baseUnitPrice: 1000 }],
      })
      .expect(201);

    expect(created.body.invoice.totals.customerPayable).toBe(1020);
    // STAFF must NEVER see commissionAmount
    expect(created.body.invoice.totals.commissionAmount).toBeUndefined();
    expect(created.body.invoice.customerReceiptText).not.toContain('عمولة');

    // Confirmed invoice CANNOT be deleted (ERP-24)
    await request(app)
      .delete(`/api/v1/sales/invoices/${created.body.invoice.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(409);

    // Draft CAN be deleted
    const draft = await request(app)
      .post('/api/v1/sales/invoices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        customerName: 'مسودة عميل',
        confirmNow: false,
        lines: [{ id: '1', descriptionAr: 'سير', qty: 1, baseUnitPrice: 50 }],
      })
      .expect(201);

    await request(app)
      .delete(`/api/v1/sales/invoices/${draft.body.invoice.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
  });
});

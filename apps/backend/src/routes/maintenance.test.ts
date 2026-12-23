import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { SessionStore } from '../services/identity.repository.js';
import { createMemoryMaintenanceStore } from './maintenance.route.js';

describe('Phase 08 Maintenance Intake, Physical Tag & ERP-29 Part Usage Rules', () => {
  it('enforces phone on intake, hides phone on physical tag, and never double-deducts parts on invoice', async () => {
    const maintenanceStore = createMemoryMaintenanceStore([
      { productId: 'gasket-set', nameAr: 'طقم جوانات', onHandQty: 10, mwaCost: 100 },
    ]);
    const sessions = new SessionStore();
    const staffToken = sessions.create({
      userId: 'u-s',
      employeeId: 'e-s',
      username: 'staff',
      displayNameAr: 'فني الورشة',
      role: 'STAFF',
      mustChangePin: false,
    }).token;

    const app = createApp({ maintenanceStore, sessions });

    // Reject intake without phone (OD-02)
    await request(app)
      .post('/api/v1/maintenance/orders')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        customerName: 'سيد حسن',
        deviceTypeAr: 'كمبروسر هواء',
        reportedDefectAr: 'تسريب هواء',
      })
      .expect(400);

    // Valid intake
    const intake = await request(app)
      .post('/api/v1/maintenance/orders')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        customerName: 'سيد حسن',
        customerPhone: '01099887766',
        deviceTypeAr: 'كمبروسر هواء',
        deviceBrandModel: 'ALFA 50L',
        reportedDefectAr: 'تسريب هواء',
      })
      .expect(201);

    const orderId = intake.body.order.id as string;
    const tagText = intake.body.order.deviceTagText as string;
    expect(tagText).toContain('MNT-000001');
    expect(tagText).toContain('سيد حسن');
    // Phone MUST NOT appear on physical workshop tag (FR-MNT-02)
    expect(tagText).not.toContain('01099887766');

    // Issue 2 gasket sets when ACTUALLY used in workshop: 10 -> 8
    await request(app)
      .post(`/api/v1/maintenance/orders/${orderId}/issue-part`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        idempotencyKey: 'MNT-PART-1',
        productId: 'gasket-set',
        nameAr: 'طقم جوانات',
        qty: 2,
        chargedUnitPrice: 180,
      })
      .expect(201);
    expect(maintenanceStore.getPartStock('gasket-set')?.onHandQty).toBe(8);

    // Generate maintenance invoice — MUST NOT deduct stock a second time (ERP-29)!
    const inv = await request(app)
      .post(`/api/v1/maintenance/orders/${orderId}/generate-invoice`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ laborCharge: 250, laborDescriptionAr: 'فك وتركيب وصيانة رأس كمبروسر' })
      .expect(200);

    expect(inv.body.invoice.stockDeductionsOnInvoice).toBe(0);
    expect(inv.body.invoice.totalPayable).toBe(610); // (2 * 180) + 250
    expect(inv.body.invoice.usedParts[0].frozenUnitCost).toBeUndefined();
    expect(maintenanceStore.getPartStock('gasket-set')?.onHandQty).toBe(8);
  });
});

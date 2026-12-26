import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { createMemoryAssemblyStore } from './assembly.route.js';
import { createMemoryInventoryStore } from './inventory.route.js';
import { createMemoryMaintenanceStore } from './maintenance.route.js';
import { createMemorySalesStore } from './sales.route.js';
import { createMemoryTreasuryStore } from './treasury.route.js';
import { SessionStore } from '../services/identity.repository.js';

function createRoleSessions() {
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
    displayNameAr: 'موظف تشغيل',
    role: 'STAFF',
    mustChangePin: false,
  }).token;
  return { sessions, ownerToken, staffToken };
}

describe('Comprehensive Worst-Case Scenario Suite (All ERP Invariants)', () => {
  it('blocks STAFF (403) from all sensitive OWNER-only endpoints (OD-03)', async () => {
    const { sessions, staffToken } = createRoleSessions();
    const app = createApp({
      sessions,
      inventoryStore: createMemoryInventoryStore(),
      salesStore: createMemorySalesStore(),
      assemblyStore: createMemoryAssemblyStore(),
      maintenanceStore: createMemoryMaintenanceStore(),
      treasuryStore: createMemoryTreasuryStore(),
    });

    await request(app)
      .get('/api/v1/inventory/purchases')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    await request(app)
      .get('/api/v1/inventory/suppliers')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    await request(app)
      .get('/api/v1/inventory/movements')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    await request(app)
      .get('/api/v1/treasury/balances')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    await request(app)
      .post('/api/v1/returns/confirm')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({})
      .expect(403);
    await request(app)
      .get('/api/v1/reports/live-profit')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    await request(app)
      .get('/api/v1/reports/dashboard-analytics?days=30')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);
    await request(app)
      .post('/api/v1/settings/backup-now')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ passphrase: 'secretpassword' })
      .expect(403);
    await request(app)
      .post('/api/v1/settings/restore-backup')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ filePath: 'C:/missing.msebkp', passphrase: 'secretpassword' })
      .expect(403);
  });

  it('prevents partial component deduction when an assembly lacks one component (ERP-21)', async () => {
    const { sessions, ownerToken } = createRoleSessions();
    const assemblyStore = createMemoryAssemblyStore([
      {
        productId: 'motor-3hp',
        nameAr: 'موتور 3 حصان',
        onHandQty: 5,
        reservedQty: 0,
        mwaCost: 2000,
      },
      {
        productId: 'tank-200l',
        nameAr: 'خزان 200 لتر',
        onHandQty: 0,
        reservedQty: 0,
        mwaCost: 3500,
      },
    ]);
    const app = createApp({ sessions, assemblyStore });

    await request(app)
      .post('/api/v1/assembly/orders/complete')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        idempotencyKey: 'asm-fail-1',
        finishedProductId: 'comp-200l',
        finishedProductNameAr: 'كمبروسر مودرن 200 لتر',
        outputQty: 1,
        laborCostAmount: 500,
        components: [
          { productId: 'motor-3hp', productNameAr: 'موتور 3 حصان', actualQty: 1 },
          { productId: 'tank-200l', productNameAr: 'خزان 200 لتر', actualQty: 1 },
        ],
      })
      .expect(409);

    // Crucial invariant: motor stock MUST remain untouched (5, NOT 4!)
    expect(assemblyStore.getStock('motor-3hp')?.onHandQty).toBe(5);
    expect(assemblyStore.getStock('comp-200l')).toBeNull();
  });

  it('validates maintenance status updates and rejects invalid status names', async () => {
    const { sessions, staffToken } = createRoleSessions();
    const maintenanceStore = createMemoryMaintenanceStore([
      { productId: 'belt-a42', nameAr: 'سير كمبروسر A42', onHandQty: 3, mwaCost: 40 },
    ]);
    const app = createApp({ sessions, maintenanceStore });

    const created = await request(app)
      .post('/api/v1/maintenance/orders')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        customerName: 'كريم سعيد',
        customerPhone: '01099887766',
        deviceTypeAr: 'كمبروسر هواء',
        reportedDefectAr: 'تسريب هواء',
      })
      .expect(201);

    const orderId = created.body.order.id as string;

    // Invalid status rejected
    await request(app)
      .patch(`/api/v1/maintenance/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'UNKNOWN_STATUS' })
      .expect(400);

    // Valid transition to COMPLETED
    const updated = await request(app)
      .patch(`/api/v1/maintenance/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'COMPLETED' })
      .expect(200);
    expect(updated.body.order.status).toBe('COMPLETED');
  });

  it('rejects missing backup file and weak passphrase on restore-backup (FR-BKP-02)', async () => {
    const { sessions, ownerToken } = createRoleSessions();
    const app = createApp({ sessions });

    await request(app)
      .post('/api/v1/settings/restore-backup')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ filePath: 'C:/does-not-exist.msebkp', passphrase: '123' })
      .expect(400);

    await request(app)
      .post('/api/v1/settings/restore-backup')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ filePath: 'C:/does-not-exist-modern-store.msebkp', passphrase: 'strong-passphrase' })
      .expect(404);
  });

  it('rejects sales return exceeding net returnable quantity (ERP-23)', async () => {
    const { sessions, ownerToken } = createRoleSessions();
    const app = createApp({ sessions });

    await request(app)
      .post('/api/v1/returns/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        originalInvoiceCode: 'INV-000010',
        soldQty: 2,
        alreadyReturnedQty: 1,
        returnQty: 2, // exceeds remaining 1!
        condition: 'SALEABLE',
        originalNetBaseTotal: 1000,
        originalAllocatedSurcharge: 20,
        originalCustomerLineTotal: 1020,
        reasonAr: 'مرتجع زائد عن المسموح',
      })
      .expect(409);
  });
});

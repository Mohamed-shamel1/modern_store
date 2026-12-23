import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { SessionStore } from '../services/identity.repository.js';
import { createMemoryAssemblyStore } from './assembly.route.js';

describe('Phase 07 Assembly Order & BOM Invariant (ERP-21)', () => {
  it('follows PRD example: 10 motors -> assemble 1 compressor -> 9 motors & 1 compressor -> sell -> 9 motors & 0 compressors', async () => {
    const assemblyStore = createMemoryAssemblyStore([
      {
        productId: 'motor-3hp',
        nameAr: 'موتور كهربائي 3 حصان',
        onHandQty: 10,
        reservedQty: 0,
        mwaCost: 2000,
      },
      {
        productId: 'tank-200l',
        nameAr: 'خزان هواء 200 لتر',
        onHandQty: 5,
        reservedQty: 0,
        mwaCost: 3500,
      },
    ]);
    const sessions = new SessionStore();
    const staffToken = sessions.create({
      userId: 'u-staff',
      employeeId: 'e-staff',
      username: 'staff',
      displayNameAr: 'فني تشغيل',
      role: 'STAFF',
      mustChangePin: false,
    }).token;

    const app = createApp({ assemblyStore, sessions });

    const payload = {
      idempotencyKey: 'ASM-KEY-001',
      finishedProductId: 'comp-modern-200l',
      finishedProductNameAr: 'كمبروسر مودرن 200 لتر مجمّع',
      outputQty: 1,
      laborCostAmount: 500,
      components: [
        { productId: 'motor-3hp', productNameAr: 'موتور كهربائي 3 حصان', actualQty: 1 },
        { productId: 'tank-200l', productNameAr: 'خزان هواء 200 لتر', actualQty: 1 },
      ],
    };

    const completed = await request(app)
      .post('/api/v1/assembly/orders/complete')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(payload)
      .expect(201);

    expect(completed.body.order.unitOutputCost).toBe(6000); // 2000 + 3500 + 500
    expect(assemblyStore.getStock('motor-3hp')?.onHandQty).toBe(9);
    expect(assemblyStore.getStock('tank-200l')?.onHandQty).toBe(4);
    expect(assemblyStore.getStock('comp-modern-200l')?.onHandQty).toBe(1);

    // Repeated completion click MUST be idempotent (no second deduction!)
    const replay = await request(app)
      .post('/api/v1/assembly/orders/complete')
      .set('Authorization', `Bearer ${staffToken}`)
      .send(payload)
      .expect(200);
    expect(replay.body.replayed).toBe(true);
    expect(assemblyStore.getStock('motor-3hp')?.onHandQty).toBe(9);

    // Selling finished compressor deducts ONLY finished SKU — motors stay 9!
    assemblyStore.sellFinishedSkuOnly('comp-modern-200l', 1);
    expect(assemblyStore.getStock('comp-modern-200l')?.onHandQty).toBe(0);
    expect(assemblyStore.getStock('motor-3hp')?.onHandQty).toBe(9);
    expect(assemblyStore.getStock('tank-200l')?.onHandQty).toBe(4);
  });

  it('aborts atomically without partial deduction when any component lacks stock', async () => {
    const assemblyStore = createMemoryAssemblyStore([
      { productId: 'motor-3hp', nameAr: 'موتور', onHandQty: 5, reservedQty: 0, mwaCost: 2000 },
      { productId: 'tank-200l', nameAr: 'خزان', onHandQty: 0, reservedQty: 0, mwaCost: 3500 },
    ]);
    const sessions = new SessionStore();
    const token = sessions.create({
      userId: 'u-1',
      employeeId: 'e-1',
      username: 'owner',
      displayNameAr: 'صاحب المحل',
      role: 'OWNER',
      mustChangePin: false,
    }).token;
    const app = createApp({ assemblyStore, sessions });

    await request(app)
      .post('/api/v1/assembly/orders/complete')
      .set('Authorization', `Bearer ${token}`)
      .send({
        idempotencyKey: 'ASM-FAIL-1',
        finishedProductId: 'comp-200l',
        finishedProductNameAr: 'كمبروسر 200 لتر',
        outputQty: 1,
        components: [
          { productId: 'motor-3hp', productNameAr: 'موتور', actualQty: 1 },
          { productId: 'tank-200l', productNameAr: 'خزان', actualQty: 1 },
        ],
      })
      .expect(409);

    // Motor stock MUST remain untouched at 5!
    expect(assemblyStore.getStock('motor-3hp')?.onHandQty).toBe(5);
  });
});

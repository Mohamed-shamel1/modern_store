import { describe, expect, it } from 'vitest';
import { translatePrismaError } from './prisma-errors.js';

describe('translatePrismaError (#21)', () => {
  it('maps stock non-negative CHECK constraint to 409 INSUFFICIENT_STOCK', () => {
    const res = translatePrismaError(
      new Error('new row violates check constraint "chk_stock_balances_on_hand_non_negative"'),
    );
    expect(res?.status).toBe(409);
    expect(res?.code).toBe('INSUFFICIENT_STOCK');
  });

  it('maps P2002 unique violation to 409 DUPLICATE_RECORD', () => {
    const res = translatePrismaError({ code: 'P2002', message: 'Unique constraint failed' });
    expect(res?.status).toBe(409);
    expect(res?.code).toBe('DUPLICATE_RECORD');
  });

  it('maps P2025 not found to 404 RECORD_NOT_FOUND', () => {
    const res = translatePrismaError({ code: 'P2025', message: 'Record not found' });
    expect(res?.status).toBe(404);
    expect(res?.code).toBe('RECORD_NOT_FOUND');
  });

  it('maps P2003 foreign key conflict to 409 RELATED_RECORD_CONFLICT', () => {
    const res = translatePrismaError({ code: 'P2003', message: 'Foreign key constraint failed' });
    expect(res?.status).toBe(409);
    expect(res?.code).toBe('RELATED_RECORD_CONFLICT');
  });

  it('returns null for unknown errors so caller returns generic 500', () => {
    expect(translatePrismaError(new Error('unexpected failure'))).toBeNull();
    expect(translatePrismaError(null)).toBeNull();
  });
});

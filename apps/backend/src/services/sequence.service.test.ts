import type { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { nextDocumentCode } from './sequence.service.js';

describe('nextDocumentCode (atomic human-readable document references)', () => {
  it('formats sequence codes with zero-padding', async () => {
    const upsert = vi
      .fn()
      .mockResolvedValueOnce({ prefix: 'INV', lastValue: 1, padding: 6 })
      .mockResolvedValueOnce({ prefix: 'MNT', lastValue: 42, padding: 6 })
      .mockResolvedValueOnce({ prefix: 'TRX', lastValue: 123, padding: 7 });

    const tx = {
      documentSequence: { upsert },
    } as unknown as Prisma.TransactionClient;

    await expect(nextDocumentCode(tx, 'INV', 6)).resolves.toBe('INV-000001');
    await expect(nextDocumentCode(tx, 'MNT', 6)).resolves.toBe('MNT-000042');
    await expect(nextDocumentCode(tx, 'TRX', 7)).resolves.toBe('TRX-0000123');

    expect(upsert).toHaveBeenNthCalledWith(1, {
      where: { prefix: 'INV' },
      update: { lastValue: { increment: 1 } },
      create: { prefix: 'INV', lastValue: 1, padding: 6 },
    });
  });
});

import type { Prisma } from '@prisma/client';

/**
 * Atomically allocates the next human-readable document number inside a Prisma transaction.
 * Example: nextDocumentCode(tx, 'INV', 6) => 'INV-000001'
 */
export async function nextDocumentCode(
  tx: Prisma.TransactionClient,
  prefix: string,
  defaultPadding = 6,
): Promise<string> {
  const sequence = await tx.documentSequence.upsert({
    where: { prefix },
    update: { lastValue: { increment: 1 } },
    create: {
      prefix,
      lastValue: 1,
      padding: defaultPadding,
    },
  });

  return `${prefix}-${String(sequence.lastValue).padStart(sequence.padding, '0')}`;
}

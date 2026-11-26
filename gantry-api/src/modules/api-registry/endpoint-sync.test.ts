import { describe, expect, test } from 'bun:test';
import type { Prisma } from '../../generated/prisma/client';
import { syncIndexedEndpoints } from './endpoint-sync';

function fakeTx(
  existing: {
    id: string;
    slug: string;
    kind: string;
    providerId: string | null;
    notes: string | null;
  }[],
) {
  const upserts: unknown[] = [];
  const deletions: unknown[] = [];
  const tx = {
    endpoint: {
      findMany: async () => existing,
      upsert: async (args: unknown) => void upserts.push(args),
      deleteMany: async (args: unknown) => void deletions.push(args),
    },
  } as unknown as Prisma.TransactionClient;
  return { tx, upserts, deletions };
}

describe('indexed endpoint sync', () => {
  test('keeps a human classification when the same route is re-indexed', async () => {
    const { tx, upserts, deletions } = fakeTx([
      {
        id: 'e1',
        slug: 'post-payments-charge',
        kind: 'third_party',
        providerId: 'stripe-id',
        notes: 'Rotates every 90 days',
      },
    ]);
    await syncIndexedEndpoints(tx, 'module-1', [
      {
        method: 'POST',
        path: '/payments/charge',
        description: 'New indexed description',
      },
    ]);

    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({
      where: {
        moduleId_slug: { moduleId: 'module-1', slug: 'post-payments-charge' },
      },
      create: {
        kind: 'third_party',
        providerId: 'stripe-id',
        notes: 'Rotates every 90 days',
        description: 'New indexed description',
      },
      update: { description: 'New indexed description' },
    });
    expect(deletions).toHaveLength(0);
  });

  test('removes stale routes and creates new ones as internal', async () => {
    const { tx, upserts, deletions } = fakeTx([
      {
        id: 'old',
        slug: 'GET /gone',
        kind: 'third_party',
        providerId: 'provider-1',
        notes: null,
      },
    ]);
    await syncIndexedEndpoints(tx, 'module-1', [
      { method: 'GET', path: '/api/v1/users', description: 'List users' },
    ]);

    expect(deletions).toEqual([{ where: { id: { in: ['old'] } } }]);
    expect(upserts[0]).toMatchObject({
      create: { kind: 'internal', providerId: null, notes: null },
    });
  });
});

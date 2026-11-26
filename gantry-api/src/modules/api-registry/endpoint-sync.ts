import type { Prisma } from '../../generated/prisma/client';
import { uniqueSlug } from '../catalog/catalog.slug';
import { preservedEndpointFields } from './api-registry.policy';

export type IndexedEndpoint = {
  method: string;
  path: string;
  description: string;
};

/**
 * Replaces indexed routes by slug while preserving registry metadata a person
 * set on endpoints that still have the same method and path (P18).
 */
export async function syncIndexedEndpoints(
  tx: Prisma.TransactionClient,
  moduleId: string,
  endpoints: readonly IndexedEndpoint[],
) {
  const existing = await tx.endpoint.findMany({
    where: { moduleId },
    select: { id: true, slug: true, kind: true, providerId: true, notes: true },
  });
  const bySlug = new Map(existing.map((endpoint) => [endpoint.slug, endpoint]));
  const seen = new Set<string>();
  const wanted = new Set<string>();

  for (const endpoint of endpoints) {
    const slug = uniqueSlug(seen, `${endpoint.method} ${endpoint.path}`);
    wanted.add(slug);
    const preserved = preservedEndpointFields(bySlug.get(slug));
    await tx.endpoint.upsert({
      where: { moduleId_slug: { moduleId, slug } },
      create: {
        moduleId,
        slug,
        method: endpoint.method,
        path: endpoint.path,
        description: endpoint.description,
        ...preserved,
      },
      update: {
        method: endpoint.method,
        path: endpoint.path,
        description: endpoint.description,
      },
    });
  }

  const stale = existing
    .filter((endpoint) => !wanted.has(endpoint.slug))
    .map((endpoint) => endpoint.id);
  if (stale.length) {
    await tx.endpoint.deleteMany({ where: { id: { in: stale } } });
  }
}

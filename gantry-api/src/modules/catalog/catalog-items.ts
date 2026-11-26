import type { Prisma } from '../../generated/prisma/client';
import {
  mergeCatalogTexts,
  normalizeCatalogText,
} from './structured-editing.policy';

export interface CatalogItemMirror {
  userStories: string[];
  acceptanceCriteria: string[];
}

function clean(texts: readonly string[]): string[] {
  return texts
    .map((text) => normalizeCatalogText(text))
    .filter((text): text is string => text !== null);
}

/**
 * Replaces only index-sourced rows; manual edits made in the catalog editor
 * survive a re-index. The module arrays are rewritten from the resulting rows
 * so agent prompts, exports and version snapshots keep a stable view.
 */
export async function replaceIndexedCatalogItems(
  tx: Prisma.TransactionClient,
  moduleId: string,
  userStories: readonly string[],
  acceptanceCriteria: readonly string[],
): Promise<CatalogItemMirror> {
  await tx.story.deleteMany({ where: { moduleId, source: 'index' } });
  await tx.criterion.deleteMany({ where: { moduleId, source: 'index' } });

  const [manualStories, manualCriteria] = await Promise.all([
    tx.story.findMany({
      where: { moduleId, source: 'manual' },
      orderBy: { position: 'asc' },
      select: { text: true },
    }),
    tx.criterion.findMany({
      where: { moduleId, source: 'manual' },
      orderBy: { position: 'asc' },
      select: { text: true },
    }),
  ]);

  const indexedStories = clean(userStories);
  const indexedCriteria = clean(acceptanceCriteria);
  for (const [index, text] of indexedStories.entries()) {
    await tx.story.create({
      data: {
        moduleId,
        text,
        source: 'index',
        position: manualStories.length + index,
      },
    });
  }
  for (const [index, text] of indexedCriteria.entries()) {
    await tx.criterion.create({
      data: {
        moduleId,
        text,
        source: 'index',
        position: manualCriteria.length + index,
      },
    });
  }

  const mirror: CatalogItemMirror = {
    userStories: mergeCatalogTexts(
      indexedStories,
      manualStories.map((row) => row.text),
    ),
    acceptanceCriteria: mergeCatalogTexts(
      indexedCriteria,
      manualCriteria.map((row) => row.text),
    ),
  };
  await tx.module.update({ where: { id: moduleId }, data: mirror });
  return mirror;
}

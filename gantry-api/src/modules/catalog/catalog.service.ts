import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import {
  PrismaService,
  TX_OPTIONS,
} from '../../infrastructure/prisma/prisma.service';
import { uniqueSlug } from './catalog.slug';
import { ActivityService } from '../activity';
import { IndexingService } from '../indexing';
import type {
  CreateTestCaseDto,
  RecordTestResultDto,
  UpdateEndpointDto,
  UpdateFeatureDto,
  UpdateModuleDto,
  UpdateTestCaseDto,
} from './catalog.dto';
import {
  mergeCatalogTexts,
  normalizeCatalogText,
} from './structured-editing.policy';
import { diffVersions } from './version-diff';

export type CatalogItemKind = 'story' | 'criterion';

interface CatalogItemInput {
  text: string;
  position?: number;
  actor?: string;
}

/**
 * Edits the catalog at entity granularity. Each write updates the
 * features/endpoints JSON snapshot used by agent prompts, and records an
 * activity entry with the before/after values (P5).
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly indexing: IndexingService,
  ) {}

  /** Inline edit of the module's user stories / acceptance criteria (P8). */
  async updateModule(id: string, dto: UpdateModuleDto) {
    const module = await this.prisma.module.findUnique({
      where: { id },
      select: {
        repoId: true,
        name: true,
        userStories: true,
        acceptanceCriteria: true,
      },
    });
    if (!module) throw new NotFoundException('Module not found');

    const data: Prisma.ModuleUpdateInput = {};
    if (dto.userStories !== undefined) {
      data.userStories = await this.replaceAllItems(
        'story',
        id,
        dto.userStories,
        dto.actor,
      );
    }
    if (dto.acceptanceCriteria !== undefined) {
      data.acceptanceCriteria = await this.replaceAllItems(
        'criterion',
        id,
        dto.acceptanceCriteria,
        dto.actor,
      );
    }
    const updated = await this.prisma.module.update({ where: { id }, data });

    const touched = [
      dto.userStories !== undefined && 'user stories',
      dto.acceptanceCriteria !== undefined && 'acceptance criteria',
    ].filter(Boolean);
    await this.activity.log({
      repoId: module.repoId,
      actor: dto.actor,
      action: 'module.updated',
      entityType: 'module',
      entityId: id,
      summary: `Updated ${touched.join(' and ') || 'module'} for "${module.name}"`,
      before: asJson({
        userStories: module.userStories,
        acceptanceCriteria: module.acceptanceCriteria,
      }),
      after: asJson({
        userStories: updated.userStories,
        acceptanceCriteria: updated.acceptanceCriteria,
      }),
    });
    return updated;
  }

  /** First-class story/criterion rows behind the module editor (P17). */
  async listCatalogItems(moduleId: string, kind: CatalogItemKind) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      select: { id: true },
    });
    if (!module) throw new NotFoundException('Module not found');
    const orderBy = [
      { position: 'asc' as const },
      { createdAt: 'asc' as const },
    ];
    return kind === 'story'
      ? this.prisma.story.findMany({ where: { moduleId }, orderBy })
      : this.prisma.criterion.findMany({ where: { moduleId }, orderBy });
  }

  async createCatalogItem(
    moduleId: string,
    kind: CatalogItemKind,
    dto: CatalogItemInput,
  ) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      select: { repoId: true, name: true },
    });
    if (!module) throw new NotFoundException('Module not found');
    const text = normalizeCatalogText(dto.text);
    if (!text) throw new BadRequestException('Text must not be blank');
    const position = dto.position ?? (await this.nextPosition(kind, moduleId));
    const created =
      kind === 'story'
        ? await this.prisma.story.create({
            data: {
              moduleId,
              text,
              position,
              actor: dto.actor ?? 'user',
            },
          })
        : await this.prisma.criterion.create({
            data: {
              moduleId,
              text,
              position,
              actor: dto.actor ?? 'user',
            },
          });
    await this.syncItemMirror(moduleId);
    await this.activity.log({
      repoId: module.repoId,
      actor: dto.actor,
      action: kind === 'story' ? 'story.created' : 'criterion.created',
      entityType: kind,
      entityId: created.id,
      summary: `Added ${this.itemLabel(kind)} to "${module.name}"`,
      after: asJson(created),
    });
    return created;
  }

  async updateCatalogItem(
    id: string,
    kind: CatalogItemKind,
    dto: CatalogItemInput,
  ) {
    const context = await this.findItem(id, kind);
    if (!context)
      throw new NotFoundException(`${this.itemLabel(kind)} not found`);
    const text = normalizeCatalogText(dto.text);
    if (!text) throw new BadRequestException('Text must not be blank');
    const data = {
      text,
      ...(dto.position !== undefined ? { position: dto.position } : {}),
    };
    const updated =
      kind === 'story'
        ? await this.prisma.story.update({ where: { id }, data })
        : await this.prisma.criterion.update({ where: { id }, data });
    await this.syncItemMirror(context.moduleId);
    await this.activity.log({
      repoId: context.repoId,
      actor: dto.actor,
      action: kind === 'story' ? 'story.updated' : 'criterion.updated',
      entityType: kind,
      entityId: id,
      summary: `Updated ${this.itemLabel(kind)} for "${context.moduleName}"`,
      before: asJson(context.item),
      after: asJson(updated),
    });
    return updated;
  }

  async deleteCatalogItem(id: string, kind: CatalogItemKind, actor?: string) {
    const context = await this.findItem(id, kind);
    if (!context)
      throw new NotFoundException(`${this.itemLabel(kind)} not found`);
    const deleted =
      kind === 'story'
        ? await this.prisma.story.delete({ where: { id } })
        : await this.prisma.criterion.delete({ where: { id } });
    await this.syncItemMirror(context.moduleId);
    await this.activity.log({
      repoId: context.repoId,
      actor,
      action: kind === 'story' ? 'story.deleted' : 'criterion.deleted',
      entityType: kind,
      entityId: id,
      summary: `Removed ${this.itemLabel(kind)} from "${context.moduleName}"`,
      before: asJson(context.item),
    });
    return deleted;
  }

  /** Indexed snapshots for a module, oldest first (P8). */
  async listVersions(moduleId: string) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      select: { versions: { orderBy: { version: 'asc' } } },
    });
    if (!module) throw new NotFoundException('Module not found');
    return module.versions;
  }

  /** Read-only diff between two indexed versions of a module (P8). */
  async diffVersions(moduleId: string, from: number, to: number) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      select: { versions: { where: { version: { in: [from, to] } } } },
    });
    if (!module) throw new NotFoundException('Module not found');
    const before = module.versions.find((version) => version.version === from);
    const after = module.versions.find((version) => version.version === to);
    if (!before || !after)
      throw new NotFoundException('One or both versions not found');
    return diffVersions(before, after);
  }

  async updateFeature(id: string, dto: UpdateFeatureDto) {
    const feature = await this.prisma.feature.findUnique({
      where: { id },
      include: { module: { select: { repoId: true } } },
    });
    if (!feature) throw new NotFoundException('Feature not found');

    const updated = await this.prisma.feature.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        userStories: dto.userStories,
      },
    });
    await this.syncSnapshot(feature.moduleId);
    await this.activity.log({
      repoId: feature.module.repoId,
      actor: dto.actor,
      action: 'feature.updated',
      entityType: 'feature',
      entityId: id,
      summary: `Updated feature "${updated.name}"`,
      before: asJson(feature),
      after: asJson(updated),
    });
    return updated;
  }

  async updateEndpoint(id: string, dto: UpdateEndpointDto) {
    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id },
      include: { module: { select: { repoId: true } } },
    });
    if (!endpoint) throw new NotFoundException('Endpoint not found');

    const updated = await this.prisma.endpoint.update({
      where: { id },
      data: {
        method: dto.method,
        path: dto.path,
        description: dto.description,
      },
    });
    await this.syncSnapshot(endpoint.moduleId);
    await this.activity.log({
      repoId: endpoint.module.repoId,
      actor: dto.actor,
      action: 'endpoint.updated',
      entityType: 'endpoint',
      entityId: id,
      summary: `Updated endpoint "${updated.method} ${updated.path}"`,
      before: asJson(endpoint),
      after: asJson(updated),
    });
    return updated;
  }

  async createTestCase(dto: CreateTestCaseDto) {
    const module = await this.prisma.module.findUnique({
      where: { id: dto.moduleId },
      select: { repoId: true },
    });
    if (!module) throw new NotFoundException('Module not found');
    const taken = await this.prisma.testCase.findMany({
      where: { moduleId: dto.moduleId },
      select: { slug: true },
    });
    const created = await this.prisma.testCase.create({
      data: {
        moduleId: dto.moduleId,
        slug: uniqueSlug(new Set(taken.map((t) => t.slug)), dto.name),
        name: dto.name,
        description: dto.description,
      },
    });
    await this.activity.log({
      repoId: module.repoId,
      actor: dto.actor,
      action: 'test_case.created',
      entityType: 'test_case',
      entityId: created.id,
      summary: `Added test case "${created.name}"`,
      after: asJson(created),
    });
    return created;
  }

  async updateTestCase(id: string, dto: UpdateTestCaseDto) {
    const testCase = await this.prisma.testCase.findUnique({
      where: { id },
      include: { module: { select: { repoId: true } } },
    });
    if (!testCase) throw new NotFoundException('Test case not found');

    const updated = await this.prisma.testCase.update({
      where: { id },
      data: { name: dto.name, description: dto.description },
    });
    await this.activity.log({
      repoId: testCase.module.repoId,
      actor: dto.actor,
      action: 'test_case.updated',
      entityType: 'test_case',
      entityId: id,
      summary: `Updated test case "${updated.name}"`,
      before: asJson(testCase),
      after: asJson(updated),
    });
    return updated;
  }

  async deleteTestCase(id: string, actor?: string) {
    const testCase = await this.prisma.testCase.findUnique({
      where: { id },
      include: { module: { select: { repoId: true } } },
    });
    if (!testCase) throw new NotFoundException('Test case not found');

    const deleted = await this.prisma.testCase.delete({ where: { id } });
    await this.activity.log({
      repoId: testCase.module.repoId,
      actor,
      action: 'test_case.deleted',
      entityType: 'test_case',
      entityId: id,
      summary: `Removed test case "${deleted.name}"`,
      before: asJson(deleted),
    });
    return deleted;
  }

  async recordResult(id: string, dto: RecordTestResultDto) {
    const testCase = await this.prisma.testCase.findUnique({
      where: { id },
      include: { module: { select: { repoId: true } } },
    });
    if (!testCase) throw new NotFoundException('Test case not found');

    const result = await this.prisma.testResult.create({
      data: {
        testCaseId: id,
        runId: dto.runId ?? null,
        status: dto.status,
        output: dto.output ?? null,
      },
    });
    await this.activity.log({
      repoId: testCase.module.repoId,
      actor: dto.actor,
      action: 'test_result.recorded',
      entityType: 'test_case',
      entityId: id,
      summary: `Test "${testCase.name}" ${dto.status}`,
      after: asJson(result),
    });
    return result;
  }

  /** Queues a code-backed rebuild of one module (P6). */
  async rebuildModule(id: string, actor?: string) {
    const module = await this.prisma.module.findUnique({
      where: { id },
      select: { repoId: true, name: true },
    });
    if (!module) throw new NotFoundException('Module not found');
    return this.indexing.startRebuild({
      repoId: module.repoId,
      moduleId: id,
      moduleName: module.name,
      actor,
    });
  }

  /** Queues a code-backed rebuild of one feature inside its module (P6). */
  async rebuildFeature(id: string, actor?: string) {
    const feature = await this.prisma.feature.findUnique({
      where: { id },
      include: { module: { select: { repoId: true, name: true } } },
    });
    if (!feature) throw new NotFoundException('Feature not found');
    return this.indexing.startRebuild({
      repoId: feature.module.repoId,
      moduleId: feature.moduleId,
      moduleName: feature.module.name,
      featureId: id,
      featureName: feature.name,
      actor,
    });
  }

  listActivity(repoId: string, limit?: number) {
    return this.activity.list(repoId, limit);
  }

  private itemLabel(kind: CatalogItemKind) {
    return kind === 'story' ? 'user story' : 'acceptance criterion';
  }

  private async nextPosition(kind: CatalogItemKind, moduleId: string) {
    return kind === 'story'
      ? this.prisma.story.count({ where: { moduleId } })
      : this.prisma.criterion.count({ where: { moduleId } });
  }

  /**
   * Legacy PATCH clients replace the whole list. Treat that as a human edit:
   * the rows become canonical and the arrays remain their mirror (P17).
   */
  private async replaceAllItems(
    kind: CatalogItemKind,
    moduleId: string,
    texts: readonly string[],
    actor?: string,
  ): Promise<string[]> {
    const normalized = mergeCatalogTexts([], texts);
    await this.prisma.$transaction(async (tx) => {
      if (kind === 'story') {
        await tx.story.deleteMany({ where: { moduleId } });
        for (const [position, text] of normalized.entries()) {
          await tx.story.create({
            data: { moduleId, text, position, source: 'manual', actor },
          });
        }
      } else {
        await tx.criterion.deleteMany({ where: { moduleId } });
        for (const [position, text] of normalized.entries()) {
          await tx.criterion.create({
            data: { moduleId, text, position, source: 'manual', actor },
          });
        }
      }
    }, TX_OPTIONS);
    return normalized;
  }

  private async findItem(id: string, kind: CatalogItemKind) {
    if (kind === 'story') {
      const item = await this.prisma.story.findUnique({
        where: { id },
        include: { module: { select: { repoId: true, name: true } } },
      });
      return item
        ? {
            moduleId: item.moduleId,
            repoId: item.module.repoId,
            moduleName: item.module.name,
            item,
          }
        : null;
    }
    const item = await this.prisma.criterion.findUnique({
      where: { id },
      include: { module: { select: { repoId: true, name: true } } },
    });
    return item
      ? {
          moduleId: item.moduleId,
          repoId: item.module.repoId,
          moduleName: item.module.name,
          item,
        }
      : null;
  }

  /** Keep the legacy arrays in step with the editable rows for prompts/exports. */
  private async syncItemMirror(moduleId: string) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      select: {
        stories: {
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: { text: true },
        },
        criteria: {
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: { text: true },
        },
      },
    });
    if (!module) return;
    await this.prisma.module.update({
      where: { id: moduleId },
      data: {
        userStories: mergeCatalogTexts(
          [],
          module.stories.map((row) => row.text),
        ),
        acceptanceCriteria: mergeCatalogTexts(
          [],
          module.criteria.map((row) => row.text),
        ),
      },
    });
  }

  /** Keep the JSON snapshot in step with the first-class entities. */
  private async syncSnapshot(moduleId: string) {
    const module = await this.prisma.module.findUnique({
      where: { id: moduleId },
      include: {
        featureEntities: { orderBy: { name: 'asc' } },
        endpointEntities: { orderBy: { path: 'asc' } },
      },
    });
    if (!module) return;
    await this.prisma.module.update({
      where: { id: moduleId },
      data: {
        features: module.featureEntities.map((feature) => ({
          name: feature.name,
          description: feature.description,
          userStories: feature.userStories,
        })) as Prisma.InputJsonValue,
        endpoints: module.endpointEntities.map((endpoint) => ({
          method: endpoint.method,
          path: endpoint.path,
          description: endpoint.description,
        })) as Prisma.InputJsonValue,
      },
    });
  }
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

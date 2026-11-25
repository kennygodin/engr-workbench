import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { uniqueSlug } from './catalog.slug';
import { ActivityService } from '../activity';
import { IndexingService } from '../indexing';
import type {
  CreateTestCaseDto,
  RecordTestResultDto,
  UpdateEndpointDto,
  UpdateFeatureDto,
  UpdateTestCaseDto,
} from './catalog.dto';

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

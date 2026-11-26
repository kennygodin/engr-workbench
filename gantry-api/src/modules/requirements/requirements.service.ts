import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  PIPELINE_JOBS,
  QUEUES,
} from '../../infrastructure/queue/queue.constants';
import { ActivityService } from '../activity';
import {
  collectStories,
  nextKeys,
  normalizeKey,
  resolveStoryLink,
} from './requirements-policy';
import type {
  CreateDocumentDto,
  CreateRequirementDto,
  GenerateRequirementsDto,
  UpdateDocumentDto,
  UpdateRequirementDto,
} from './requirements.dto';

const actorOf = (actor?: string) => actor?.trim() || 'user';

/** Requirements and documents for a repo, including AI generation runs (P16). */
@Injectable()
export class RequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    @InjectQueue(QUEUES.PIPELINE) private readonly pipeline: Queue,
  ) {}

  async overview(repoId: string) {
    await this.findRepo(repoId);
    const [requirements, documents] = await Promise.all([
      this.prisma.requirement.findMany({
        where: { repoId },
        orderBy: { createdAt: 'asc' },
        include: { module: { select: { name: true } } },
      }),
      this.prisma.document.findMany({
        where: { repoId },
        orderBy: { createdAt: 'desc' },
        include: { module: { select: { name: true } } },
      }),
    ]);
    return { requirements, documents };
  }

  async listDocuments(repoId: string) {
    await this.findRepo(repoId);
    return this.prisma.document.findMany({
      where: { repoId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createRequirement(repoId: string, dto: CreateRequirementDto) {
    const module = dto.moduleId
      ? await this.findModule(repoId, dto.moduleId)
      : null;
    const existing = await this.prisma.requirement.findMany({
      where: { repoId },
      select: { key: true },
    });
    const key =
      normalizeKey(dto.key) ??
      nextKeys(
        existing.map((row) => row.key),
        1,
      )[0];
    const story = resolveStoryLink(dto.story, collectStories(module));
    const created = await this.prisma.requirement.create({
      data: {
        repoId,
        moduleId: module?.id ?? null,
        key,
        title: dto.title.trim(),
        body: dto.body.trim(),
        story: story.story,
        acceptanceCriteria: dto.acceptanceCriteria ?? [],
        status: dto.status ?? 'draft',
        source: 'manual',
        actor: actorOf(dto.actor),
      },
    });
    await this.activity.log({
      repoId,
      actor: dto.actor,
      action: 'requirement.created',
      entityType: 'requirement',
      entityId: created.id,
      summary: `Created requirement ${key}: ${created.title}`,
      after: asJson(created),
    });
    return created;
  }

  async updateRequirement(id: string, dto: UpdateRequirementDto) {
    const prior = await this.prisma.requirement.findUnique({ where: { id } });
    if (!prior) throw new NotFoundException('Requirement not found');
    if (dto.moduleId) await this.findModule(prior.repoId, dto.moduleId);

    const module = dto.moduleId
      ? await this.prisma.module.findUnique({ where: { id: dto.moduleId } })
      : prior.moduleId
        ? await this.prisma.module.findUnique({ where: { id: prior.moduleId } })
        : null;
    const story =
      dto.story === undefined
        ? { story: prior.story, linked: false }
        : resolveStoryLink(dto.story, collectStories(module));

    const updated = await this.prisma.requirement.update({
      where: { id },
      data: {
        moduleId: dto.moduleId ?? undefined,
        title: dto.title?.trim(),
        body: dto.body?.trim(),
        story: dto.story === undefined ? undefined : story.story,
        acceptanceCriteria: dto.acceptanceCriteria,
        status: dto.status,
      },
    });
    await this.activity.log({
      repoId: prior.repoId,
      actor: dto.actor,
      action: 'requirement.updated',
      entityType: 'requirement',
      entityId: id,
      summary: `Updated requirement ${updated.key}: ${updated.title}`,
      before: asJson(prior),
      after: asJson(updated),
    });
    return updated;
  }

  async deleteRequirement(id: string, actor?: string) {
    const prior = await this.prisma.requirement.findUnique({ where: { id } });
    if (!prior) throw new NotFoundException('Requirement not found');
    await this.prisma.requirement.delete({ where: { id } });
    await this.activity.log({
      repoId: prior.repoId,
      actor,
      action: 'requirement.deleted',
      entityType: 'requirement',
      entityId: id,
      summary: `Deleted requirement ${prior.key}: ${prior.title}`,
      before: asJson(prior),
    });
    return { deleted: true };
  }

  async createDocument(repoId: string, dto: CreateDocumentDto) {
    await this.findRepo(repoId);
    if (dto.moduleId) await this.findModule(repoId, dto.moduleId);
    if (dto.requirementId)
      await this.findRequirement(repoId, dto.requirementId);
    const created = await this.prisma.document.create({
      data: {
        repoId,
        moduleId: dto.moduleId ?? null,
        requirementId: dto.requirementId ?? null,
        kind: dto.kind?.trim() || 'requirements',
        title: dto.title.trim(),
        content: dto.content,
        actor: actorOf(dto.actor),
      },
    });
    await this.activity.log({
      repoId,
      actor: dto.actor,
      action: 'document.created',
      entityType: 'document',
      entityId: created.id,
      summary: `Created document ${created.title}`,
      after: asJson(created),
    });
    return created;
  }

  async updateDocument(id: string, dto: UpdateDocumentDto) {
    const prior = await this.prisma.document.findUnique({ where: { id } });
    if (!prior) throw new NotFoundException('Document not found');
    const updated = await this.prisma.document.update({
      where: { id },
      data: {
        kind: dto.kind?.trim(),
        title: dto.title?.trim(),
        content: dto.content,
      },
    });
    await this.activity.log({
      repoId: prior.repoId,
      actor: dto.actor,
      action: 'document.updated',
      entityType: 'document',
      entityId: id,
      summary: `Updated document ${updated.title}`,
      before: asJson(prior),
      after: asJson(updated),
    });
    return updated;
  }

  async deleteDocument(id: string, actor?: string) {
    const prior = await this.prisma.document.findUnique({ where: { id } });
    if (!prior) throw new NotFoundException('Document not found');
    await this.prisma.document.delete({ where: { id } });
    await this.activity.log({
      repoId: prior.repoId,
      actor,
      action: 'document.deleted',
      entityType: 'document',
      entityId: id,
      summary: `Deleted document ${prior.title}`,
      before: asJson(prior),
    });
    return { deleted: true };
  }

  /** Starts a read-only generation run on the existing pipeline; no code is changed. */
  async generate(repoId: string, dto: GenerateRequirementsDto) {
    const repo = await this.findRepo(repoId);
    if (repo.status !== 'ready')
      throw new ConflictException('Index the repo before generating documents');
    const module = dto.moduleId
      ? await this.findModule(repoId, dto.moduleId)
      : null;
    const requirement = dto.requirementId
      ? await this.findRequirement(repoId, dto.requirementId)
      : null;
    const mode = dto.mode ?? 'requirements';
    const actor = actorOf(dto.actor);
    const subject = module ? ` for module "${module.name}"` : '';
    const run = await this.prisma.run.create({
      data: {
        repoId,
        moduleId: module?.id ?? null,
        kind: 'generate',
        prompt: `Generate ${mode === 'documentation' ? 'product documentation' : 'detailed requirements'}${subject} from ${repo.fullName}. Read only; do not change files.`,
        scope: {
          moduleId: module?.id ?? null,
          requirementId: requirement?.id ?? null,
          mode,
          actor,
        },
        requestedBy: actor,
      },
    });
    await this.pipeline.add(
      PIPELINE_JOBS.GENERATE,
      { runId: run.id },
      { jobId: run.id },
    );
    await this.activity.log({
      repoId,
      actor: dto.actor,
      action: 'requirements.generation_started',
      entityType: 'run',
      entityId: run.id,
      summary: `Started ${mode} generation${subject}`,
    });
    return run;
  }

  private async findRepo(repoId: string) {
    const repo = await this.prisma.repo.findUnique({ where: { id: repoId } });
    if (!repo) throw new NotFoundException('Repo not found');
    return repo;
  }

  private async findModule(repoId: string, moduleId: string) {
    const module = await this.prisma.module.findFirst({
      where: { id: moduleId, repoId, isDeleted: false },
    });
    if (!module) throw new NotFoundException('Module not found in this repo');
    return module;
  }

  private async findRequirement(repoId: string, requirementId: string) {
    const requirement = await this.prisma.requirement.findFirst({
      where: { id: requirementId, repoId },
    });
    if (!requirement)
      throw new NotFoundException('Requirement not found in this repo');
    return requirement;
  }
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

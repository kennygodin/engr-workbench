import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ActivityService } from '../activity';
import type {
  ApplySuggestionsDto,
  ClassifyEndpointDto,
  CreateProviderDto,
  UpdateProviderDto,
} from './api-registry.dto';
import {
  classifyEndpoint as classifyFromText,
  normalizeProviderSlug,
  preservedEndpointFields,
  providerCatalogEntry,
  summarizeApiRegistry,
} from './api-registry.policy';

/** Read-only classification rules plus a human-editable provider registry (P18). */
@Injectable()
export class ApiRegistryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async overview(repoId: string) {
    await this.findRepo(repoId);
    const [providers, endpoints] = await Promise.all([
      this.prisma.apiProvider.findMany({
        where: { repoId },
        include: { endpoints: { select: { id: true } } },
        orderBy: { name: 'asc' },
      }),
      this.prisma.endpoint.findMany({
        where: { module: { is: { repoId, isDeleted: false } } },
        include: {
          module: { select: { id: true, name: true, slug: true } },
          provider: { select: { id: true, name: true, slug: true } },
        },
        orderBy: [{ module: { name: 'asc' } }, { path: 'asc' }],
      }),
    ]);
    return {
      providers: providers.map(({ endpoints: linked, ...provider }) => ({
        ...provider,
        endpointCount: linked.length,
      })),
      endpoints,
      summary: summarizeApiRegistry(endpoints),
    };
  }

  /** Deterministic proposals only; nothing is written until a person applies them. */
  async suggestions(repoId: string) {
    await this.findRepo(repoId);
    const endpoints = await this.prisma.endpoint.findMany({
      where: { module: { is: { repoId, isDeleted: false } } },
      select: {
        id: true,
        method: true,
        path: true,
        description: true,
        kind: true,
        provider: { select: { slug: true } },
      },
      orderBy: { path: 'asc' },
    });
    return endpoints
      .map((endpoint) => {
        const rule = classifyFromText(endpoint);
        const known = providerCatalogEntry(rule.providerSlug);
        return {
          endpointId: endpoint.id,
          method: endpoint.method,
          path: endpoint.path,
          currentKind: endpoint.kind,
          suggestedKind: rule.kind,
          providerSlug: rule.providerSlug,
          providerName: known?.name ?? null,
          reason: rule.reason,
          needsProvider:
            Boolean(known) && endpoint.provider?.slug !== rule.providerSlug,
        };
      })
      .filter(
        (suggestion) =>
          suggestion.suggestedKind !== suggestion.currentKind ||
          suggestion.needsProvider,
      );
  }

  async createProvider(repoId: string, dto: CreateProviderDto) {
    await this.findRepo(repoId);
    const name = dto.name.trim();
    if (!name) throw new BadRequestException('Provider name must not be blank');
    const slug = await this.uniqueProviderSlug(
      repoId,
      dto.slug?.trim() || normalizeProviderSlug(name) || 'provider',
    );
    const created = await this.prisma.apiProvider.create({
      data: {
        repoId,
        slug,
        name,
        auth: dto.auth ?? 'none',
        owner: dto.owner?.trim() || null,
        docsUrl: dto.docsUrl?.trim() || null,
        description: dto.description?.trim() || null,
        actor: dto.actor,
      },
    });
    await this.activity.log({
      repoId,
      actor: dto.actor,
      action: 'api_provider.created',
      entityType: 'api_provider',
      entityId: created.id,
      summary: `Registered third-party API "${created.name}"`,
      after: asJson(created),
    });
    return created;
  }

  async updateProvider(id: string, dto: UpdateProviderDto) {
    const provider = await this.prisma.apiProvider.findUnique({
      where: { id },
    });
    if (!provider) throw new NotFoundException('API provider not found');
    const data: Prisma.ApiProviderUpdateInput = {};
    if (dto.name !== undefined) {
      if (!dto.name.trim()) {
        throw new BadRequestException('Provider name must not be blank');
      }
      data.name = dto.name.trim();
    }
    if (dto.auth !== undefined) data.auth = dto.auth;
    if (dto.owner !== undefined) data.owner = dto.owner.trim() || null;
    if (dto.docsUrl !== undefined) data.docsUrl = dto.docsUrl?.trim() || null;
    if (dto.description !== undefined) {
      data.description = dto.description.trim() || null;
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No provider fields supplied');
    }
    const updated = await this.prisma.apiProvider.update({
      where: { id },
      data,
    });
    await this.activity.log({
      repoId: provider.repoId,
      actor: dto.actor,
      action: 'api_provider.updated',
      entityType: 'api_provider',
      entityId: id,
      summary: `Updated third-party API "${updated.name}"`,
      before: asJson(provider),
      after: asJson(updated),
    });
    return updated;
  }

  async deleteProvider(id: string, actor?: string) {
    const provider = await this.prisma.apiProvider.findUnique({
      where: { id },
    });
    if (!provider) throw new NotFoundException('API provider not found');
    await this.prisma.apiProvider.delete({ where: { id } });
    await this.activity.log({
      repoId: provider.repoId,
      actor,
      action: 'api_provider.deleted',
      entityType: 'api_provider',
      entityId: id,
      summary: `Removed third-party API "${provider.name}"`,
      before: asJson(provider),
    });
    return { deleted: true };
  }

  /** Classify/link one endpoint. A provider from another repo is rejected. */
  async classifyEndpoint(id: string, dto: ClassifyEndpointDto) {
    const endpoint = await this.prisma.endpoint.findUnique({
      where: { id },
      select: {
        id: true,
        kind: true,
        providerId: true,
        notes: true,
        method: true,
        path: true,
        module: { select: { repoId: true } },
      },
    });
    if (!endpoint) throw new NotFoundException('Endpoint not found');
    const repoId = endpoint.module.repoId;
    if (dto.providerId) {
      const provider = await this.prisma.apiProvider.findUnique({
        where: { id: dto.providerId },
        select: { repoId: true },
      });
      if (!provider || provider.repoId !== repoId) {
        throw new BadRequestException('Provider does not belong to this repo');
      }
    }
    const updated = await this.prisma.endpoint.update({
      where: { id },
      data: {
        kind: dto.kind,
        providerId: dto.providerId ?? null,
        notes: dto.notes?.trim() || null,
      },
    });
    await this.activity.log({
      repoId,
      actor: dto.actor,
      action: 'endpoint.classified',
      entityType: 'endpoint',
      entityId: id,
      summary: `Classified "${endpoint.method} ${endpoint.path}" as ${dto.kind}`,
      before: asJson(preservedEndpointFields(endpoint)),
      after: asJson(preservedEndpointFields(updated)),
    });
    return updated;
  }

  /** Apply chosen deterministic suggestions and create their providers on demand. */
  async applySuggestions(repoId: string, dto: ApplySuggestionsDto) {
    await this.findRepo(repoId);
    const applied: {
      endpointId: string;
      kind: string;
      providerId: string | null;
    }[] = [];
    for (const endpointId of new Set(dto.endpointIds)) {
      const endpoint = await this.prisma.endpoint.findUnique({
        where: { id: endpointId },
        select: {
          id: true,
          method: true,
          path: true,
          description: true,
          kind: true,
          providerId: true,
          notes: true,
          module: { select: { repoId: true } },
        },
      });
      if (!endpoint || endpoint.module.repoId !== repoId) {
        throw new BadRequestException(
          `Endpoint ${endpointId} is not in this repo`,
        );
      }
      const rule = classifyFromText(endpoint);
      const known = providerCatalogEntry(rule.providerSlug);
      let providerId = endpoint.providerId;
      if (known) {
        const existing = await this.prisma.apiProvider.findFirst({
          where: { repoId, slug: known.slug },
          select: { id: true },
        });
        const provider =
          existing ??
          (await this.prisma.apiProvider.create({
            data: {
              repoId,
              slug: known.slug,
              name: known.name,
              auth: known.auth,
              docsUrl: known.docsUrl,
              actor: dto.actor,
            },
          }));
        if (!existing) {
          await this.activity.log({
            repoId,
            actor: dto.actor,
            action: 'api_provider.created',
            entityType: 'api_provider',
            entityId: provider.id,
            summary: `Registered third-party API "${known.name}" from a suggestion`,
            after: asJson(provider),
          });
        }
        providerId = provider.id;
      }
      const updated = await this.prisma.endpoint.update({
        where: { id: endpoint.id },
        data: { kind: rule.kind, providerId },
      });
      await this.activity.log({
        repoId,
        actor: dto.actor,
        action: 'endpoint.classified',
        entityType: 'endpoint',
        entityId: endpoint.id,
        summary: `Applied suggestion: "${endpoint.method} ${endpoint.path}" is ${rule.kind} (${rule.reason})`,
        before: asJson(preservedEndpointFields(endpoint)),
        after: asJson(preservedEndpointFields(updated)),
      });
      applied.push({
        endpointId: endpoint.id,
        kind: updated.kind,
        providerId: updated.providerId,
      });
    }
    return { applied };
  }

  private async findRepo(repoId: string) {
    const repo = await this.prisma.repo.findUnique({
      where: { id: repoId },
      select: { id: true },
    });
    if (!repo) throw new NotFoundException('Repo not found');
  }

  private async uniqueProviderSlug(repoId: string, base: string) {
    const existing = await this.prisma.apiProvider.findMany({
      where: { repoId },
      select: { slug: true },
    });
    const taken = new Set(existing.map((provider) => provider.slug));
    let slug = base;
    while (taken.has(slug)) slug = `${base}-x`;
    return slug.slice(0, 60);
  }
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

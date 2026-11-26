import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export type ExportFormat = 'json' | 'markdown';
export type ExportFile = {
  filename: string;
  contentType: string;
  body: string;
};

/** Read-only catalog export + shareable snapshots (P4). */
@Injectable()
export class ExportService {
  constructor(private readonly prisma: PrismaService) {}

  async file(repoId: string, format: ExportFormat): Promise<ExportFile> {
    const data = await snapshot(this.prisma, repoId);
    const base = data.repo.fullName.replace(/[^a-z0-9._-]+/gi, '-');
    if (format === 'markdown') {
      return {
        filename: `${base}-gantry.md`,
        contentType: 'text/markdown',
        body: markdown(data),
      };
    }
    return {
      filename: `${base}-gantry.json`,
      contentType: 'application/json',
      body: JSON.stringify(data, null, 2),
    };
  }

  async share(repoId: string) {
    await snapshot(this.prisma, repoId);
    const token = randomBytes(24).toString('base64url');
    await this.prisma.shareLink.create({ data: { repoId, token } });
    return { token, url: `/share/${token}` };
  }

  async shared(token: string) {
    const link = await this.prisma.shareLink.findUnique({ where: { token } });
    if (!link) throw new NotFoundException('Share link not found');
    return snapshot(this.prisma, link.repoId);
  }
}

async function snapshot(prisma: PrismaService, repoId: string) {
  const repo = await prisma.repo.findUnique({
    where: { id: repoId },
    include: {
      modules: {
        where: { isDeleted: false },
        orderBy: { name: 'asc' },
        include: {
          screens: { orderBy: { name: 'asc' } },
          endpointEntities: {
            orderBy: { path: 'asc' },
            include: { provider: { select: { name: true } } },
          },
        },
      },
      apiProviders: {
        orderBy: { name: 'asc' },
        include: { endpoints: { select: { method: true, path: true } } },
      },
      auditReports: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { items: { orderBy: { index: 'asc' } } },
      },
    },
  });
  if (!repo) throw new NotFoundException('Repo not found');
  const { modules, auditReports, apiProviders, ...meta } = repo;
  return {
    exportedAt: new Date().toISOString(),
    repo: meta,
    modules,
    apiProviders,
    audit: auditReports[0] ?? null,
  };
}

type Snapshot = Awaited<ReturnType<typeof snapshot>>;

function markdown(data: Snapshot) {
  const lines = [
    `# ${data.repo.fullName}`,
    '',
    `Exported: ${data.exportedAt}`,
    '',
    `Status: ${data.repo.status}`,
    '',
    `## Modules (${data.modules.length})`,
    '',
  ];
  for (const module of data.modules) {
    lines.push(
      `### ${module.name}`,
      '',
      module.summary,
      '',
      `Health: ${module.health}`,
      '',
    );
    if (module.userStories.length) {
      lines.push('', '**User stories**', '');
      for (const story of module.userStories) lines.push(`- ${story}`);
    }
    if (module.acceptanceCriteria.length) {
      lines.push('', '**Acceptance criteria**', '');
      for (const criterion of module.acceptanceCriteria)
        lines.push(`- ${criterion}`);
    }
    if (module.screens.length) {
      lines.push('', '**Screens**', '');
      for (const screen of module.screens) {
        lines.push(`- ${screen.title ?? screen.name} — \`${screen.path}\``);
      }
    }
    if (module.endpointEntities.length) {
      lines.push('', '**Endpoints**', '');
      for (const endpoint of module.endpointEntities) {
        const tag =
          endpoint.kind === 'third_party'
            ? ` [third-party${endpoint.provider ? ` · ${endpoint.provider.name}` : ''}]`
            : '';
        lines.push(
          `- \`${endpoint.method} ${endpoint.path}\` — ${endpoint.description}${tag}`,
        );
      }
    }
    lines.push('');
  }
  if (data.apiProviders.length) {
    lines.push('', `## Third-party APIs (${data.apiProviders.length})`, '');
    for (const provider of data.apiProviders) {
      lines.push(
        `- **${provider.name}** — auth: ${provider.auth}, owner: ${provider.owner ?? 'unassigned'}, docs: ${provider.docsUrl ?? 'none'}`,
      );
      for (const endpoint of provider.endpoints) {
        lines.push(`  - \`${endpoint.method} ${endpoint.path}\``);
      }
    }
  }
  if (data.audit?.items.length) {
    lines.push(`## Audit (${data.audit.items.length} rows)`, '');
    for (const item of data.audit.items) {
      lines.push(`- **${item.title}** — ${item.score}% (${item.status})`);
      if (item.recommendation) lines.push(`  - ${item.recommendation}`);
    }
  }
  return lines.join('\n');
}

import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

/** Entity includes used by every module response, so the UI can edit them. */
const catalogInclude = {
  stories: {
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  },
  criteria: {
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  },
  screens: { orderBy: { name: 'asc' as const } },
  featureEntities: { orderBy: { name: 'asc' as const } },
  endpointEntities: { orderBy: { path: 'asc' as const } },
  testCases: {
    orderBy: { name: 'asc' as const },
    include: { results: { orderBy: { createdAt: 'desc' as const }, take: 5 } },
  },
} satisfies Prisma.ModuleInclude;

/** Present first-class entities under the names the dashboard already uses. */
function present<
  T extends { featureEntities: unknown; endpointEntities: unknown },
>(module: T) {
  const { featureEntities, endpointEntities, ...rest } = module;
  return {
    ...rest,
    features: featureEntities,
    endpoints: endpointEntities,
  };
}

@ApiTags('modules')
@Controller()
export class ModulesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('repos/:repoId/modules')
  async list(@Param('repoId', ParseUUIDPipe) repoId: string) {
    const modules = await this.prisma.module.findMany({
      where: { repoId, isDeleted: false },
      orderBy: { name: 'asc' },
      include: catalogInclude,
    });
    return modules.map(present);
  }

  @Get('modules/:id')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const module = await this.prisma.module.findUnique({
      where: { id },
      include: {
        ...catalogInclude,
        repo: true,
        runs: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!module) throw new NotFoundException('Module not found');
    return present(module);
  }
}

import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

@ApiTags('modules')
@Controller()
export class ModulesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('repos/:repoId/modules')
  list(@Param('repoId', ParseUUIDPipe) repoId: string) {
    return this.prisma.module.findMany({
      where: { repoId },
      orderBy: { name: 'asc' },
      include: { screens: true },
    });
  }

  @Get('modules/:id')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const module = await this.prisma.module.findUnique({
      where: { id },
      include: {
        repo: true,
        screens: true,
        runs: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!module) throw new NotFoundException('Module not found');
    return module;
  }
}

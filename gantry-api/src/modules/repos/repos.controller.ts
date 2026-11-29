import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ExportService } from '../export';
import {
  AddLocalRepoDto,
  ConnectRepoDto,
  CreateProjectDto,
  DeployDto,
  UpdateRepoDto,
} from './repos.dto';
import { ReposService } from './repos.service';

@ApiTags('repos')
@Controller('repos')
export class ReposController {
  constructor(
    private readonly repos: ReposService,
    private readonly exportService: ExportService,
  ) {}

  @Get()
  list() {
    return this.repos.list();
  }

  @Post()
  connect(@Body() dto: ConnectRepoDto) {
    return this.repos.connect(dto.fullName, dto.branch);
  }

  @Post('import')
  importAll() {
    return this.repos.importAll();
  }

  @Post('local')
  addLocal(@Body() dto: AddLocalRepoDto) {
    return this.repos.addLocal(dto);
  }

  @Get('local/branches')
  localBranches(@Query('path') path: string) {
    return this.repos.inspectLocal(path);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.get(id);
  }

  @Get(':id/branches')
  branches(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.branches(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRepoDto) {
    return this.repos.update(id, dto);
  }

  @Post('new')
  createNewProject(@Body() dto: CreateProjectDto) {
    return this.repos.createNewProject(dto);
  }

  /** Admin only (see auth-policy). Removes the repo and its data from Gantry; GitHub is untouched. */
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.remove(id);
  }

  @Post(':id/index')
  reindex(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.reindex(id);
  }

  @Post(':id/health')
  checkHealth(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.checkHealth(id);
  }

  /** Deploys the latest clone with the repo's deployCommand and records it (P8/P10). */
  @Post(':id/deploy')
  deploy(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DeployDto) {
    return this.repos.deploy(id, dto);
  }

  @Get(':id/deployments')
  deployments(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.listDeployments(id);
  }

  /** Rolls a successful deployment back with the repo's rollbackCommand (P10). */
  @Post(':id/deployments/:deploymentId/rollback')
  rollback(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('deploymentId', ParseUUIDPipe) deploymentId: string,
    @Body() dto: DeployDto,
  ) {
    return this.repos.rollback(id, deploymentId, dto);
  }

  /** Download the catalog as JSON (default) or Markdown (P4 export/share). */
  @Get(':id/export')
  async export(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('format') format: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.exportService.file(
      id,
      format === 'markdown' ? 'markdown' : 'json',
    );
    res.setHeader('Content-Type', file.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    return file.body;
  }

  @Post(':id/share')
  share(@Param('id', ParseUUIDPipe) id: string) {
    return this.exportService.share(id);
  }
}

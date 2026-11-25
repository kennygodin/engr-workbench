import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ConnectRepoDto, CreateProjectDto, UpdateRepoDto } from './repos.dto';
import { ReposService } from './repos.service';

@ApiTags('repos')
@Controller('repos')
export class ReposController {
  constructor(private readonly repos: ReposService) {}

  @Get()
  list() {
    return this.repos.list();
  }

  @Post()
  connect(@Body() dto: ConnectRepoDto) {
    return this.repos.connect(dto.fullName);
  }

  @Post('import')
  importAll() {
    return this.repos.importAll();
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.get(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRepoDto) {
    return this.repos.update(id, dto);
  }

  @Post('new')
  createNewProject(@Body() dto: CreateProjectDto) {
    return this.repos.createNewProject(dto);
  }

  @Post(':id/index')
  reindex(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.reindex(id);
  }

  @Post(':id/health')
  checkHealth(@Param('id', ParseUUIDPipe) id: string) {
    return this.repos.checkHealth(id);
  }
}

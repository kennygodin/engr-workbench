import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents';
import { ActivityModule } from '../activity';
import { SecurityModule } from '../security';
import { WorkspacesModule } from '../workspaces';
import { PipelineProcessor } from './pipeline.processor';
import { PipelineService } from './pipeline.service';

@Module({
  imports: [AgentsModule, ActivityModule, SecurityModule, WorkspacesModule],
  providers: [PipelineService, PipelineProcessor],
})
export class PipelineWorkerModule {}

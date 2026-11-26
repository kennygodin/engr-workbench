import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents';
import { SecurityModule } from '../security';
import { WorkspacesModule } from '../workspaces';
import { PipelineProcessor } from './pipeline.processor';
import { PipelineService } from './pipeline.service';

@Module({
  imports: [AgentsModule, SecurityModule, WorkspacesModule],
  providers: [PipelineService, PipelineProcessor],
})
export class PipelineWorkerModule {}

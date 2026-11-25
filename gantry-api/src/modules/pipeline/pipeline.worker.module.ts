import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents';
import { WorkspacesModule } from '../workspaces';
import { PipelineProcessor } from './pipeline.processor';
import { PipelineService } from './pipeline.service';

@Module({
  imports: [AgentsModule, WorkspacesModule],
  providers: [PipelineService, PipelineProcessor],
})
export class PipelineWorkerModule {}

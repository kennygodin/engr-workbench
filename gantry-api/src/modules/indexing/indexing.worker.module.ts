import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents';
import { WorkspacesModule } from '../workspaces';
import { IndexProcessor } from './index.processor';

@Module({
  imports: [AgentsModule, WorkspacesModule],
  providers: [IndexProcessor],
})
export class IndexingWorkerModule {}

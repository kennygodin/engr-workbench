import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { AgentsModule } from '../agents';
import { WorkspacesModule } from '../workspaces';
import { IndexProcessor } from './index.processor';

@Module({
  imports: [ActivityModule, AgentsModule, WorkspacesModule],
  providers: [IndexProcessor],
})
export class IndexingWorkerModule {}

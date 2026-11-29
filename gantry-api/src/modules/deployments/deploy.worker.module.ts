import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { WorkspacesModule } from '../workspaces';
import { DeployProcessor } from './deploy.processor';

@Module({
  imports: [ActivityModule, WorkspacesModule],
  providers: [DeployProcessor],
})
export class DeployWorkerModule {}

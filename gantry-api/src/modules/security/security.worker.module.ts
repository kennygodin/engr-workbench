import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { WorkspacesModule } from '../workspaces';
import { SecurityProcessor } from './security.processor';
import { SecurityModule } from './security.module';

@Module({
  imports: [ActivityModule, SecurityModule, WorkspacesModule],
  providers: [SecurityProcessor],
})
export class SecurityWorkerModule {}

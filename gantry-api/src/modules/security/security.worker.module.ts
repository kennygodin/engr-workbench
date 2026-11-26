import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { WorkspacesModule } from '../workspaces';
import { RuntimeSecurityProcessor } from './runtime-security.processor';
import { RuntimeSecurityScheduler } from './runtime-security.scheduler';
import { SecurityProcessor } from './security.processor';
import { SecurityModule } from './security.module';

@Module({
  imports: [ActivityModule, SecurityModule, WorkspacesModule],
  providers: [
    SecurityProcessor,
    RuntimeSecurityProcessor,
    RuntimeSecurityScheduler,
  ],
})
export class SecurityWorkerModule {}

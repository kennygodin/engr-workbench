import { Module } from '@nestjs/common';
import { AuditModule } from './audit.module';
import { AuditProcessor } from './audit.processor';
import { AgentsModule } from '../agents';
import { WorkspacesModule } from '../workspaces';

@Module({
  imports: [AuditModule, AgentsModule, WorkspacesModule],
  providers: [AuditProcessor],
})
export class AuditWorkerModule {}

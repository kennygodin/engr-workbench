import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { AgentsModule } from '../agents';
import { RunsModule } from '../runs';
import { WorkspacesModule } from '../workspaces';

@Module({
  controllers: [AuditController],
  imports: [AgentsModule, RunsModule, WorkspacesModule],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}

import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';
import { RunsModule } from '../runs';
import { WorkspacesModule } from '../workspaces';

@Module({
  controllers: [AuditController],
  imports: [RunsModule, WorkspacesModule],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}

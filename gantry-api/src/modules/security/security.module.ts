import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { RunsModule } from '../runs';
import { WorkspacesModule } from '../workspaces';
import { SecurityController } from './security.controller';
import { SecurityService } from './security.service';

@Module({
  controllers: [SecurityController],
  imports: [ActivityModule, RunsModule, WorkspacesModule],
  providers: [SecurityService],
  exports: [SecurityService],
})
export class SecurityModule {}

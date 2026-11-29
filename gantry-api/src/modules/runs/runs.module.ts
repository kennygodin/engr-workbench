import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { RunEventsStream } from '../events';
import { IdentityModule } from '../identity';
import { PreviewModule } from '../preview';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { RunsController } from './runs.controller';
import { RunsService } from './runs.service';

@Module({
  imports: [PreviewModule, ActivityModule, IdentityModule, WorkspacesModule],
  controllers: [RunsController],
  providers: [RunsService, RunEventsStream],
  exports: [RunsService],
})
export class RunsModule {}

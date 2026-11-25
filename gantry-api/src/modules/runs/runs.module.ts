import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity';
import { RunEventsStream } from '../events';
import { PreviewModule } from '../preview';
import { RunsController } from './runs.controller';
import { RunsService } from './runs.service';

@Module({
  imports: [PreviewModule, ActivityModule],
  controllers: [RunsController],
  providers: [RunsService, RunEventsStream],
  exports: [RunsService],
})
export class RunsModule {}

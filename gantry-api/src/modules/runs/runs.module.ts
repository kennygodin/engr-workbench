import { Module } from '@nestjs/common';
import { RunEventsStream } from '../events';
import { RunsController } from './runs.controller';
import { RunsService } from './runs.service';

@Module({
  controllers: [RunsController],
  providers: [RunsService, RunEventsStream],
  exports: [RunsService],
})
export class RunsModule {}

import { Module } from '@nestjs/common';
import { RunEventsStream } from '../events';
import { PreviewModule } from '../preview';
import { RunsController } from './runs.controller';
import { RunsService } from './runs.service';

@Module({
  imports: [PreviewModule],
  controllers: [RunsController],
  providers: [RunsService, RunEventsStream],
  exports: [RunsService],
})
export class RunsModule {}

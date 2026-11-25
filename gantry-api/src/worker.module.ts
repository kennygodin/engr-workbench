import { Module } from '@nestjs/common';
import { RootConfigModule } from './config';
import { LoggerModule } from './infrastructure/logger/logger.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { EventsModule } from './modules/events';
import { IndexingWorkerModule } from './modules/indexing';
import { PipelineWorkerModule } from './modules/pipeline';

/** Worker process (no HTTP): indexing and the change pipeline. */
@Module({
  imports: [
    RootConfigModule,
    LoggerModule,
    PrismaModule,
    RedisModule,
    QueueModule,
    EventsModule,
    IndexingWorkerModule,
    PipelineWorkerModule,
  ],
})
export class WorkerModule {}

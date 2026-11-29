import { Module } from '@nestjs/common';
import { RootConfigModule } from './config';
import { LoggerModule } from './infrastructure/logger/logger.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { EventsModule } from './modules/events';
import { IndexingWorkerModule } from './modules/indexing';
import { PipelineWorkerModule } from './modules/pipeline';
import { DeployWorkerModule } from './modules/deployments/deploy.worker.module';
import { AuditWorkerModule } from './modules/audit';
import { SecurityWorkerModule } from './modules/security';
import { TestsWorkerModule } from './modules/tests';
import { AutonomyWorkerModule } from './modules/autonomy/autonomy.worker.module';

/** Worker process (no HTTP): indexing, the change pipeline, audits and security scans. */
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
    AuditWorkerModule,
    DeployWorkerModule,
    SecurityWorkerModule,
    TestsWorkerModule,
    AutonomyWorkerModule,
  ],
})
export class WorkerModule {}

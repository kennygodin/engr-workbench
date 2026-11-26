import { Module } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { RootConfigModule } from './config';
import { LoggerModule } from './infrastructure/logger/logger.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { EventsModule } from './modules/events';
import { AuthModule, SessionGuard } from './modules/auth';
import { AlertsModule } from './modules/alerts';
import { GithubModule } from './modules/github';
import { HealthModule } from './modules/health/health.module';
import { IndexingModule } from './modules/indexing';
import { AuditModule } from './modules/audit';
import { SecurityModule } from './modules/security';
import { CatalogModule } from './modules/catalog';
import { ActivityModule } from './modules/activity';
import { ReposModule } from './modules/repos';
import { RunsModule } from './modules/runs';
import { RolloutModule } from './modules/rollout';
import { TestsModule } from './modules/tests';
import { AutonomyModule } from './modules/autonomy';
import { RequirementsModule } from './modules/requirements';
import { ApiRegistryModule } from './modules/api-registry';

/** API process: accepts requests and streams run events. Slow work goes to the worker through BullMQ. */
@Module({
  imports: [
    // Platform
    RootConfigModule,
    LoggerModule,
    PrismaModule,
    RedisModule,
    QueueModule,
    EventsModule,
    AuthModule,
    HealthModule,

    // Feature modules
    AlertsModule,
    GithubModule,
    ReposModule,
    IndexingModule,
    AuditModule,
    SecurityModule,
    CatalogModule,
    ActivityModule,
    RunsModule,
    RolloutModule,
    TestsModule,
    AutonomyModule,
    RequirementsModule,
    ApiRegistryModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: SessionGuard },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}

import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { redisConfig } from '../../config';
import { redisConnectionOptions } from '../redis/redis.module';
import { DEFAULT_JOB_OPTIONS, QUEUES } from './queue.constants';

const queues = BullModule.registerQueue(
  { name: QUEUES.INDEX },
  { name: QUEUES.PIPELINE },
  { name: QUEUES.AUDIT },
  { name: QUEUES.SECURITY },
  { name: QUEUES.RUNTIME_SECURITY },
  { name: QUEUES.TESTS },
  { name: QUEUES.REPO_SYNC },
  { name: QUEUES.DEPLOY },
);

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [redisConfig.KEY],
      useFactory: (config: ConfigType<typeof redisConfig>) => ({
        connection: redisConnectionOptions(config),
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    }),
    queues,
  ],
  exports: [queues],
})
export class QueueModule {}

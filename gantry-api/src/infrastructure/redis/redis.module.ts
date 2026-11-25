import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConfig } from '../../config';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

export function redisConnectionOptions(config: ConfigType<typeof redisConfig>) {
  return {
    host: config.host,
    port: config.port,
    password: config.password,
    // BullMQ needs this for its blocking commands.
    maxRetriesPerRequest: null,
  };
}

/** Redis is for queues and live event fan-out. Never the source of truth. */
@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [redisConfig.KEY],
      useFactory: (config: ConfigType<typeof redisConfig>) =>
        new Redis(redisConnectionOptions(config)),
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async onApplicationShutdown() {
    await this.redis.quit();
  }
}

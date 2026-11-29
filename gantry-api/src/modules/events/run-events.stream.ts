import {
  Inject,
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import Redis from 'ioredis';
import { Observable, Subject } from 'rxjs';
import { redisConfig } from '../../config';
import { redisConnectionOptions } from '../../infrastructure/redis/redis.module';
import { RunEventsService } from './run-events.service';
import { RUN_CHANNEL_PATTERN, type RunEventView } from './run-event.types';

/**
 * API side of the live log. One Redis subscription per process; each SSE client
 * gets the stored backlog first, then live events, with no gap and no duplicates.
 */
@Injectable()
export class RunEventsStream implements OnModuleInit, OnApplicationShutdown {
  private readonly subscriber: Redis;
  private readonly live = new Subject<RunEventView>();

  constructor(
    @Inject(redisConfig.KEY) config: ConfigType<typeof redisConfig>,
    private readonly events: RunEventsService,
  ) {
    this.subscriber = new Redis(redisConnectionOptions(config));
  }

  async onModuleInit() {
    this.subscriber.on('pmessage', (_pattern, _channel, payload: string) => {
      try {
        this.live.next(JSON.parse(payload) as RunEventView);
      } catch {
        // A malformed message must not take the subscriber down.
      }
    });
    await this.subscriber.psubscribe(RUN_CHANNEL_PATTERN);
  }

  async onApplicationShutdown() {
    this.live.complete();
    await this.subscriber.quit();
  }

  stream(runId: string, afterId?: string): Observable<RunEventView> {
    return new Observable<RunEventView>((subscriber) => {
      let lastId = afterId ? BigInt(afterId) : 0n;
      let backlogDone = false;
      const pending: RunEventView[] = [];

      const deliver = (event: RunEventView) => {
        const id = BigInt(event.id);
        if (id <= lastId) return;
        lastId = id;
        subscriber.next(event);
      };

      const liveSub = this.live.subscribe((event) => {
        if (event.runId !== runId) return;
        if (backlogDone) deliver(event);
        else pending.push(event);
      });

      this.events
        .list(runId, afterId)
        .then((backlog) => {
          backlog.forEach(deliver);
          backlogDone = true;
          pending.forEach(deliver);
          pending.length = 0;
        })
        .catch((error: unknown) => subscriber.error(error));

      return () => liveSub.unsubscribe();
    });
  }
}

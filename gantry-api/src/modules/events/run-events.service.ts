import { Inject, Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { REDIS_CLIENT } from '../../infrastructure/redis/redis.module';
import {
  runChannel,
  type RunEventInput,
  type RunEventView,
} from './run-event.types';

const MAX_MESSAGE = 4000;

/** Writes a run's live log: stored in Postgres, then fanned out through Redis to open SSE streams. */
@Injectable()
export class RunEventsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private readonly logger = new Logger(RunEventsService.name);

  /** Never throws: callers fire this and forget, and a log line must not crash the worker. */
  async emit(runId: string, input: RunEventInput): Promise<void> {
    try {
      await this.write(runId, input);
    } catch (error) {
      this.logger.warn(
        `Could not record event for run ${runId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async write(runId: string, input: RunEventInput): Promise<void> {
    const row = await this.prisma.runEvent.create({
      data: {
        runId,
        stepId: input.stepId,
        type: input.type,
        message: input.message.slice(0, MAX_MESSAGE),
        data: input.data as Prisma.InputJsonValue | undefined,
      },
    });
    const view = toView(row);
    await this.redis.publish(runChannel(runId), JSON.stringify(view));
  }

  async list(runId: string, afterId?: string): Promise<RunEventView[]> {
    const rows = await this.prisma.runEvent.findMany({
      where: {
        runId,
        ...(afterId ? { id: { gt: BigInt(afterId) } } : {}),
      },
      orderBy: { id: 'asc' },
      take: 5000,
    });
    return rows.map(toView);
  }
}

function toView(row: {
  id: bigint;
  runId: string;
  stepId: string | null;
  type: string;
  message: string;
  data: unknown;
  at: Date;
}): RunEventView {
  return {
    id: row.id.toString(),
    runId: row.runId,
    stepId: row.stepId,
    type: row.type,
    message: row.message,
    data: row.data,
    at: row.at.toISOString(),
  };
}

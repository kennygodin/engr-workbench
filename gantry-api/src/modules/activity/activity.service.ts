import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export type ActivityInput = {
  repoId: string;
  actor?: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  before?: Prisma.InputJsonValue | null;
  after?: Prisma.InputJsonValue | null;
};

/** Durable "who changed what, when" record (P5). */
@Injectable()
export class ActivityService {
  constructor(private readonly prisma: PrismaService) {}

  log(input: ActivityInput) {
    return this.prisma.activityLog.create({
      data: {
        repoId: input.repoId,
        actor: input.actor?.trim() || 'user',
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        summary: input.summary,
        before: input.before ?? Prisma.JsonNull,
        after: input.after ?? Prisma.JsonNull,
      },
    });
  }

  list(repoId: string, limit = 100) {
    return this.prisma.activityLog.findMany({
      where: { repoId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}

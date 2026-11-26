import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
  normalizeRole,
  roleForActorName,
  type HumanRole,
} from './approval-policy';

export type Identity = { id: string; name: string; role: HumanRole };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Auth-lite identity resolution. There is no login: callers name themselves, and
 * unknown names are enrolled with a default role. Use "checker" or "admin" to act
 * as an approver; "user" is the default maker for the demo.
 */
@Injectable()
export class IdentityService {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(value?: string | null): Promise<Identity> {
    const name = (value ?? '').trim() || 'user';
    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(UUID.test(name) ? [{ id: name }] : []),
          { name: { equals: name, mode: 'insensitive' } },
        ],
      },
    });
    if (existing) {
      return {
        id: existing.id,
        name: existing.name,
        role: normalizeRole(existing.role),
      };
    }
    const created = await this.prisma.user.create({
      data: { name: name.slice(0, 100), role: roleForActorName(name) },
    });
    return {
      id: created.id,
      name: created.name,
      role: normalizeRole(created.role),
    };
  }
}

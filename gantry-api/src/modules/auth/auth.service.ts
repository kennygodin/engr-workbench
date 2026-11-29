import {
  ConflictException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { User } from '../../generated/prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { normalizeRole } from '../identity/approval-policy';
import {
  parseBootstrapUsers,
  SESSION_TTL_MS,
  type SessionIdentity,
} from './auth-policy';
import { hashPassword, hashToken, newToken, verifyPassword } from './password';
import type { CreateUserDto } from './auth.dto';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PublicUser = {
  id: string;
  name: string;
  role: string;
  createdAt: Date;
};

function toIdentity(user: User): SessionIdentity {
  return { id: user.id, name: user.name, role: normalizeRole(user.role) };
}

@Injectable()
export class AuthService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  get requireFourEyes(): boolean {
    return this.config.get<boolean>('gantry.requireFourEyes') === true;
  }

  get demoMode(): boolean {
    return this.config.get<boolean>('gantry.authDemoMode') === true;
  }

  /** Accounts are seeded from AUTH_BOOTSTRAP_USERS; no credentials are checked in. */
  async onModuleInit(): Promise<void> {
    for (const account of parseBootstrapUsers(
      process.env.AUTH_BOOTSTRAP_USERS,
    )) {
      const existing = await this.findByUsername(account.name);
      const passwordHash = hashPassword(account.password);
      if (existing) {
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { role: account.role, passwordHash },
        });
      } else {
        await this.prisma.user.create({
          data: {
            name: account.name,
            role: account.role,
            passwordHash,
          },
        });
      }
    }
  }

  async login(username: string, password: string) {
    const user = await this.findByUsername(username);
    if (!user?.passwordHash || !verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid username or password');
    }
    const token = newToken();
    await this.prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    return { token, user: toIdentity(user) };
  }

  async identityForToken(token: string): Promise<SessionIdentity | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt.getTime() <= Date.now()) return null;
    return toIdentity(session.user);
  }

  async logout(token: string): Promise<void> {
    await this.prisma.session.deleteMany({
      where: { tokenHash: hashToken(token) },
    });
  }

  listUsers(): Promise<PublicUser[]> {
    return this.prisma.user.findMany({
      select: {
        id: true,
        name: true,
        role: true,
        createdAt: true,
      },
      orderBy: { name: 'asc' },
    });
  }

  async createUser(dto: CreateUserDto): Promise<PublicUser> {
    const name = dto.name.trim();
    if (await this.findByUsername(name)) {
      throw new ConflictException(`User "${name}" already exists`);
    }
    return this.prisma.user.create({
      data: {
        name,
        role: normalizeRole(dto.role),
        passwordHash: hashPassword(dto.password),
      },
      select: { id: true, name: true, role: true, createdAt: true },
    });
  }

  private findByUsername(value: string) {
    const name = (value ?? '').trim();
    return this.prisma.user.findFirst({
      where: {
        OR: [
          ...(UUID.test(name) ? [{ id: name }] : []),
          { name: { equals: name, mode: 'insensitive' as const } },
        ],
      },
    });
  }
}

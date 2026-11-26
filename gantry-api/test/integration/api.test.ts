/** HTTP integration: real Nest app, real Postgres sessions and real Redis health probe. */
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { AppModule } from '../../src/app.module';
import { hashPassword } from '../../src/modules/auth/password';
import type { Repo } from '../../src/generated/prisma/client';
import { PrismaService } from '../../src/infrastructure/prisma/prisma.service';

const run = process.env.GANTRY_INTEGRATION === '1' ? describe : describe.skip;

run('API integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let base: string;
  let repo: Repo;
  const suffix = randomUUID().slice(0, 8);
  const adminName = `it-admin-${suffix}`;
  const checkerName = `it-checker-${suffix}`;
  const password = 'integration-test-password';

  beforeAll(async () => {
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    await app.listen(0);
    const address = app.getHttpServer().address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}/api/v1`;
    prisma = app.get(PrismaService);
    await prisma.user.create({
      data: {
        name: adminName,
        role: 'admin',
        passwordHash: hashPassword(password),
      },
    });
    await prisma.user.create({
      data: {
        name: checkerName,
        role: 'checker',
        passwordHash: hashPassword(password),
      },
    });
    repo = await prisma.repo.create({
      data: {
        fullName: `integration/api-${suffix}`,
        url: `https://example.invalid/integration/api-${suffix}`,
        status: 'ready',
      },
    });
  });

  afterAll(async () => {
    if (!app) return;
    await prisma.repo.delete({ where: { id: repo.id } });
    await prisma.user.deleteMany({
      where: { name: { in: [adminName, checkerName] } },
    });
    await app.close();
  });

  async function login(name: string): Promise<string> {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: name, password }),
    });
    expect(response.status).toBe(201);
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('gantry_session=');
    return cookie.split(';')[0];
  }

  it('reports healthy with a live database and Redis', async () => {
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('rejects requests without a session and resolves the session identity', async () => {
    const anonymous = await fetch(`${base}/auth/me`);
    expect(anonymous.status).toBe(401);

    const cookie = await login(adminName);
    const me = await fetch(`${base}/auth/me`, { headers: { cookie } });
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ name: adminName, role: 'admin' });

    const logout = await fetch(`${base}/auth/logout`, {
      method: 'POST',
      headers: { cookie },
    });
    expect(logout.status).toBe(201);
    expect(
      (await fetch(`${base}/auth/me`, { headers: { cookie } })).status,
    ).toBe(401);
  });

  it('enforces server-side roles on user management', async () => {
    const checker = await login(checkerName);
    const forbidden = await fetch(`${base}/auth/users`, {
      method: 'POST',
      headers: { cookie: checker, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: `it-denied-${suffix}`,
        password,
        role: 'maker',
      }),
    });
    expect(forbidden.status).toBe(403);
    expect(
      await prisma.user.findFirst({ where: { name: `it-denied-${suffix}` } }),
    ).toBeNull();

    const admin = await login(adminName);
    const allowed = await fetch(`${base}/auth/users`, {
      method: 'POST',
      headers: { cookie: admin, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: `it-created-${suffix}`,
        password,
        role: 'maker',
      }),
    });
    expect(allowed.status).toBe(201);
    await prisma.user.deleteMany({
      where: { name: `it-created-${suffix}` },
    });
  });

  it('persists an authenticated repo update through Prisma', async () => {
    const cookie = await login(adminName);
    const updated = await fetch(`${base}/repos/${repo.id}`, {
      method: 'PATCH',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        healthCheckUrl: 'https://example.invalid/health',
      }),
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({
      healthCheckUrl: 'https://example.invalid/health',
    });
    expect(
      await prisma.repo.findUniqueOrThrow({ where: { id: repo.id } }),
    ).toMatchObject({ healthCheckUrl: 'https://example.invalid/health' });
  });
});

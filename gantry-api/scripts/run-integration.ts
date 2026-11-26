/** Starts throwaway Postgres/Redis, migrates, runs the API/worker integration suite, then tears everything down. */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(__dirname, '..');
const dbPort = process.env.TEST_DB_PORT ?? '5542';
const redisPort = process.env.TEST_REDIS_PORT ?? '6502';

const env: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: 'test',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ??
    `postgresql://gantry:gantry@127.0.0.1:${dbPort}/gantry_test`,
  REDIS_HOST: process.env.TEST_REDIS_HOST ?? '127.0.0.1',
  REDIS_PORT: process.env.TEST_REDIS_PORT ?? redisPort,
  TEST_SCHEDULER_TICK_MINUTES: '0',
  REPO_SYNC_INTERVAL_MINUTES: '0',
  RUNTIME_SECURITY_INTERVAL_MINUTES: '0',
  RECOMMENDATION_REFRESH_MINUTES: '0',
  AUTH_DEMO_MODE: 'false',
  GANTRY_INTEGRATION: '1',
};

function run(command: string, args: string[]): Promise<void> {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code, signal) => {
      if (code === 0) resolveRun();
      else
        reject(
          new Error(`${command} ${args.join(' ')} failed (${signal ?? code})`),
        );
    });
  });
}

const compose = [
  'compose',
  '-f',
  'docker-compose.test.yml',
  '-p',
  'gantry-integration',
];

async function main(): Promise<void> {
  try {
    await run('docker', [...compose, 'up', '-d', '--wait']);
    await run('bun', ['run', 'db:deploy']);
    await run('bun', ['test', 'test/integration']);
  } finally {
    if (process.env.KEEP_INFRA !== '1') {
      await run('docker', [...compose, 'down', '-v', '--remove-orphans']);
    }
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : error}\n`);
  process.exitCode = 1;
});

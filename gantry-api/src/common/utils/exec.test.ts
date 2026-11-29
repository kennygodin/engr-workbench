import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abortContext, exec } from './exec';

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const script = (pidFile: string) => `sleep 30 & echo $! > ${pidFile}; wait`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('exec', () => {
  test('a timeout kills the children too', async () => {
    const pidFile = join(mkdtempSync(join(tmpdir(), 'exec-')), 'pid');
    const result = await exec('bash', ['-c', script(pidFile)], {
      timeoutMs: 300,
    });
    expect(result.timedOut).toBe(true);
    await wait(100);
    expect(alive(Number(readFileSync(pidFile, 'utf8')))).toBe(false);
  });

  test('aborting the surrounding context stops the process', async () => {
    const pidFile = join(mkdtempSync(join(tmpdir(), 'exec-')), 'pid');
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 300);
    const result = await abortContext.run(controller.signal, () =>
      exec('bash', ['-c', script(pidFile)]),
    );
    expect(result.aborted).toBe(true);
    await wait(100);
    expect(alive(Number(readFileSync(pidFile, 'utf8')))).toBe(false);
  });

  test('runs normally without a signal', async () => {
    const result = await exec('echo', ['hi']);
    expect(result).toMatchObject({ code: 0, stdout: 'hi\n' });
    expect(result.timedOut).toBe(false);
  });

  test('passes a prompt larger than one argv entry on stdin', async () => {
    const big = 'x'.repeat(300_000);
    const result = await exec('cat', [], { stdin: big });
    expect(result.stdout.length).toBe(big.length);
  });
});

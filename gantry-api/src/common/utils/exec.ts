import { spawn } from 'node:child_process';
import { AsyncLocalStorage } from 'node:async_hooks';

export type ExecResult = {
  code: number;
  stdout: string;
  stderr: string;
  /** Killed because timeoutMs passed. */
  timedOut?: boolean;
  /** Killed because the abort signal fired (a cancelled run). */
  aborted?: boolean;
};

/**
 * Work started inside `abortContext.run(signal, …)` has every exec() in it killed when the
 * signal fires, without threading a signal through each call (used to stop cancelled runs).
 */
export const abortContext = new AsyncLocalStorage<AbortSignal>();

/** Children still running, so a worker shutdown can take them down with it. */
const running = new Set<number>();

function killGroup(pid: number | undefined, signal: NodeJS.Signals) {
  if (!pid) return;
  try {
    // Negative pid = the whole process group (npm, jest, opencode and their children).
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // already gone
    }
  }
}

process.once('exit', () => {
  for (const pid of running) killGroup(pid, 'SIGKILL');
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    for (const pid of running) killGroup(pid, 'SIGKILL');
    // Children run in their own group, so Ctrl-C no longer reaches them on its own. If
    // nothing else handles the signal, restore the default (exit) behaviour.
    if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
  });
}

/** Most output kept per stream. A noisy install can print far more than any caller needs. */
const MAX_OUTPUT_CHARS = 4_000_000;

/** Appends text and keeps only the newest MAX_OUTPUT_CHARS, since the end holds the result. */
function appendCapped(current: string, text: string) {
  const next = current + text;
  return next.length > MAX_OUTPUT_CHARS
    ? next.slice(next.length - MAX_OUTPUT_CHARS)
    : next;
}

export type ExecOptions = {
  cwd?: string;
  timeoutMs?: number;
  /** Written to the child's stdin, then closed. Use for long prompts instead of argv. */
  stdin?: string;
  /** Defaults to the signal of the surrounding abortContext, if any. */
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
  /** Called with each output line as it arrives, for live logs. */
  onLine?: (line: string, stream: 'stdout' | 'stderr') => void;
};

/** Runs a program without a shell. Arguments are never interpolated into a command string. */
export function exec(
  command: string,
  args: string[],
  options: ExecOptions = {},
): Promise<ExecResult> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      // Some CLIs (OpenCode) read $PWD instead of the real cwd, so keep them in sync.
      env: {
        ...process.env,
        ...(options.cwd ? { PWD: options.cwd } : {}),
        ...options.env,
      },
      stdio: [options.stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      // Its own process group, so a timeout or cancel can kill the children too.
      detached: true,
    });
    if (child.pid) running.add(child.pid);
    if (options.stdin !== undefined && child.stdin) {
      // The child may exit without reading it all; that is not an error here.
      child.stdin.on('error', () => undefined);
      child.stdin.end(options.stdin);
    }
    let timedOut = false;
    let aborted = false;
    const stop = () => {
      killGroup(child.pid, 'SIGTERM');
      // A stuck process can ignore SIGTERM; make sure it dies.
      setTimeout(() => killGroup(child.pid, 'SIGKILL'), 5000).unref();
    };
    const signal = options.signal ?? abortContext.getStore();
    const onAbort = () => {
      aborted = true;
      stop();
    };
    if (signal?.aborted) onAbort();
    else signal?.addEventListener('abort', onAbort, { once: true });
    let stdout = '';
    let stderr = '';
    const buffers = { stdout: '', stderr: '' };

    const handle = (stream: 'stdout' | 'stderr') => (chunk: Buffer) => {
      const text = chunk.toString();
      if (stream === 'stdout') stdout = appendCapped(stdout, text);
      else stderr = appendCapped(stderr, text);
      if (!options.onLine) return;
      buffers[stream] += text;
      // Progress output (git, npm) rewrites one line with \r; treat that as a new line too.
      const lines = buffers[stream].split(/\r|\n/);
      buffers[stream] = lines.pop() ?? '';
      for (const line of lines) options.onLine(line, stream);
    };
    child.stdout?.on('data', handle('stdout'));
    child.stderr?.on('data', handle('stderr'));

    const timer = options.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          stop();
        }, options.timeoutMs)
      : undefined;
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (child.pid) running.delete(child.pid);
    };

    child.on('error', (error) => {
      cleanup();
      reject(error);
    });
    child.on('close', (code) => {
      cleanup();
      if (options.onLine) {
        if (buffers.stdout) options.onLine(buffers.stdout, 'stdout');
        if (buffers.stderr) options.onLine(buffers.stderr, 'stderr');
      }
      resolvePromise({ code: code ?? 1, stdout, stderr, timedOut, aborted });
    });
  });
}

/** Like exec, but throws with the command's output when it exits non-zero. */
export async function execOrThrow(
  command: string,
  args: string[],
  options: ExecOptions = {},
): Promise<string> {
  const result = await exec(command, args, options);
  if (result.code !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.code}): ${(result.stderr || result.stdout).trim().slice(-2000)}`,
    );
  }
  return result.stdout.trim();
}

/** Last part of a long output, for prompts and storage. */
export function tail(text: string, maxChars = 8000) {
  return text.length > maxChars ? `…${text.slice(-maxChars)}` : text;
}

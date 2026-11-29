import { spawn } from 'node:child_process';

export type ExecResult = { code: number; stdout: string; stderr: string };

export type ExecOptions = {
  cwd?: string;
  timeoutMs?: number;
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
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const buffers = { stdout: '', stderr: '' };

    const handle = (stream: 'stdout' | 'stderr') => (chunk: Buffer) => {
      const text = chunk.toString();
      if (stream === 'stdout') stdout += text;
      else stderr += text;
      if (!options.onLine) return;
      buffers[stream] += text;
      // Progress output (git, npm) rewrites one line with \r; treat that as a new line too.
      const lines = buffers[stream].split(/\r|\n/);
      buffers[stream] = lines.pop() ?? '';
      for (const line of lines) options.onLine(line, stream);
    };
    child.stdout.on('data', handle('stdout'));
    child.stderr.on('data', handle('stderr'));

    const timer = options.timeoutMs
      ? setTimeout(() => {
          child.kill('SIGTERM');
          // A stuck process can ignore SIGTERM; make sure it dies.
          setTimeout(() => child.kill('SIGKILL'), 5000).unref();
        }, options.timeoutMs)
      : undefined;

    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (options.onLine) {
        if (buffers.stdout) options.onLine(buffers.stdout, 'stdout');
        if (buffers.stderr) options.onLine(buffers.stderr, 'stderr');
      }
      resolvePromise({ code: code ?? 1, stdout, stderr });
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

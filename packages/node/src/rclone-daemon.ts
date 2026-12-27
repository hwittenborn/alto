import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname } from 'node:path';
import { RcloneClient } from '@alto/core';
import { rcFetch } from './rc-fetch.ts';

export interface RcloneDaemonOptions {
  /** Path to the rclone binary. Default: `rclone` from PATH. */
  binary?: string;
  /** rclone.conf to use. */
  configPath: string;
  /** Cache directory for rclone. */
  cacheDir?: string;
  /** File to append rclone's log output to. */
  logFile?: string;
  /**
   * Where to record the daemon's pid. A daemon left behind by a previous run
   * that crashed (rclone doesn't notice its parent dying) is stopped on start.
   */
  pidFile?: string;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

/** Stop an rclone daemon recorded in `pidFile` that still uses `configPath`. */
function killStaleDaemon(pidFile: string, configPath: string): void {
  let pid: number;
  try {
    pid = Number.parseInt(readFileSync(pidFile, 'utf8'), 10);
  } catch {
    return;
  }
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    // Only kill the process if it's really our daemon and not a recycled pid.
    const cmdline = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
    if (cmdline.includes('rcd') && cmdline.includes(`--config=${configPath}`)) {
      process.kill(pid, 'SIGTERM');
    }
  } catch {
    // Not running anymore (or not inspectable).
  }
}

/**
 * A private `rclone rcd` instance, listening on a random localhost port and
 * protected by random credentials, that lives as long as the app.
 */
export class RcloneDaemon {
  readonly client: RcloneClient;
  private readonly process: ChildProcess;
  private exited = false;

  private constructor(process: ChildProcess, client: RcloneClient) {
    this.process = process;
    this.client = client;
    process.once('exit', () => (this.exited = true));
  }

  static async start(options: RcloneDaemonOptions): Promise<RcloneDaemon> {
    const port = await freePort();
    const user = 'alto';
    const pass = randomBytes(24).toString('hex');
    const url = `http://127.0.0.1:${port}/`;
    mkdirSync(dirname(options.configPath), { recursive: true });
    if (options.pidFile) killStaleDaemon(options.pidFile, options.configPath);

    const args = [
      'rcd',
      `--rc-addr=127.0.0.1:${port}`,
      `--rc-user=${user}`,
      `--rc-pass=${pass}`,
      `--config=${options.configPath}`,
      // Finished async jobs (e.g. OAuth logins) must stay queryable for a while.
      '--rc-job-expire-duration=10m',
      '--use-json-log',
      '--log-level=NOTICE',
      ...(options.cacheDir ? [`--cache-dir=${options.cacheDir}`] : []),
    ];

    const binary = options.binary ?? 'rclone';
    const child = spawn(binary, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, RCLONE_PASSWORD_COMMAND: '' },
    });

    const { pidFile } = options;
    if (pidFile && child.pid) {
      mkdirSync(dirname(pidFile), { recursive: true });
      writeFileSync(pidFile, String(child.pid));
      child.once('exit', () => rmSync(pidFile, { force: true }));
    }

    let output = '';
    const collect = (chunk: Buffer) => {
      if (output.length < 16_384) output += chunk.toString();
    };
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);
    if (options.logFile) {
      mkdirSync(dirname(options.logFile), { recursive: true });
      const log = createWriteStream(options.logFile, { flags: 'a' });
      child.stdout?.pipe(log);
      child.stderr?.pipe(log);
    }

    const client = new RcloneClient({ url, user, pass, fetch: rcFetch });
    const daemon = new RcloneDaemon(child, client);

    const spawnError = new Promise<never>((_, reject) => {
      child.once('error', (err: NodeJS.ErrnoException) => {
        let message = `Unable to start rclone: ${err.message}`;
        // EACCES: it's a folder, or a file that isn't executable.
        if (binary.includes('/') && ['ENOENT', 'EACCES'].includes(err.code ?? '')) {
          message = `There's no rclone executable at ${binary}.`;
        } else if (err.code === 'ENOENT') {
          message = "Alto needs rclone, but it isn't installed. Install rclone, then open Alto again.";
        }
        reject(new Error(message));
      });
      child.once('exit', (code) => reject(new Error(`rclone exited during startup (code ${code}).\n${output.trim()}`)));
    });
    spawnError.catch(() => {});

    await Promise.race([client.waitUntilReady(15_000), spawnError]);
    return daemon;
  }

  onExit(listener: (code: number | null) => void): void {
    this.process.once('exit', listener);
  }

  /** Ask rclone to quit, killing it if it doesn't within `timeout` ms. */
  async stop(timeout = 3000): Promise<void> {
    if (this.exited) return;
    const exited = new Promise<void>((resolve) => this.process.once('exit', () => resolve()));
    await this.client.quit().catch(() => {});
    const timer = setTimeout(() => this.process.kill('SIGKILL'), timeout);
    await exited;
    clearTimeout(timer);
  }
}

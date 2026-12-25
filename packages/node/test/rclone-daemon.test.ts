import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { RcloneDaemon } from '../src/rclone-daemon.ts';

const configPath = join(tmpdir(), 'alto-no-rclone.conf');

afterEach(() => vi.unstubAllEnvs());

it("says when rclone isn't installed", async () => {
  vi.stubEnv('PATH', '/nonexistent');
  await expect(RcloneDaemon.start({ configPath })).rejects.toThrow("it isn't installed");
});

it.each(['/nonexistent/rclone', tmpdir()])("says when there's no rclone executable at %s", async (binary) => {
  const start = RcloneDaemon.start({ binary, configPath });
  await expect(start).rejects.toThrow(`There's no rclone executable at ${binary}.`);
});

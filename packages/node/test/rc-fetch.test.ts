import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { RcloneClient } from '@alto/core';
import { afterEach, expect, it, vi } from 'vitest';
import { rcFetch } from '../src/rc-fetch.ts';

let stop = () => {};
afterEach(() => stop());

async function clientOf(answer: RequestListener) {
  const server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  stop = () => void server.close().closeAllConnections();
  return new RcloneClient({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, fetch: rcFetch });
}

it('passes on what is asked and answered', async () => {
  const client = await clientOf(async (req, res) => {
    const body = Buffer.concat(await req.toArray()).toString();
    res.statusCode = req.url === '/fails' ? 500 : 200;
    res.end(req.url === '/fails' ? '{"error":"no space left"}' : JSON.stringify({ url: req.url, body }));
  });
  expect(await client.call('rc/noop', { name: 'é' })).toEqual({ url: '/rc/noop', body: '{"name":"é"}' });
  await expect(client.call('fails')).rejects.toMatchObject({ message: 'no space left', status: 500 });
});

it('stops the call when aborted', async () => {
  const closed = vi.fn();
  const abort = new AbortController();
  const client = await clientOf((_req, res) => {
    res.on('close', closed);
    abort.abort();
  });
  await expect(client.call('operations/copyfile', {}, { signal: abort.signal })).rejects.toThrow(/abort/i);
  await vi.waitFor(() => expect(closed).toHaveBeenCalled());
});

it('says why rclone could not be reached', async () => {
  const client = await clientOf((req) => req.socket.destroy());
  await expect(client.call('rc/noop')).rejects.toMatchObject({ message: /hang up|ECONNRESET/, status: 0 });
});

import { request } from 'node:http';
import { Readable } from 'node:stream';
import type { RcloneRequest } from '@alto/core';

/**
 * `fetch` for rclone, without a time limit. rclone only answers once a call is
 * done, which can take hours with a large file, and Node's own `fetch` gives
 * up after 5 minutes without an answer.
 */
export function rcFetch(url: string, { body, ...options }: RcloneRequest): Promise<Response> {
  return new Promise((resolve, reject) => {
    request(url, options, (res) => {
      resolve(new Response(Readable.toWeb(res) as ReadableStream, { status: res.statusCode }));
    })
      .on('error', reject)
      .end(body);
  });
}

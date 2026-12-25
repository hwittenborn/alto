import { describe, expect, it } from 'vitest';
import { RcloneError, rcloneErrorKind } from '../src/rclone/client.ts';

describe('RcloneError', () => {
  it('tells a missing directory from other things that are not found', () => {
    expect(new RcloneError('operations/list', 'error in ListJSON: directory not found', 404).isDirNotFound).toBe(true);
    expect(new RcloneError('operations/list', 'File not found: 0ABC', 404).isDirNotFound).toBe(false);
  });

  it('doesn’t take losing a shared drive for its files being gone', () => {
    const message = "couldn't list directory: googleapi: Error 404: Shared drive not found: 0ABC, notFound";
    expect(new RcloneError('operations/stat', message, 500).isNotFound).toBe(false);
  });
});

describe('rcloneErrorKind', () => {
  it.each([
    ["couldn't fetch token: invalid_grant: maybe token expired?", 'auth'],
    ['HTTP error 401 (401 Unauthorized) returned body: ""', 'auth'],
    ['expired_access_token/', 'auth'],
    ['InvalidAuthenticationToken: Lifetime validation failed', 'auth'],
    ["couldn't fetch token: Post https://example.com: dial tcp: i/o timeout", 'connect'],
    ['tls: failed to verify certificate: x509: certificate has expired', 'tls'],
    ['googleapi: Error 403: User Rate Limit Exceeded, userRateLimitExceeded', null],
    ["googleapi: Error 403: The user's Drive storage quota has been exceeded", null],
    ['open /storage/emulated/0/tokens.txt: permission denied', null],
    ['error reading source directory: login-notes: input/output error', null],
    ['item 7401 failed: internal error', null],
  ])('%s', (message, kind) => expect(rcloneErrorKind(message)).toBe(kind));
});

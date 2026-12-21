#!/usr/bin/env node
// Replace the Snap Store listing's banner and screenshots with the website's
// pictures, when they've changed.
//
// Usage: node scripts/snap-listing.mjs <dir> [--dry-run]
//
// <dir> holds the website's pictures (apps/website/out/media). Needs
// SNAPCRAFT_STORE_CREDENTIALS from `snapcraft export-login`.
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SNAP_ID = 'cutBsEVrLzSI6MJzxLv3DnLrWjjHIbH8'; // alto
const URL = `https://dashboard.snapcraft.io/dev/api/snaps/${SNAP_ID}/binary-metadata`;

// In the order the listing shows them.
const MEDIA = [
  ['banner', 'snap-banner.png'],
  ['screenshot', 'snap-screenshot-1.png'],
  ['screenshot', 'snap-screenshot-2.png'],
  ['screenshot', 'snap-screenshot-3.png'],
  ['screenshot', 'snap-screenshot-4.png'],
  ['screenshot', 'snap-screenshot-5.png'],
];

// A v1 macaroon is a run of packets: a 4-digit hex length (counting itself),
// then `key value\n`.
function parsePackets(serialized) {
  const bytes = Buffer.from(serialized, 'base64url');
  const packets = [];
  for (let i = 0; i < bytes.length;) {
    const length = parseInt(bytes.subarray(i, i + 4).toString(), 16);
    const body = bytes.subarray(i + 4, i + length - 1);
    const space = body.indexOf(0x20);
    packets.push([body.subarray(0, space).toString(), body.subarray(space + 1)]);
    i += length;
  }
  return packets;
}

function serializePackets(packets) {
  return Buffer.concat(
    packets.map(([key, value]) => {
      const body = Buffer.concat([Buffer.from(`${key} `), value, Buffer.from('\n')]);
      return Buffer.concat([Buffer.from((body.length + 4).toString(16).padStart(4, '0')), body]);
    }),
  ).toString('base64url');
}

const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

// What craft-store sends: the root macaroon, and the discharge bound to it
// (its signature replaced by HMAC(0, HMAC(0, root's) || HMAC(0, its own))).
function authorization() {
  const creds = JSON.parse(Buffer.from(process.env.SNAPCRAFT_STORE_CREDENTIALS ?? '', 'base64').toString());
  if (creds.t !== 'u1-macaroon')
    throw new Error("SNAPCRAFT_STORE_CREDENTIALS isn't a login from `snapcraft export-login`");
  const { r: root, d: discharge } = creds.v;
  const signature = (packets) => packets.find(([key]) => key === 'signature')[1];
  const dischargePackets = parsePackets(discharge);
  const zero = Buffer.alloc(32);
  const bound = hmac(
    zero,
    Buffer.concat([hmac(zero, signature(parsePackets(root))), hmac(zero, signature(dischargePackets))]),
  );
  const boundPackets = dischargePackets.map(([key, value]) => [key, key === 'signature' ? bound : value]);
  return `Macaroon root=${root}, discharge=${serializePackets(boundPackets)}`;
}

async function request(method, init = {}) {
  const response = await fetch(URL, { method, ...init });
  if (!response.ok) throw new Error(`${method} ${URL}: ${response.status}\n${await response.text()}`);
  return response.json();
}

const [dir, flag] = process.argv.slice(2);
if (!dir) throw new Error('Usage: node scripts/snap-listing.mjs <dir> [--dry-run]');
const headers = { Authorization: authorization(), Accept: 'application/json' };

const current = await request('GET', { headers });
const pictures = MEDIA.map(([type, filename], i) => {
  const data = readFileSync(join(dir, filename));
  return { key: `${type}-${i}`, type, filename, hash: createHash('sha256').update(data).digest('hex'), data };
});
const listed = current.filter((m) => m.type !== 'icon');
console.log('Now:', listed.map((m) => `${m.type} ${m.filename}`).join(', ') || 'none');

const same =
  listed.length === pictures.length &&
  listed.every((m, i) => m.type === pictures[i].type && m.hash === pictures[i].hash);
if (same) {
  console.log('The pictures are the same: nothing to change.');
} else if (flag === '--dry-run') {
  console.log('Would replace them with:', pictures.map((p) => `${p.type} ${p.filename}`).join(', '));
} else {
  // A PUT replaces everything it isn't given, so the icon (snapcraft.yaml's) goes back as it is.
  const info = [
    ...current.filter((m) => m.type === 'icon'),
    ...pictures.map(({ key, type, filename, hash }) => ({ key, type, filename, hash })),
  ];
  const form = new FormData();
  form.append('info', JSON.stringify(info));
  for (const p of pictures) form.append(p.key, new Blob([p.data], { type: 'image/png' }), p.filename);
  await request('PUT', { headers, body: form });
  console.log('Replaced them with:', pictures.map((p) => `${p.type} ${p.filename}`).join(', '));
}

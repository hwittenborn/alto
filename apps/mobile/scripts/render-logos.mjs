#!/usr/bin/env node
// Render the providers' logos to assets/providers/<iconSlug>.png, from the same
// SVGs the desktop app shows: Android can't draw SVGs itself. The PNGs are
// checked in, so run this again when a logo changes.
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SIZE = 192;
const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(app, 'assets', 'providers');
const logos = join(app, '..', '..', 'assets', 'logos');
const require = createRequire(import.meta.url);

/** An icon from an Iconify set, in white where it leaves the color to the page. */
function iconify(set, name) {
  const icons = require(`@iconify-json/${set}/icons.json`);
  const { body, width = icons.width ?? 16, height = icons.height ?? 16 } = icons.icons[name];
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body.replaceAll('currentColor', '#fff')}</svg>`;
}

const LOGOS = {
  'dropbox-light': iconify('selfhst', 'dropbox-light'),
  'google-drive': readFileSync(join(logos, 'google-drive.svg'), 'utf8'),
  jottacloud: readFileSync(join(logos, 'jottacloud.svg'), 'utf8').replaceAll('currentColor', '#fff'),
  'microsoft-onedrive': iconify('selfhst', 'microsoft-onedrive'),
  nextcloud: iconify('simple-icons', 'nextcloud'),
  'owncloud-light': iconify('selfhst', 'owncloud-light'),
  'proton-drive': iconify('selfhst', 'proton-drive'),
};

mkdirSync(out, { recursive: true });
for (const [slug, svg] of Object.entries(LOGOS)) {
  await sharp(Buffer.from(svg), { density: 600 })
    .resize(SIZE, SIZE, { fit: 'contain', background: '#0000' })
    .png()
    .toFile(join(out, `${slug}.png`));
}

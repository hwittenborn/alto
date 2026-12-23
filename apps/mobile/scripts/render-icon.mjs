#!/usr/bin/env node
// Render the app's icon to assets/icon, and the one in its notifications to the
// Android module, from assets/icons/com.hunterwittenborn.Alto.Android.svg.
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(app, 'assets', 'icon');
const icon = readFileSync(join(app, '..', '..', 'assets', 'icons', 'com.hunterwittenborn.Alto.Android.svg'), 'utf8');

/** What `pattern` finds in the icon. */
function find(pattern) {
  const found = pattern.exec(icon);
  if (!found) throw new Error(`The icon has nothing like ${pattern}.`);
  return found;
}
const part = (id) => find(new RegExp(`<g id="${id}"[^>]*>(.*?)</g>`, 's'))[1];
const [background] = find(/<rect id="background"[^>]*>/);
const [place] = find(/<g transform="[^"]*">/);
const [svg] = find(/<svg[^>]*>/);

/** Themed icons and notifications only use the shape, so gaps keep the clouds apart. */
const GAP = 4;
const cloud = (shape) => `<g stroke="#000" stroke-width="${GAP * 2}">${shape}</g><g fill="#fff">${shape}</g>`;
const SHAPE = `
  <mask id="shape" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128">
    ${cloud(part('right'))}${cloud(part('left'))}${cloud(part('front') + part('puff'))}${part('arrows')}
  </mask>
  <rect width="128" height="128" fill="#fff" mask="url(#shape)"/>`;

const render = (size, content, file) =>
  sharp(Buffer.from(content), { density: 1200 }).resize(size, size).png().toFile(file);
const layer = (name, content) => render(1024, content, join(out, `${name}.png`));

mkdirSync(out, { recursive: true });
await layer('icon', icon);
await layer('foreground', icon.replace(background, ''));
await layer('background', icon.replace(/<g transform=.*<\/g>/s, ''));
await layer('monochrome', `${svg}${place}${SHAPE}</g></svg>`);

// 24dp on the densest screens. Android scales it down for the others.
const drawables = join(app, 'modules/alto-android/android/src/main/res/drawable-xxxhdpi');
mkdirSync(drawables, { recursive: true });
await render(
  96,
  `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 -1 128 128">${SHAPE}</svg>`,
  join(drawables, 'alto_notification.png'),
);

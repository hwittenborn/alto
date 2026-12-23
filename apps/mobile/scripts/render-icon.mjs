#!/usr/bin/env node
// Render the app's icon to assets/icon, and the one in its notifications to the
// Android module, from Alto's own.
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(app, 'assets', 'icon');
const source = readFileSync(join(app, '..', '..', 'assets', 'icons', 'com.hunterwittenborn.Alto.svg'), 'utf8');
/** Alto's front cloud is white, so it needs a color behind it (app.json has the same). */
const BACKGROUND = '#cfe2f9';

/** Android draws a layer 108 units wide and never crops the circle of 66 in the middle. */
const LAYER = 1024;
const LOGO = Math.round((LAYER * 47) / 108);

/** The arrows are the last path: everything else is the clouds. */
const arrows = source.slice(source.lastIndexOf('<path'), source.lastIndexOf('</svg>'));
const drawing = (svg) => sharp(Buffer.from(svg), { density: 1200 }).png().toBuffer();
const whole = await drawing(source);
const arrowsAlone = await drawing(source.slice(0, source.indexOf('<linearGradient')) + arrows + '</svg>');
/** Cut both to the logo's own outline, so they stay lined up. */
const { info } = await sharp(whole).trim().toBuffer({ resolveWithObject: true });
const area = { left: -info.trimOffsetLeft, top: -info.trimOffsetTop, width: info.width, height: info.height };
const fit = (image) =>
  sharp(image).extract(area).resize(LOGO, LOGO, { fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
const logo = await fit(whole);

const layer = (input, background) =>
  sharp({ create: { width: LAYER, height: LAYER, channels: 4, background } })
    .composite([{ input }])
    .png();

mkdirSync(out, { recursive: true });
await layer(logo.data, '#0000').toFile(join(out, 'foreground.png'));
await layer(logo.data, BACKGROUND).toFile(join(out, 'icon.png'));
// Themed icons only use the shape: the phone picks the color.
const { width, height } = logo.info;
const shape = await sharp({ create: { width, height, channels: 4, background: '#fff' } })
  .composite([
    { input: logo.data, blend: 'dest-in' },
    { input: (await fit(arrowsAlone)).data, blend: 'dest-out' },
  ])
  .png()
  .toBuffer();
await layer(shape, '#0000').toFile(join(out, 'monochrome.png'));

// 24dp on the densest screens. Android scales it down for the others.
const drawables = join(app, 'modules/alto-android/android/src/main/res/drawable-xxxhdpi');
mkdirSync(drawables, { recursive: true });
await sharp(shape)
  .resize(96, 96, { fit: 'contain', background: '#0000' })
  .png()
  .toFile(join(drawables, 'alto_notification.png'));

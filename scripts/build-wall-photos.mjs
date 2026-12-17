#!/usr/bin/env node
/**
 * The photographs that float behind the home camera and drift behind the two
 * sign-in pages, written to src/data/wall-photos.json:
 *
 *   photos  each one's path and shape (width over height)
 *   sheet   all of them at 16 by 16 pixels in one tiny inlined image, shown
 *           stretched and soft until the real photograph lands, so there is
 *           never a blank tile
 *
 * Run `npm run wall-photos` after changing the list and commit the result.
 * `--check` fails the build when the two disagree.
 */
import sharp from 'sharp';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'src/data/wall-photos.json');
const CELL = 16;
const COLS = 6;

// In order: neighbours here sit near each other on the page, so colours and
// subjects alternate. The home page takes them from the top.
const PHOTOS = [
  'weddings/passionate-kiss-by-sea',
  'portraits/red-gown-poppy-field',
  'weddings/loving-wedding-embrace-bw',
  'portraits/blue-gown-majesty-glacier',
  'weddings/wedding-kiss-pink-sunset',
  'portraits/elegant-black-woman-red-flower',
  'maternity/couples-beach-baby-bump-moment',
  'weddings/elegant-bride-flowing-veil',
  'family/father-kids-autumn-park',
  'weddings/sparkler-tunnel-exit',
  'portraits/magnolia-pink-sweater',
  'weddings/lotus-pond-reflection-newlyweds',
  'proposals/lantern-festival-kiss',
  'family/newborn-peace-basket',
  'weddings/bride-tossing-ring',
  'weddings/park-sunset-embrace',
  'maternity/flowing-gown-maternity-sea',
  'weddings/floral-wedding-kiss',
  'weddings/bride-fitted-dress-ocean',
  'portraits/woman-hat-poppy-field-chair',
  'weddings/bride-groom-under-veil-smiles',
  'weddings/kiss-brick-tower',
  'family/daughters-kissing-mom-autumn',
  'weddings/mirrored-arch-kiss',
  'portraits/walking-tulip-path-bouquet',
  'weddings/newlyweds-pier-ocean',
  'weddings/elegant-bride-portrait-light-play',
  'maternity/maternity-lace-dress-ocean',
  'weddings/seaside-wedding-vows',
  'family/autumn-leaf-play-family',
  'weddings/winged-couple-fantasy-portrait',
  'weddings/bride-groom-ocean-mountains',
  'family/mother-holding-baby-home',
  'weddings/bride-groom-embrace-veil-bw',
  'maternity/husband-hugging-pregnant-red-dress',
  'weddings/newlyweds-panoramic-ocean-mountains',
];

const fileOf = (id) => join(root, 'public/assets/photos', `${id}.webp`);
const missing = PHOTOS.filter((id) => !existsSync(fileOf(id)));
if (missing.length) {
  console.error(`[wall-photos] not in public/assets/photos: ${missing.join(', ')}`);
  process.exit(1);
}

const photos = [];
for (const id of PHOTOS) {
  const { width, height, orientation } = await sharp(fileOf(id)).metadata();
  const ratio = (orientation ?? 1) >= 5 ? height / width : width / height;
  photos.push({ src: `/assets/photos/${id}.webp`, ratio: Math.round(ratio * 1000) / 1000 });
}

if (process.argv.includes('--check')) {
  const have = JSON.parse(readFileSync(OUT, 'utf8'));
  if (JSON.stringify(have.photos) !== JSON.stringify(photos) || have.cols !== COLS) {
    console.error('[wall-photos] src/data/wall-photos.json is out of date. Run: npm run wall-photos');
    process.exit(1);
  }
  console.log(`[wall-photos] ${photos.length} photographs, up to date.`);
  process.exit(0);
}

const rows = Math.ceil(PHOTOS.length / COLS);
const cells = await Promise.all(
  PHOTOS.map(async (id, i) => ({
    input: await sharp(fileOf(id)).rotate().resize(CELL, CELL, { fit: 'fill' }).png().toBuffer(),
    left: (i % COLS) * CELL,
    top: Math.floor(i / COLS) * CELL,
  })),
);
const sheet = await sharp({ create: { width: COLS * CELL, height: rows * CELL, channels: 3, background: '#e8e0d4' } })
  .composite(cells)
  .webp({ quality: 60 })
  .toBuffer();
writeFileSync(OUT, `${JSON.stringify({ cols: COLS, rows, photos, sheet: `data:image/webp;base64,${sheet.toString('base64')}` }, null, 2)}\n`);
console.log(`[wall-photos] ${photos.length} photographs, sheet ${sheet.length} bytes.`);

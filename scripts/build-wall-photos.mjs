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
 * And src/data/soft-photos.json: a 24 pixel stand-in for every photograph that
 * opens a page or plays on the home camera, shown the same way while the real
 * one is still on its way.
 *
 * And src/data/gallery-covers.json: the cover of each gallery on /gallery
 * (src/components/GalleryCovers.tsx), with its gallery, its shape, its width,
 * where its subject is and the one colour that stands in for it until it lands.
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
const SOFT = join(root, 'src/data/soft-photos.json');
const COVERS = join(root, 'src/data/gallery-covers.json');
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

// The covers on /gallery, one per open gallery. Upright photographs suit a
// cover best: on a phone it fills the whole screen. Each has to be in git
// (public/assets/photos), since this runs before the build fetches the rest.
const COVER_PHOTOS = [
  'weddings/winged-couple-fantasy-portrait',
  'portraits/blue-gown-majesty-glacier',
  'maternity/maternity-lace-dress-ocean',
  'family/jungle-family-adventure',
  'proposals/lantern-festival-kiss',
];

const read = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
const softPaths = [
  ...new Set([
    ...Object.keys(read('src/data/hero-framing.json')),
    ...read('src/data/hero-slides.json').flatMap((s) => [s.url, s.mobileUrl].filter(Boolean)),
  ]),
].sort();

const fileOf = (id) => join(root, 'public/assets/photos', `${id}.webp`);
const missing = [...PHOTOS, ...COVER_PHOTOS].filter((id) => !existsSync(fileOf(id)));
if (missing.length) {
  console.error(`[wall-photos] not in public/assets/photos: ${missing.join(', ')}`);
  process.exit(1);
}

const measure = async (id) => {
  const { width, height, orientation } = await sharp(fileOf(id)).metadata();
  const ratio = (orientation ?? 1) >= 5 ? height / width : width / height;
  return { src: `/assets/photos/${id}.webp`, ratio: Math.round(ratio * 1000) / 1000 };
};
const photos = [];
for (const id of PHOTOS) photos.push(await measure(id));
// Where the subject is, as a CSS object-position. A wide photograph in a tall
// phone card, or a tall one in a wide tile, keeps only a slice of itself, and
// the middle slice is often the wrong one (the bride in the veil photograph
// stands at the far left). sharp's attention crop finds the part a person
// looks at first: cut a tall slice to get the x, a wide one to get the y.
// Where the attention crop guessed wrong, checked by eye on each cover cut to a
// phone's whole screen and to a cover on a computer.
const FOCUS = {
  'portraits/blue-gown-majesty-glacier': '50% 22%',
};
const focusOf = async (id, ratio) => {
  if (FOCUS[id]) return FOCUS[id];
  const at = async (w, h) =>
    (await sharp(fileOf(id)).rotate().resize({ width: w, height: h, fit: 'cover', position: sharp.strategy.attention })
      .toBuffer({ resolveWithObject: true })).info;
  // A slice that loses under a fifth of the photograph stays centred: there the
  // attention crop is splitting hairs, and a centred one is the safer guess.
  const pct = (offset, spare, whole) =>
    spare > whole / 5 ? Math.min(100, Math.round((Math.abs(offset ?? 0) / spare) * 100)) : 50;
  const tall = 400 * ratio;
  const wide = 640 / ratio;
  const x = pct((await at(240, 400)).cropOffsetLeft, tall - 240, tall);
  const y = pct((await at(640, 400)).cropOffsetTop, wide - 400, wide);
  return `${x}% ${y}%`;
};
const covers = [];
for (const id of COVER_PHOTOS) {
  const [r, g, b] = await sharp(fileOf(id)).resize(1, 1, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const { width, height, orientation } = await sharp(fileOf(id)).metadata();
  const shape = await measure(id);
  covers.push({
    category: id.split('/')[0],
    ...shape,
    width: (orientation ?? 1) >= 5 ? height : width,
    focus: await focusOf(id, shape.ratio),
    tint: `rgb(${r}, ${g}, ${b})`,
  });
}

if (process.argv.includes('--check')) {
  const have = JSON.parse(readFileSync(OUT, 'utf8'));
  if (JSON.stringify(have.photos) !== JSON.stringify(photos) || have.cols !== COLS) {
    console.error('[wall-photos] src/data/wall-photos.json is out of date. Run: npm run wall-photos');
    process.exit(1);
  }
  // Not the tint: a different sharp may round it differently, and it only has to be close.
  const shapes = (list) => JSON.stringify(list.map(({ src, ratio, width }) => [src, ratio, width]));
  if (shapes(JSON.parse(readFileSync(COVERS, 'utf8'))) !== shapes(covers)) {
    console.error('[wall-photos] src/data/gallery-covers.json is out of date. Run: npm run wall-photos');
    process.exit(1);
  }
  if (JSON.stringify(Object.keys(read('src/data/soft-photos.json'))) !== JSON.stringify(softPaths)) {
    console.error('[wall-photos] src/data/soft-photos.json is out of date. Run: npm run wall-photos');
    process.exit(1);
  }
  console.log(`[wall-photos] ${photos.length} photographs and ${softPaths.length} stand-ins, up to date.`);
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

writeFileSync(COVERS, `${JSON.stringify(covers, null, 2)}\n`);
console.log(`[wall-photos] ${covers.length} gallery covers.`);

const soft = {};
for (const path of softPaths) {
  const tiny = await sharp(join(root, 'public', path)).rotate().resize(24, 24, { fit: 'inside' }).blur(0.6).webp({ quality: 45 }).toBuffer();
  soft[path] = `data:image/webp;base64,${tiny.toString('base64')}`;
}
writeFileSync(SOFT, `${JSON.stringify(soft, null, 2)}\n`);
console.log(`[wall-photos] ${softPaths.length} stand-ins, ${JSON.stringify(soft).length} bytes.`);

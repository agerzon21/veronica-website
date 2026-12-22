// Pre-render script for individual photo pages. Runs at build time
// (npm build), generates one static HTML file per published photo
// with proper meta tags so search engines can index the page
// without executing JavaScript.
//
// Data source is now the gallery_photos DB table (via Neon HTTP).
// Image URLs point at static files under /assets/photos (previously the
// /api/photo proxy, WebP-resized-and-cached
// on demand from Drive) rather than /assets/photos/.../filename.webp
// as they used to.
//
// If DATABASE_URL isn't set (local dev without .env), the script
// logs a warning and skips prerendering + sitemap generation. The
// site still builds; individual photo pages fall back to the SPA
// route. On Vercel, POSTGRES_URL is always available at build.

import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { neon } from '@neondatabase/serverless';
import { pgSql } from '../api/_pg.mjs';
import { config as loadEnv } from 'dotenv';
import { GALLERY_CATEGORIES, PUBLIC_GALLERY_CATEGORIES } from './gallery-categories.mjs';

// This script previously read no env file at all, so a local `npm run build`
// always took the skip path even with credentials sitting in .env.local.
// quiet: dotenv v17 prints promotional tips into the build log otherwise.
loadEnv({ path: '.env.local', quiet: true });
loadEnv({ quiet: true });

// VERCEL_ENV, not VERCEL, the latter is '1' on preview builds too, and a
// preview should stay buildable when the DB is briefly unreachable.
const isProdBuild = process.env.VERCEL_ENV === 'production';
// Escape hatch so an urgent contract-signing hotfix is never blocked by a
// database blip: ALLOW_PRERENDER_SKIP=1.
const allowSkip = process.env.ALLOW_PRERENDER_SKIP === '1';

const failProd = (msg) => {
  if (isProdBuild && !allowSkip) {
    console.error(`[prerender] FATAL: ${msg}`);
    console.error('[prerender] Refusing to ship a production build with no SEO pages.');
    console.error('[prerender] Override with ALLOW_PRERENDER_SKIP=1 if this is intentional.');
    process.exit(1);
  }
};

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = join(__dirname, '..', 'dist');
const templatePath = join(distDir, 'index.html');

const TITLE_SUFFIX = ' | Vero Photography';

// Canonical origin. Declared here rather than beside the sitemap because the
// category pages generated further up need it too.
const SITE = 'https://vero.photography';

/**
 * Remove the site-name suffix that photos.ts appends to every title.
 *
 * This used to be an inline /  \\| Vero Photography$/, in which `\\|` is an
 * escaped backslash followed by ALTERNATION, so it matched " Vero Photography"
 * at the end and left the pipe behind. All 227 breadcrumbs shipped a name
 * ending in " |". Slicing the constant cannot drift from it.
 */
const stripSuffix = (title) =>
  title.endsWith(TITLE_SUFFIX) ? title.slice(0, -TITLE_SUFFIX.length) : title;

// Neon setup, accepts either POSTGRES_URL (matches api/_db.ts
// convention) or DATABASE_URL (common in local .env). No URL → skip.
const dbUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
if (!dbUrl) {
  failProd('no POSTGRES_URL / DATABASE_URL in a production build.');
  console.warn(
    '[prerender] POSTGRES_URL not set, skipping prerender + sitemap generation.',
  );
  process.exit(0);
}

const sql = process.env.DB_DRIVER === 'pg' ? pgSql(dbUrl) : neon(dbUrl); // DB_DRIVER=pg: our own server's Postgres (hosting/cloady/)
const template = readFileSync(templatePath, 'utf-8');

// Retry before giving up: Neon's free tier autosuspends, and the daily
// unattended deploy hook (.github/workflows) can land on a cold database.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let rows;
let lastErr;
for (let attempt = 0; attempt < 3; attempt++) {
  try {
    rows = await sql`
      SELECT slug, category, drive_file_id, title, alt, description, keywords,
             published_at, created_at
      FROM gallery_photos
      WHERE status = 'published' AND deleted_at IS NULL
    `;
    lastErr = undefined;
    break;
  } catch (err) {
    lastErr = err;
    console.warn(`[prerender] DB query attempt ${attempt + 1}/3 failed: ${err.message}`);
    if (attempt < 2) await sleep(1000 * 2 ** attempt);
  }
}

if (lastErr) {
  console.error('[prerender] DB query failed after 3 attempts:', lastErr.message);
  failProd('could not reach the database.');
  console.warn('[prerender] Continuing with empty photo set, SPA route still works.');
  rows = [];
}

// Shape each row to match what the rest of the script expected
// from the old CSV path (id, url, title-with-suffix, etc.). The
// url now points at a static file under /assets/photos (photos live in
// Drive, not the repo.
/**
 * Same scoring as findRelatedPhotos in src/data/photos.ts: keyword overlap
 * first, same-category as the tiebreak. Duplicated rather than imported
 * because this script is plain .mjs and photos.ts is TypeScript inside the
 * Vite graph, keep the two in sync if either changes.
 *
 * ONE deliberate difference: the app drops candidates with zero keyword
 * overlap, because showing a visitor an unrelated photo under "Related" is
 * worse than showing fewer. Here the list is a crawl path, and a photo whose
 * keywords match nothing would otherwise end up with no inbound links at all
 * 16 of the 227 did. Falling back to same-category keeps every page reachable.
 */
/**
 * Remove the homepage's default WebPage entity.
 *
 * index.html carries one so the homepage has a WebPage in its markup, but it is
 * hardcoded to the homepage URL and title. Every prerendered page inherited it
 * on top of its own, so /about shipped two WebPage entities: one correctly
 * describing /about, and one insisting the page was the homepage. Any page that
 * emits its own page-level entity strips it.
 */
function stripDefaultWebPage(html) {
  return html.replace(
    /\n?\s*<!--[^>]*?-->\s*<script type="application\/ld\+json" data-default-webpage>[\s\S]*?<\/script>/,
    '',
  );
}

function relatedTo(photo, all, count = 6) {
  const keys = new Set(photo.keywords);
  return all
    .filter((p) => p.id !== photo.id)
    .map((p) => {
      let overlap = 0;
      for (const k of p.keywords) if (keys.has(k)) overlap++;
      return { p, overlap, same: p.category === photo.category ? 1 : 0 };
    })
    .sort((a, b) => b.overlap - a.overlap || b.same - a.same)
    .slice(0, count)
    .map((s) => s.p);
}

/**
 * Previous and next photo within the same category, as a closed ring.
 *
 * The keyword-related list leaves gaps: relatedness is not symmetric, so 16 of
 * the 227 photos were never in anybody's top 6 and ended up with no inbound
 * links at all. A ring is the cheap guarantee, every photo has exactly one
 * predecessor, so every photo is reachable no matter how unusual its keywords.
 */
function ringNeighbours(photo, all) {
  const siblings = all.filter((p) => p.category === photo.category);
  if (siblings.length < 2) return [];
  const i = siblings.findIndex((p) => p.id === photo.id);
  const prev = siblings[(i - 1 + siblings.length) % siblings.length];
  const next = siblings[(i + 1) % siblings.length];
  return prev.id === next.id ? [prev] : [prev, next];
}

// A coming-soon category's photos get no pages until it opens, published or
// not (src/data/gallery-categories.ts), the same rule api/gallery.ts applies.
const photos = rows
  .filter((r) => r.title && r.title.length > 0 && PUBLIC_GALLERY_CATEGORIES.includes(r.category))
  .map((r) => ({
    id: r.slug,
    category: r.category,
    // Static file, matching what api/gallery.ts now serves. Left as the proxy
    // these pages' og:image sent every social crawler through a function, which
    // is the cost the static switch exists to remove.
    url: `/assets/photos/${r.category}/${r.slug}.webp`,
    alt: r.alt || '',
    title: `${r.title}${TITLE_SUFFIX}`,
    description: r.description || '',
    keywords: Array.isArray(r.keywords) ? r.keywords : [],
    // For sitemap <lastmod>. NOT updated_at: the nightly gallery-sync cron
    // touches drive_seen_at on every row it sees in Drive, and the
    // touch-updated_at trigger fires on any UPDATE, so updated_at is "when
    // the cron last ran" (all 229 photos said "today"), which is the exact
    // all-identical-lastmod pattern that teaches Google to ignore the field.
    // published_at is set once and left alone.
    publishedAt: r.published_at || r.created_at,
  }));

/**
 * The categories with a public page: open, and with at least one published
 * photo. Every "Browse" list, the category pages and the sitemap read this,
 * in the gallery's own order, so a coming-soon or empty category is never
 * linked. vercel.json must route each of them (checked below, by name).
 */
const LIVE_CATEGORIES = PUBLIC_GALLERY_CATEGORIES.filter((c) => photos.some((p) => p.category === c));
const categoryLabel = (c) => c.charAt(0).toUpperCase() + c.slice(1);
{
  const vercel = JSON.parse(readFileSync(join(__dirname, '..', 'vercel.json'), 'utf-8'));
  const rule = (vercel.rewrites ?? []).find((r) => /^\/gallery\/:category\(/.test(r.source));
  const routed = rule ? rule.source.match(/\(([^)]*)\)/)[1].split('|') : [];
  const unrouted = LIVE_CATEGORIES.filter((c) => !routed.includes(c));
  if (unrouted.length) {
    console.error(`\n[prerender] FATAL: /gallery/${unrouted.join(', /gallery/')} would be prerendered but vercel.json does not route it.`);
    console.error('  Add it to the /gallery/:category(...) rewrite in vercel.json when the category opens.');
    process.exit(1);
  }
}

// index.html carries a homepage <noscript> (site blurb + nav) so non-JS
// crawlers and AI agents see something on every SPA route. Photo pages get
// their own per-photo noscript injected below, so strip the homepage one here
// rather than shipping two.
const photoTemplate = template.replace(
  /[ \t]*<!-- VG-HOME-NOSCRIPT:START[\s\S]*?<!-- VG-HOME-NOSCRIPT:END -->\n?/,
  '',
);
if (photoTemplate === template) {
  console.warn('[prerender] homepage noscript block not found, did index.html change?');
}

let totalPages = 0;

for (const photo of photos) {
  const pagePath = `photo/${photo.category}/${photo.id}`;
  const outputDir = join(distDir, 'photo', photo.category);
  const outputFile = join(outputDir, `${photo.id}.html`);

  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }

  const fullUrl = `https://vero.photography/${pagePath}`;
  const imageUrl = `https://vero.photography${photo.url}`;

  const safeTitle = photo.title.replace(/"/g, '&quot;');
  const safeDescription = photo.description.replace(/"/g, '&quot;');
  const keywordsContent = photo.keywords.join(', ').replace(/"/g, '&quot;');

  let html = photoTemplate;

  html = html.replace(
    /<title>[^<]*<\/title>/,
    `<title>${photo.title}</title>`,
  );

  html = html.replace(
    /<meta name="description" content="[^"]*" \/>/,
    `<meta name="description" content="${safeDescription}" />`,
  );

  // Strip existing OG block + any stray og: tags from the template
  html = html.replace(/\s*<!-- Open Graph -->[\s\S]*?(?=\n\s*<!--(?! Open Graph)|\n\s*<script)/, '');
  html = html.replace(/\s*<meta\s+property="og:[^"]*"\s+content="[^"]*"\s*\/?>/g, '');
  // Drop any canonical inherited from index.html. photoMeta adds the correct
  // per-photo one below; two canonicals on a page is worse than none, and
  // relying on the Open Graph strip to swallow it was fragile, a single
  // explanatory comment in the wrong place silently terminated that regex.
  html = html.replace(/\s*<link\s+rel="canonical"[^>]*>/g, '');

  const photoMeta = `
    <!-- Open Graph -->
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDescription}" />
    <meta property="og:image" content="${imageUrl}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${safeTitle}" />
    <meta property="og:url" content="${fullUrl}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Vero Photography" />
    <meta property="og:locale" content="en_US" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDescription}" />
    <meta name="twitter:image" content="${imageUrl}" />${keywordsContent ? `
    <meta name="keywords" content="${keywordsContent}" />` : ''}
    <link rel="canonical" href="${fullUrl}" />
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "ImageObject",
      "name": "${photo.title.replace(/"/g, '\\"')}",
      "description": "${photo.description.replace(/"/g, '\\"')}",
      "contentUrl": "${imageUrl}",
      "thumbnailUrl": "${imageUrl}",
      "url": "${fullUrl}",${photo.keywords.length ? `
      "keywords": "${photo.keywords.join(', ').replace(/"/g, '\\"')}",` : ''}
      "author": {
        "@type": "Person",
        "name": "Veronika Polbina"
      },
      "copyrightHolder": {
        "@type": "Organization",
        "name": "Vero Photography"
      }
    }
    </script>
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://vero.photography" },
        { "@type": "ListItem", "position": 2, "name": "Gallery", "item": "https://vero.photography/gallery" },
        { "@type": "ListItem", "position": 3, "name": "${photo.category.charAt(0).toUpperCase() + photo.category.slice(1)}", "item": "https://vero.photography/gallery/${photo.category}" },
        { "@type": "ListItem", "position": 4, "name": "${stripSuffix(photo.title).replace(/"/g, '\\"')}", "item": "${fullUrl}" }
      ]
    }
    </script>`;

  html = stripDefaultWebPage(html).replace('</head>', `${photoMeta}\n  </head>`);

  const noscriptContent = `
    <noscript>
      <div style="max-width:800px;margin:0 auto;padding:40px 20px;font-family:sans-serif;">
        <h1>${photo.title}</h1>
        <img src="${photo.url}" alt="${photo.alt}" style="width:100%;height:auto;" />
        <p>${photo.description}</p>
        <p><a href="/gallery/${photo.category}">Back to ${photo.category} gallery</a></p>
        <h2>Related photographs</h2>
        <ul>
${relatedTo(photo, photos)
  .map(
    (r) =>
      `          <li><a href="/photo/${r.category}/${r.id}">${stripSuffix(r.title).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a></li>`,
  )
  .join('\n')}
        </ul>
        <h2>More in ${photo.category}</h2>
        <ul>
${ringNeighbours(photo, photos)
  .map(
    (r) =>
      `          <li><a href="/photo/${r.category}/${r.id}">${stripSuffix(r.title).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</a></li>`,
  )
  .join('\n')}
        </ul>
        <h2>Browse</h2>
        <ul>
          <li><a href="/gallery">All work</a></li>
${LIVE_CATEGORIES.map((c) => `          <li><a href="/gallery/${c}">${categoryLabel(c)}</a></li>`).join('\n')}
        </ul>
      </div>
    </noscript>`;

  html = html.replace('<div id="root"></div>', `<div id="root"></div>${noscriptContent}`);

  writeFileSync(outputFile, html);
  totalPages++;
}

console.log(`Pre-rendered ${totalPages} individual photo pages.`);

// ---------------------------------------------------------------------------
// Category gallery pages, the missing link.
//
// The 227 photo pages above are richly interlinked (related + ring neighbours)
// and every one points UP to /gallery/<category>. Nothing pointed DOWN. The
// category routes fell through to the SPA shell, whose tiles are fetched from
// /api/gallery at runtime, so a crawler that does not execute JavaScript
// walked: home -> nav -> category -> dead end. Semrush crawled exactly 13
// pages against a 236-URL sitemap, and every build reported "227 prerendered,
// 236 sitemap URLs" and went green, because those count what was GENERATED,
// not what is REACHABLE. The check at the bottom of this file now measures the
// difference.
//
// Descriptions follow the CLAUDE.md tone rules: no locations, no praise words.
//
// ROUTING: vercel.json rewrites /gallery/:category to /gallery/:category.html,
// with the category list spelled out rather than a bare :category, an unknown
// category would otherwise rewrite to a .html that does not exist and 404,
// where today it falls through to the SPA. Keep that list and this object in
// sync. (The note lives here because vercel.json is JSON and cannot hold a
// comment: adding a "_comment" key fails Vercel's schema validation and the
// deployment errors before the build starts.)
// ---------------------------------------------------------------------------
const CATEGORY_META = {
  weddings: {
    heading: 'Wedding Photography',
    description: 'Wedding coverage, from getting ready through the last dance.',
  },
  portraits: {
    heading: 'Portrait Photography',
    description: 'Portrait sessions, individual, couple and editorial work.',
  },
  family: {
    heading: 'Family Photography',
    description: 'Family sessions, including newborn and milestone portraits.',
  },
  maternity: {
    heading: 'Maternity Photography',
    description: 'Maternity sessions, in the studio and outdoors.',
  },
  proposals: {
    heading: 'Proposal Photography',
    description: 'Proposals, from the moment of the question to the first photographs as an engaged couple.',
  },
  aerial: {
    heading: 'Aerial Photography',
    description: 'Sessions and celebrations photographed from above, by drone.',
  },
};

// Every category needs its page copy before it can have a page.
{
  const missing = GALLERY_CATEGORIES.filter((c) => !CATEGORY_META[c]);
  if (missing.length) {
    console.error(`\n[prerender] FATAL: no CATEGORY_META for ${missing.join(', ')} (src/data/gallery-categories.ts lists it).`);
    process.exit(1);
  }
}

/**
 * LCP HERO PRELOADS.
 *
 * Every one of these pages is served as real HTML to real browsers (see the
 * rewrites in vercel.json), and then boots the SPA. So the hero <img> is not
 * discovered until the bundle has downloaded, parsed and rendered. A preload
 * in this head starts that fetch immediately instead.
 *
 * THE CANDIDATE LIST IS NOT BUILT HERE. It is read from
 * src/data/photo-srcsets.json, the same file src/utils/heroSrcSet.ts reads,
 * because a preload whose srcset differs from the img's by ONE CHARACTER is
 * not a slow preload: it is a second download of the largest image on the
 * page, which is the exact opposite of the point. `imagesizes` must match the
 * component's `sizes` for the same reason.
 *
 * NO crossorigin attribute, deliberately. These images are non-CORS, and an
 * anonymous socket lands in a different connection pool, so the preload would
 * warm a connection the img then does not use. The same trap is already
 * documented against googletagmanager in index.html.
 */
const PHOTO_SRCSETS = JSON.parse(
  readFileSync(join(__dirname, '..', 'src/data/photo-srcsets.json'), 'utf-8'),
);

// Kept in step with frameOf in src/components/ui/PhotoHero.tsx.
const HERO_FRAMING = JSON.parse(
  readFileSync(join(__dirname, '..', 'src/data/hero-framing.json'), 'utf-8'),
);
const heroSizes = (photo) => {
  const { base, md, lg = md } = HERO_FRAMING[photo] ?? { base: { zoom: 1 }, md: { zoom: 1 } };
  const vw = (f) => `${Math.round(f.zoom * 100)}vw`;
  return `(min-width: 62em) ${vw(lg)}, (min-width: 48em) ${vw(md)}, ${vw(base)}`;
};

const heroPreload = (photo, media = null) => {
  const entry = PHOTO_SRCSETS[photo];
  // No derivatives for this photograph means no preload rather than a preload
  // of the original, which would race the img for the same bytes at best.
  if (!entry) return '';
  return (
    `\n    <link rel="preload" as="image" fetchpriority="high"` +
    (media ? ` media="${media}"` : '') +
    `\n      href="${entry.src}"` +
    `\n      imagesrcset="${esc(entry.srcset)}"` +
    `\n      imagesizes="${heroSizes(photo)}" />`
  );
};

/**
 * Which photograph each static page opens on. Duplicated from the page components, so the assertion below fails
 * the build if either side moves.
 */
const PAGE_HEROES = {
  '/about': [['/assets/photos/site/vero-camera.webp', null]],
  '/contact': [['/assets/photos/site/contact-bg.webp', null]],
  '/journal': [['/assets/photos/site/journal-hero.webp', null]],
  // Two elements, one per breakpoint, so two media-scoped preloads. The
  // boundary is Chakra's `lg`, 62em, which is what display={{base,lg}} uses.
  '/wedding-photography': [
    ['/assets/photos/weddings/ocean-vows-ceremony.webp', '(max-width: 61.9375em)'],
    ['/assets/photos/site/weddings-hero.webp', '(min-width: 62em)'],
  ],
};

/** The hero on /gallery/<category>, from CATEGORY_INFO in src/pages/Gallery.tsx. */
const CATEGORY_HEROES = {
  portraits: '/assets/photos/portraits/woman-poppy-field-peaceful.webp',
  weddings: '/assets/photos/weddings/newlyweds-running-sea.webp',
  family: '/assets/photos/family/large-family-beach-gathering.webp',
  maternity: '/assets/photos/maternity/couples-beach-baby-bump-moment.webp',
  proposals: '/assets/photos/proposals/lantern-festival-kiss.webp',
};

// Drift guard, the same shape as the ROUTE_META one below: these paths are
// copied out of TypeScript this script cannot import, so assert them against
// the source rather than trusting the copy.
{
  const gallerySrc = readFileSync(join(__dirname, '..', 'src/pages/Gallery.tsx'), 'utf-8');
  const wrong = Object.entries(CATEGORY_HEROES).filter(([, path]) => !gallerySrc.includes(path));
  const heroWrong = Object.values(PAGE_HEROES)
    .flat()
    .map(([path]) => path)
    .filter((path) => {
      const files = ['About', 'Contact', 'Gallery', 'Journal', 'Weddings'].map((f) =>
        readFileSync(join(__dirname, '..', `src/pages/${f}.tsx`), 'utf-8'),
      );
      return !files.some((src) => src.includes(path));
    });
  if (wrong.length || heroWrong.length) {
    console.error('\n[prerender] FATAL: preload hero paths no longer match the page components:');
    wrong.forEach(([c, p]) => console.error(`  /gallery/${c} -> ${p} not found in Gallery.tsx`));
    heroWrong.forEach((p) => console.error(`  ${p} not found in any page component`));
    process.exit(1);
  }
}

const esc = (t) =>
  String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let categoryPages = 0;
for (const category of LIVE_CATEGORIES) {
  const meta = CATEGORY_META[category];
  const inCategory = photos.filter((p) => p.category === category);
  // An empty category would ship a page advertising nothing. Skip it rather
  // than publish a dead end, and let the reachability check below complain.
  if (inCategory.length === 0) {
    console.warn(`[prerender] category "${category}" has no published photos, skipping page.`);
    continue;
  }

  const outputDir = join(distDir, 'gallery');
  if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });

  const canonical = `${SITE}/gallery/${category}`;
  const pageTitle = `${meta.heading}${TITLE_SUFFIX}`;
  // Real image, resolved from the DB to the same static path the
  // photo pages use. The old categoryDetails image paths in Gallery.tsx still
  // point at /assets/photos/..., which is where photos lived BEFORE they moved
  // to Drive, pointing an og:image there would share a broken preview.
  const ogImage = `${SITE}${inCategory[0].url}`;
  let html = photoTemplate;

  // The SPA sets these client-side; a non-rendering crawler never sees that,
  // so the category routes were all inheriting index.html's homepage meta.
  const categoryMeta = `
    <title>${esc(pageTitle)}</title>
    <meta name="description" content="${esc(meta.description)}" />
    <link rel="canonical" href="${canonical}" />${heroPreload(CATEGORY_HEROES[category])}
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${esc(pageTitle)}" />
    <meta property="og:description" content="${esc(meta.description)}" />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(meta.heading)}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:site_name" content="Vero Photography" />
    <meta property="og:locale" content="en_US" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(pageTitle)}" />
    <meta name="twitter:description" content="${esc(meta.description)}" />
    <meta name="twitter:image" content="${ogImage}" />
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      "name": ${JSON.stringify(meta.heading)},
      "description": ${JSON.stringify(meta.description)},
      "url": "${canonical}",
      "hasPart": [
${inCategory
  .map(
    (p) =>
      `        { "@type": "ImageObject", "name": ${JSON.stringify(stripSuffix(p.title))}, "url": "${SITE}/photo/${p.category}/${p.id}" }`,
  )
  .join(',\n')}
      ]
    }
    </script>`;

  // index.html ships its own title/description/OG/canonical for the homepage.
  // Leaving them gives two <title>s and, worse, two canonicals, which is the
  // exact trap the photo loop above documents. Strip before injecting.
  html = html.replace(/[ \t]*<title>[\s\S]*?<\/title>\n?/, '');
  html = html.replace(/[ \t]*<meta name="description"[^>]*>\n?/, '');
  html = html.replace(/\s*<!-- Open Graph -->[\s\S]*?(?=\n\s*<!--(?! Open Graph)|\n\s*<script)/, '');
  html = html.replace(/\s*<meta\s+property="og:[^"]*"\s+content="[^"]*"\s*\/?>/g, '');
  html = html.replace(/\s*<link\s+rel="canonical"[^>]*>/g, '');
  html = stripDefaultWebPage(html).replace('</head>', `${categoryMeta}\n  </head>`);

  const others = LIVE_CATEGORIES.filter((c) => c !== category);
  const noscriptContent = `
    <noscript>
      <div style="max-width:800px;margin:0 auto;padding:40px 20px;font-family:sans-serif;">
        <h1>${esc(meta.heading)}</h1>
        <p>${esc(meta.description)}</p>
        <h2>Photographs</h2>
        <ul>
${inCategory
  .map(
    (p) =>
      `          <li><a href="/photo/${p.category}/${p.id}">${esc(stripSuffix(p.title))}</a></li>`,
  )
  .join('\n')}
        </ul>
        <h2>Browse</h2>
        <ul>
          <li><a href="/">Home</a></li>
          <li><a href="/gallery">All work</a></li>
${others
  .map((c) => `          <li><a href="/gallery/${c}">${esc(CATEGORY_META[c].heading)}</a></li>`)
  .join('\n')}
          <li><a href="/wedding-photography">Wedding photography services</a></li>
          <li><a href="/about">About Veronika</a></li>
          <li><a href="/journal">Journal</a></li>
          <li><a href="/contact">Contact</a></li>
        </ul>
      </div>
    </noscript>`;

  html = html.replace('<div id="root"></div>', `<div id="root"></div>${noscriptContent}`);
  writeFileSync(join(outputDir, `${category}.html`), html);
  categoryPages++;
}

console.log(`Pre-rendered ${categoryPages} category gallery pages.`);
if (categoryPages === 0) failProd('prerendered 0 category pages.');

// ---------------------------------------------------------------------------
// Journal, listing page + one page per published post.
//
// Same defect the category pages had, and it mattered more: the posts carry
// real venue and town names ("Malcolm Gross Rose Gardens", "Milford, PA"),
// which is the strongest long-tail material on the site, and none of it was
// reachable, prerendered, or in the sitemap. /journal served the SPA shell and
// the posts load from /api/journal at runtime.
//
// Published predicate is copied verbatim from api/journal.ts handleList
// status = 'published' AND published_at IS NOT NULL. A draft must never get a
// static page; getting this wrong publishes unfinished writing.
// ---------------------------------------------------------------------------
let journalRows = [];
try {
  journalRows = await sql`
    SELECT slug, title, excerpt, body_markdown, cover_image_url, cover_image_alt,
           session_type, tags, published_at, updated_at,
           series_slug, series_part, series_label
    FROM journal_posts
    WHERE status = 'published' AND published_at IS NOT NULL
    ORDER BY published_at DESC
    LIMIT 500
  `;
} catch (err) {
  console.warn(`[prerender] journal query failed: ${err.message}`);
  failProd('could not read journal posts.');
}

const posts = journalRows.filter((r) => r.slug && r.title);

/**
 * Multi-part stories, grouped from the posts we already have.
 *
 * Built from `posts` rather than a second query on purpose: `posts` is
 * already filtered to published, which is exactly the rule the live page
 * uses for siblings. Querying again would be a second place for that
 * predicate to live, and the one that drifts publishes a draft.
 *
 * This matters for crawlers specifically. A reader with JavaScript sees the
 * two halves linked by the app; a crawler reads this file, and without it
 * the two entries of one wedding look like two unrelated posts.
 */
const seriesMembers = new Map();
for (const p of posts) {
  if (!p.series_slug) continue;
  if (!seriesMembers.has(p.series_slug)) seriesMembers.set(p.series_slug, []);
  seriesMembers.get(p.series_slug).push(p);
}
for (const list of seriesMembers.values()) {
  // Part order, then date for anything without a part number, matching
  // `ORDER BY series_part ASC NULLS LAST, published_at ASC` in api/journal.ts.
  list.sort(
    (a, b) =>
      (a.series_part ?? Number.MAX_SAFE_INTEGER) - (b.series_part ?? Number.MAX_SAFE_INTEGER) ||
      new Date(a.published_at) - new Date(b.published_at),
  );
}

/**
 * Deliberately tiny Markdown subset: "## heading" and blank-line-separated
 * paragraphs, with inline [text](url) flattened to its text and everything
 * escaped FIRST. This is the noscript body a crawler reads, not the rendered
 * page, JournalPost.tsx still owns real rendering. A full parser here would
 * be more surface area than the job needs, and mis-parsed Markdown would ship
 * broken HTML into every post page.
 */
const markdownToBlocks = (md) =>
  String(md || '')
    .split(/\n{2,}/)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((blockRaw) => {
      const text = esc(blockRaw)
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')       // images -> drop
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')    // links  -> their text
        .replace(/[*_`]/g, '')
        .trim();
      if (!text) return '';
      const h = text.match(/^#{2,6}\s+(.*)$/s);
      if (h) return `        <h2>${h[1].replace(/\n/g, ' ')}</h2>`;
      if (/^#\s+/.test(text)) return `        <h2>${text.replace(/^#\s+/, '').replace(/\n/g, ' ')}</h2>`;
      return `        <p>${text.replace(/\n/g, ' ')}</p>`;
    })
    .filter(Boolean)
    .join('\n');

const journalDir = join(distDir, 'journal');
if (!existsSync(journalDir)) mkdirSync(journalDir, { recursive: true });

// cover_image_url is null on every current post, so fall back to the site
// default rather than emitting an empty og:image (which renders as a broken
// card on every share).
const DEFAULT_OG = `${SITE}/assets/photos/site/journal-hero.webp`;

let journalPages = 0;
for (const post of posts) {
  const canonical = `${SITE}/journal/${post.slug}`;
  const pageTitle = `${post.title}${TITLE_SUFFIX}`;
  const desc = (post.excerpt || '').trim() || post.title;
  const ogImage = post.cover_image_url || DEFAULT_OG;
  const published = new Date(post.published_at).toISOString();
  const tags = Array.isArray(post.tags) ? post.tags : [];
  // The other parts of this story, if it has any. A series of one is not a
  // series: a post whose sibling is still a draft reads as standalone here,
  // exactly as it does on the live page.
  const siblings = post.series_slug ? seriesMembers.get(post.series_slug) ?? [] : [];
  const inSeries = siblings.length > 1;

  // Siblings are listed under their own heading, so keep them out of the
  // generic list to avoid linking the same post twice on one page.
  const others = posts
    .filter((o) => o.slug !== post.slug)
    .filter((o) => !inSeries || o.series_slug !== post.series_slug)
    .slice(0, 6);

  let html = photoTemplate;
  html = html.replace(/[ \t]*<title>[\s\S]*?<\/title>\n?/, '');
  html = html.replace(/[ \t]*<meta name="description"[^>]*>\n?/, '');
  html = html.replace(/\s*<!-- Open Graph -->[\s\S]*?(?=\n\s*<!--(?! Open Graph)|\n\s*<script)/, '');
  html = html.replace(/\s*<meta\s+property="og:[^"]*"\s+content="[^"]*"\s*\/?>/g, '');
  html = html.replace(/\s*<link\s+rel="canonical"[^>]*>/g, '');

  const meta = `
    <title>${esc(pageTitle)}</title>
    <meta name="description" content="${esc(desc)}" />
    <link rel="canonical" href="${canonical}" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="${esc(pageTitle)}" />
    <meta property="og:description" content="${esc(desc)}" />
    <meta property="og:image" content="${esc(ogImage)}" />
    <meta property="og:image:alt" content="${esc(post.cover_image_alt || post.title)}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:site_name" content="Vero Photography" />
    <meta property="og:locale" content="en_US" />
    <meta property="article:published_time" content="${published}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(pageTitle)}" />
    <meta name="twitter:description" content="${esc(desc)}" />
    <meta name="twitter:image" content="${esc(ogImage)}" />${tags.length ? `
    <meta name="keywords" content="${esc(tags.join(', '))}" />` : ''}
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      "headline": ${JSON.stringify(post.title)},
      "description": ${JSON.stringify(desc)},
      "url": "${canonical}",
      "datePublished": "${published}",
      "image": ${JSON.stringify(ogImage)},
      "keywords": ${JSON.stringify(tags.join(', '))},
${inSeries ? `      "isPartOf": { "@type": "CreativeWorkSeries", "name": ${JSON.stringify(post.series_label || 'A story in parts')} },\n` : ''}${inSeries && post.series_part != null ? `      "position": ${post.series_part},\n` : ''}      "author": { "@type": "Person", "name": "Veronika Polbina" },
      "publisher": { "@type": "Organization", "name": "Vero Photography", "url": "${SITE}" },
      "mainEntityOfPage": { "@type": "WebPage", "@id": "${canonical}" }
    }
    </script>`;
  html = stripDefaultWebPage(html).replace('</head>', `${meta}\n  </head>`);

  const noscript = `
    <noscript>
      <div style="max-width:800px;margin:0 auto;padding:40px 20px;font-family:sans-serif;">
        <h1>${esc(post.title)}</h1>
        <p><time datetime="${published}">${new Date(post.published_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}</time></p>
        <p><em>${esc(desc)}</em></p>
${markdownToBlocks(post.body_markdown)}
${inSeries ? `        <h2>${esc(post.series_label || 'This story, in parts')}</h2>
        <ol>
${siblings
  .map((s) =>
    s.slug === post.slug
      ? `          <li><strong>${esc(s.title)}</strong> (this entry)</li>`
      : `          <li><a href="/journal/${s.slug}">${esc(s.title)}</a></li>`,
  )
  .join('\n')}
        </ol>` : ''}
        <p><a href="/journal">All journal entries</a></p>
${others.length ? `        <h2>More from the journal</h2>
        <ul>
${others.map((o) => `          <li><a href="/journal/${o.slug}">${esc(o.title)}</a></li>`).join('\n')}
        </ul>` : ''}
        <h2>Browse</h2>
        <ul>
          <li><a href="/">Home</a></li>
          <li><a href="/gallery">All work</a></li>
          <li><a href="/wedding-photography">Wedding photography services</a></li>
          <li><a href="/contact">Contact</a></li>
        </ul>
      </div>
    </noscript>`;
  html = html.replace('<div id="root"></div>', `<div id="root"></div>${noscript}`);

  writeFileSync(join(journalDir, `${post.slug}.html`), html);
  journalPages++;
}

// The listing page, this is the edge that makes the posts reachable at all.
{
  const canonical = `${SITE}/journal`;
  const pageTitle = `Journal${TITLE_SUFFIX}`;
  const desc =
    'Long-form recaps from behind the lens: recent portrait, wedding, family, and maternity sessions with the stories, favorite frames, and small moments that made them.';
  {
    // Same drift guard the static pages get. /journal is built outside
    // STATIC_PAGES, so it needs its own, or the three copies quietly diverge
    // again the first time anyone edits one of them.
    const journalSource = readFileSync(join(__dirname, '..', 'src/pages/Journal.tsx'), 'utf-8');
    const seo = readFileSync(join(__dirname, '..', 'src/components/SEO.tsx'), 'utf-8');
    if (!journalSource.includes(desc) || !seo.includes(desc)) {
      console.error('[prerender] the /journal description no longer matches Journal.tsx and SEO.tsx');
      failProd('journal index description drifted.');
    }
  }
  let html = photoTemplate;
  html = html.replace(/[ \t]*<title>[\s\S]*?<\/title>\n?/, '');
  html = html.replace(/[ \t]*<meta name="description"[^>]*>\n?/, '');
  html = html.replace(/\s*<!-- Open Graph -->[\s\S]*?(?=\n\s*<!--(?! Open Graph)|\n\s*<script)/, '');
  html = html.replace(/\s*<meta\s+property="og:[^"]*"\s+content="[^"]*"\s*\/?>/g, '');
  html = html.replace(/\s*<link\s+rel="canonical"[^>]*>/g, '');

  const meta = `
    <!-- Every journal thumbnail is a drive.google.com URL that 301s to
         lh3.googleusercontent.com, so each one pays a redirect plus a fresh
         DNS, TCP and TLS handshake to an origin the browser has never met.
         These go first so the hints are discovered before anything needs them.
         Deliberately NO crossorigin on the preconnect: the thumbnails render
         through Chakra Image with no crossOrigin prop, so they are non-CORS
         requests, and an anonymous socket lands in a different connection pool
         and never gets reused. That is the trap already documented for
         googletagmanager in index.html. -->
    <link rel="dns-prefetch" href="https://drive.google.com" />
    <link rel="preconnect" href="https://lh3.googleusercontent.com" />
    <title>${esc(pageTitle)}</title>
    <meta name="description" content="${esc(desc)}" />
    <link rel="canonical" href="${canonical}" />${(PAGE_HEROES['/journal'] ?? [])
      .map(([photo, media]) => heroPreload(photo, media))
      .join('')}
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${esc(pageTitle)}" />
    <meta property="og:description" content="${esc(desc)}" />
    <meta property="og:image" content="${DEFAULT_OG}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:site_name" content="Vero Photography" />
    <meta property="og:locale" content="en_US" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(pageTitle)}" />
    <meta name="twitter:description" content="${esc(desc)}" />
    <meta name="twitter:image" content="${DEFAULT_OG}" />
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "Blog",
      "name": "Vero Photography Journal",
      "description": ${JSON.stringify(desc)},
      "url": "${canonical}",
      "blogPost": [
${posts
  .map(
    (o) =>
      `        { "@type": "BlogPosting", "headline": ${JSON.stringify(o.title)}, "url": "${SITE}/journal/${o.slug}" }`,
  )
  .join(',\n')}
      ]
    }
    </script>`;
  html = stripDefaultWebPage(html).replace('</head>', `${meta}\n  </head>`);

  const noscript = `
    <noscript>
      <div style="max-width:800px;margin:0 auto;padding:40px 20px;font-family:sans-serif;">
        <h1>Journal</h1>
        <p>${esc(desc)}</p>
        <ul>
${posts
  .map(
    (o) =>
      `          <li><a href="/journal/${o.slug}">${esc(o.title)}</a>, ${esc((o.excerpt || '').trim())}</li>`,
  )
  .join('\n')}
        </ul>
        <h2>Browse</h2>
        <ul>
          <li><a href="/">Home</a></li>
          <li><a href="/gallery">All work</a></li>
          <li><a href="/wedding-photography">Wedding photography services</a></li>
          <li><a href="/about">About Veronika</a></li>
          <li><a href="/contact">Contact</a></li>
        </ul>
      </div>
    </noscript>`;
  html = html.replace('<div id="root"></div>', `<div id="root"></div>${noscript}`);
  writeFileSync(join(distDir, 'journal.html'), html);
}

console.log(`Pre-rendered ${journalPages} journal posts + the journal index.`);

// ---------------------------------------------------------------------------
// Static marketing pages, /about, /contact, /wedding-photography, /gallery.
//
// These are SPA-only routes, so they are served the raw index.html, which
// carries the HOMEPAGE's <title>, description and canonical. A canonical
// pointing at / is an explicit instruction to Google not to index the page,
// and it was being sent on four of the site's most commercial URLs. Verified
// live as Googlebot before this existed:
//
//   /about                -> canonical https://vero.photography/
//   /contact              -> canonical https://vero.photography/
//   /wedding-photography  -> canonical https://vero.photography/
//   /gallery              -> canonical https://vero.photography/
//
// react-helmet-async sets the right tags at runtime, but that only helps a
// renderer, and only on a second pass. Putting them in the first-pass HTML
// removes the dependency entirely, which is what the photo, category and
// journal pages already do.
//
// Titles and descriptions are duplicated from ROUTE_META in
// src/components/SEO.tsx rather than imported, because this is plain .mjs and
// that is TypeScript. The assertion below fails the build if they ever drift,
// so the duplication cannot rot silently.
// ---------------------------------------------------------------------------
const STATIC_PAGES = [
  {
    path: '/about',
    heading: 'About Veronika Polbina',
    title: 'About Veronika Polbina | Vero Photography',
    description:
      'About Veronika Polbina: wedding, portrait, family, and maternity photographer based in Scranton, Pennsylvania. Twelve years of experience, available worldwide.',
    image: `${SITE}/assets/photos/site/about-bg.webp`,
    extra:
      '<h2>My Approach</h2>' +
      '<p>Every session starts with understanding your vision. Whether it is a wedding, portrait, editorial, or commercial project, I focus on capturing authentic moments and genuine emotion, so you look at your photos and feel exactly what you felt that day.</p>' +
      '<h2>A Unique Perspective</h2>' +
      '<p>Before picking up a camera, I spent years working as a model. That experience taught me how it feels to be directed, what makes a subject comfortable, and how small adjustments in posing and light transform an image. I know how to guide you naturally because I have been in your shoes.</p>' +
      '<h2>Whatever the Angle Asks For</h2>' +
      '<p>Flat on the dance floor at midnight, knee deep in a field, up on a chair for the one frame that shows the whole room. The picture decides where I stand, and I have never been precious about my dress.</p>' +
      '<h2>Your Turn</h2>' +
      '<p>Have a session in mind? I would love to hear about it.</p>',
  },
  {
    path: '/contact',
    heading: 'Book a Session',
    title: 'Book a Session | Vero Photography',
    description:
      'Get in touch to plan a wedding, portrait, family, or maternity session. Based in Scranton, Pennsylvania, available worldwide.',
    image: `${SITE}/assets/photos/site/contact-bg.webp`,
    extra:
      '<p>Call or text <a href="tel:+15709095707">(570) 909-5707</a>.</p>',
  },
  {
    path: '/wedding-photography',
    heading: 'Wedding Photography Services',
    title: 'Wedding Photography Services | Vero Photography',
    description:
      'Wedding photography by Veronika Polbina: coverage from intimate ceremonies to full days, planning help, honest answers, and trusted local vendors. Based in Scranton, Pennsylvania; available worldwide.',
    image: `${SITE}/assets/photos/site/weddings-hero.webp`,
  },
  {
    path: '/gallery',
    heading: 'Photography Portfolio',
    title: 'Photography Portfolio | Vero Photography',
    description:
      'A curated portfolio of wedding, portrait, family, and maternity photography by Veronika Polbina.',
    // One file, named identically here, in SEO.tsx and in Gallery.tsx. Three
    // sources each nominated a different photograph, so which one a shared
    // link previewed depended on whether the sharer's crawler ran JavaScript.
    image: `${SITE}/assets/photos/portraits/sunset-sunflower-field-joy.webp`,
  },
  // The two policy pages had no static build, so the catch-all rewrite answered
  // them with index.html: anything that does not run JavaScript asked for the
  // privacy policy and was handed the homepage, h1 and all. These are the two
  // pages a platform reviewer, an app store, a payment processor or an agent is
  // most likely to fetch without a browser.
  //
  // The body copy in extra is a SUMMARY with the real contact route in it, not
  // a copy of the policy. Duplicating the policy text here would create a second
  // version to keep in step with Privacy.tsx, and the one thing worse than a
  // policy a crawler cannot read is two policies that disagree.
  {
    path: '/privacy',
    heading: 'Privacy Policy',
    title: 'Privacy Policy | Vero Photography',
    description:
      'Privacy policy for vero.photography: what information we collect, how we use it, and how to request deletion.',
    image: `${SITE}/assets/photos/site/contact-bg.webp`,
    extra:
      '<p>This policy covers what the site collects when you send an enquiry or use a client portal, how it is used, how long it is kept, and how to have it removed.</p>' +
      '<h2>Data deletion requests</h2>' +
      '<p>Email <a href="mailto:vero@vero.photography">vero@vero.photography</a> with the subject line "Data deletion request", including the email address or name on your enquiry or booking and what you would like removed.</p>' +
      '<p>Or call or text <a href="tel:+15709095707">(570) 909-5707</a>.</p>',
  },
  {
    path: '/terms',
    heading: 'Terms of Service',
    title: 'Terms of Service | Vero Photography',
    description:
      'Terms of service for vero.photography: how the site may be used, photo copyright, and how to request image removal.',
    image: `${SITE}/assets/photos/site/contact-bg.webp`,
    extra:
      '<p>These terms cover how the site may be used, who owns the photographs, how they may be shared, and how to ask for an image to be taken down.</p>' +
      '<h2>Image removal requests</h2>' +
      '<p>Email <a href="mailto:vero@vero.photography">vero@vero.photography</a> with the subject line "Image removal request" and a link to the photograph.</p>',
  },
  // Prerendered for the same reason the policies are, plus one of its own:
  // the people it is written for search for it. "Wedding videographer
  // northeastern Pennsylvania" and "second shooter Scranton" are real queries
  // with nobody local answering them, and this page is the answer. It is also
  // the one page on the site whose wrong reader is a couple, so the summary
  // says who it is for in its first line.
  {
    path: '/collaborate',
    heading: 'Collaborate',
    title: 'Collaborate | Vero Photography',
    description:
      'Wedding videographers and second shooters in northeastern Pennsylvania: what Vero Photography looks for in a collaborator, how the work is paid, and how to get in touch.',
    image: `${SITE}/assets/photos/site/contact-bg.webp`,
    extra:
      '<p>For photographers and videographers, not for couples. Vero Photography works with videographers on wedding days and occasionally with second photographers on larger weddings, booked and paid per event as independent contractors.</p>' +
      '<h2>What we ask for</h2>' +
      '<p>Work we can look at, your own equipment including backups, your own liability insurance, and a base in or near northeastern Pennsylvania.</p>' +
      '<h2>Getting in touch</h2>' +
      '<p>Use the contact form at <a href="https://vero.photography/contact">vero.photography/contact</a> and choose Collaboration as the enquiry type.</p>',
  },
];

// Drift guard. If a title or description here stops matching SEO.tsx, the two
// sources have diverged and one of them is now lying to Google.
{
  const seoSource = readFileSync(join(__dirname, '..', 'src/components/SEO.tsx'), 'utf-8');
  // Pages that render their own Helmet as well. A title written in three
  // places drifts in three directions, and the symptom is a tab that says one
  // thing and a search result that says another.
  const PAGE_SOURCES = {
    '/privacy': 'src/pages/Privacy.tsx',
    '/terms': 'src/pages/Terms.tsx',
    '/collaborate': 'src/pages/Collaborate.tsx',
  };
  const ownSource = Object.fromEntries(
    Object.entries(PAGE_SOURCES).map(([path, file]) => [
      path,
      readFileSync(join(__dirname, '..', file), 'utf-8'),
    ]),
  );
  const drifted = STATIC_PAGES.filter((pg) => {
    if (!seoSource.includes(pg.title) || !seoSource.includes(pg.description)) return true;
    const own = ownSource[pg.path];
    return own ? !own.includes(pg.title) || !own.includes(pg.description) : false;
  }).map((pg) => pg.path);
  if (drifted.length) {
    console.error(
      `[prerender] static page metadata no longer matches ROUTE_META in SEO.tsx: ${drifted.join(', ')}`,
    );
    failProd('static page metadata drifted from SEO.tsx.');
  }
}

// The weddings page shares its packages/FAQ copy with the SPA through this
// JSON file, one source, so the page and what crawlers see cannot drift.
// FAQPage structured data is emitted into the STATIC HTML because Helmet-only
// JSON-LD needs JS execution, and rich-result eligibility shouldn't depend
// on Google's render pass.
const weddingPage = JSON.parse(
  readFileSync(join(__dirname, '..', 'src/data/wedding-page.json'), 'utf-8'),
);

let staticPages = 0;
for (const pg of STATIC_PAGES) {
  const canonical = `${SITE}${pg.path}`;
  let html = photoTemplate;
  html = html.replace(/[ \t]*<title>[\s\S]*?<\/title>\n?/, '');
  html = html.replace(/[ \t]*<meta name="description"[^>]*>\n?/, '');
  html = html.replace(/\s*<!-- Open Graph -->[\s\S]*?(?=\n\s*<!--(?! Open Graph)|\n\s*<script)/, '');
  html = html.replace(/\s*<meta\s+property="og:[^"]*"\s+content="[^"]*"\s*\/?>/g, '');
  html = html.replace(/\s*<link\s+rel="canonical"[^>]*>/g, '');

  const meta = `
    <title>${esc(pg.title)}</title>
    <meta name="description" content="${esc(pg.description)}" />
    <link rel="canonical" href="${canonical}" />${(PAGE_HEROES[pg.path] ?? [])
      .map(([photo, media]) => heroPreload(photo, media))
      .join('')}
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${esc(pg.title)}" />
    <meta property="og:description" content="${esc(pg.description)}" />
    <meta property="og:image" content="${pg.image}" />
    <meta property="og:image:alt" content="Vero Photography, Professional Photographer" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:site_name" content="Vero Photography" />
    <meta property="og:locale" content="en_US" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(pg.title)}" />
    <meta name="twitter:description" content="${esc(pg.description)}" />
    <meta name="twitter:image" content="${pg.image}" />
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "WebPage",
      "url": "${canonical}",
      "name": ${JSON.stringify(pg.title)},
      "description": ${JSON.stringify(pg.description)},
      "inLanguage": "en-US",
      "primaryImageOfPage": {
        "@type": "ImageObject",
        "url": ${JSON.stringify(pg.image)},
        "width": 1200,
        "height": 630
      }
    }
    </script>`;

  // Wedding-page extras: FAQPage schema in the head, and the packages +
  // FAQ text in the noscript body so the answers are crawlable verbatim.
  let extraMeta = '';
  let extraBody = pg.extra ? `\n        ${pg.extra}` : '';
  if (pg.path === '/wedding-photography') {
    const faqSchema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: weddingPage.faq.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    };
    extraMeta = `\n    <script type="application/ld+json">${JSON.stringify(faqSchema)}</script>`;
    extraBody +=
      `\n        <h2>Wedding Packages</h2>\n        <p>${esc(weddingPage.broadNote)}</p>` +
      weddingPage.packages
        .map(
          (p) =>
            `\n        <h3>${esc(p.name)}: ${esc(p.coverage)}, ${esc(p.price)}</h3>` +
            `\n        <p>${esc(p.tagline)} ${p.buildsOn ? `${esc(p.buildsOn)}: ` : 'Includes: '}${p.includes.map(esc).join('; ')}.</p>`,
        )
        .join('') +
      `\n        <p>${esc(weddingPage.addOns.map((a) => `${a.name}: ${a.detail}`).join(' '))}</p>` +
      `\n        <p>${esc(weddingPage.salesTax)}</p>` +
      `\n        <h2>Travel</h2>\n        <p>${esc(weddingPage.travel)}</p>` +
      `\n        <h2>Booking</h2>\n        <p>${esc(weddingPage.booking)}</p>` +
      `\n        <h2>Wedding Photography FAQ</h2>` +
      weddingPage.faq
        .map((f) => `\n        <h3>${esc(f.q)}</h3>\n        <p>${esc(f.a)}</p>`)
        .join('');
  }

  html = stripDefaultWebPage(html).replace('</head>', `${meta}${extraMeta}\n  </head>`);

  const noscript = `
    <noscript>
      <div style="max-width:800px;margin:0 auto;padding:40px 20px;font-family:sans-serif;">
        <h1>${esc(pg.heading)}</h1>
        <p>${esc(pg.description)}</p>${extraBody}
        <h2>Browse</h2>
        <ul>
          <li><a href="/">Home</a></li>
          <li><a href="/gallery">All work</a></li>
${LIVE_CATEGORIES.map((c) => `          <li><a href="/gallery/${c}">${esc(CATEGORY_META[c].heading)}</a></li>`).join('\n')}
          <li><a href="/wedding-photography">Wedding photography services</a></li>
          <li><a href="/journal">Journal</a></li>
          <li><a href="/about">About Veronika</a></li>
          <li><a href="/contact">Contact</a></li>
        </ul>
      </div>
    </noscript>`;
  html = html.replace('<div id="root"></div>', `<div id="root"></div>${noscript}`);

  writeFileSync(join(distDir, `${pg.path.replace(/^\//, '')}.html`), html);
  staticPages++;
}
console.log(`Pre-rendered ${staticPages} static marketing pages.`);
if (staticPages === 0) failProd('prerendered 0 static pages.');

// Every page written above must also be ROUTED, the same check the category
// list gets near the top. A prerendered file nothing rewrites to is served
// the SPA shell instead: home title, canonical /. /collaborate shipped that
// way, in the sitemap with its own page built, while Google was handed a
// duplicate of the home page. The journal and photo rules are checked here
// too, because vercel.json keeps /photo/*, /journal/* and /gallery/* out of
// the SPA fallback (so a dead slug gets public/404.html with a real 404):
// without their rewrite, every live page under them would 404 as well.
{
  const vercel = JSON.parse(readFileSync(join(__dirname, '..', 'vercel.json'), 'utf-8'));
  const rewrites = vercel.rewrites ?? [];
  const routes = (source, destination) => rewrites.some((r) => r.source === source && r.destination === destination);
  const needed = [
    ...STATIC_PAGES.map((pg) => [pg.path, `${pg.path}.html`]),
    ['/journal', '/journal.html'],
    ['/journal/:slug', '/journal/:slug.html'],
    ['/photo/:category/:photoId', '/photo/:category/:photoId.html'],
  ];
  const unrouted = needed.filter(([source, destination]) => !routes(source, destination));
  if (unrouted.length) {
    console.error(`\n[prerender] FATAL: prerendered but not routed by vercel.json: ${unrouted.map(([source]) => source).join(', ')}`);
    console.error('  Add {"source": "<path>", "destination": "<path>.html"} to its rewrites, before the SPA fallback.');
    process.exit(1);
  }
  if (!existsSync(join(distDir, '404.html'))) {
    console.error('\n[prerender] FATAL: dist/404.html is missing (public/404.html), so a dead /photo, /journal or /gallery URL would get Vercel\'s bare 404 page.');
    process.exit(1);
  }
}



// A green build that produced zero SEO pages is the exact failure this
// script used to ship silently. Never again on production.
if (totalPages === 0) {
  failProd('prerendered 0 photo pages.');
  console.warn('[prerender] 0 pages generated.');
}

// Regenerate sitemap.xml from the same DB data so it never drifts.
/**
 * src/pages/Weddings.tsx inlines six curated slugs rather than importing
 * photos.ts, because that module pulls photos.csv?raw (65KB) into the route
 * chunk. The tradeoff is that a renamed slug would 404 a tile on a commercial
 * page with nothing to catch it. This catches it, at build time.
 */
const WEDDINGS_PAGE_SLUGS = [
  'ocean-vows-ceremony',
  'loving-wedding-embrace-bw',
  'graceful-bride-bouquet',
  'wedding-champagne-celebration',
  'bride-greenhouse-serenity',
  'floral-wedding-kiss',
];
{
  const known = new Set(photos.filter((p) => p.category === 'weddings').map((p) => p.id));
  const missing = WEDDINGS_PAGE_SLUGS.filter((slug) => !known.has(slug));
  if (missing.length > 0) {
    failProd(
      `Weddings page references ${missing.length} slug(s) not in photos.csv: ${missing.join(', ')}. ` +
        `Update FEATURED in src/pages/Weddings.tsx and this list.`,
    );
    console.warn(`[prerender] weddings page slugs missing: ${missing.join(', ')}`);
  }
}

const staticUrls = [
  { loc: '/', changefreq: 'weekly', priority: '1.0' },
  { loc: '/about', changefreq: 'monthly', priority: '0.8' },
  { loc: '/contact', changefreq: 'monthly', priority: '0.8' },
  // Highest-priority commercial page after the homepage: weddings are 35% of
  // all inquiries, and this is the only page that answers what coverage,
  // travel and delivery actually look like.
  { loc: '/wedding-photography', changefreq: 'monthly', priority: '0.9' },
  // Surfaced by the reachability check below: /journal was linked from every
  // page's noscript nav but had never been listed here.
  { loc: '/journal', changefreq: 'weekly', priority: '0.7' },
  // Listed, unlike /privacy and /terms, because being FOUND is the entire
  // point of it. "wedding videographer northeastern pennsylvania" and "second
  // shooter scranton" are real queries with nobody local answering them, and
  // the videographer this page is trying to reach is the one hire the
  // business actually needs. Low priority: it is a recruiting page, and it
  // should never outrank the pages a couple is looking for.
  { loc: '/collaborate', changefreq: 'yearly', priority: '0.3' },
  { loc: '/gallery', changefreq: 'weekly', priority: '0.9' },
  ...LIVE_CATEGORIES.map((c) => ({ loc: `/gallery/${c}`, changefreq: 'weekly', priority: '0.85' })),
];

// Real per-URL <lastmod> from the DB, date-only. Google ignores changefreq and
// priority but does read lastmod when the values are credible, and with 229
// photo pages sitting in "Discovered - currently not indexed", it is one of
// the few recrawl signals we can legitimately send. Static pages carry none:
// we have no honest timestamp for them, and a fabricated one (e.g. build date
// on every deploy) is exactly what makes Google distrust the whole field.
const toLastmod = (d) => {
  if (!d) return null;
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? null : t.toISOString().slice(0, 10);
};

const photoUrls = photos.map((p) => ({
  loc: `/photo/${p.category}/${p.id}`,
  changefreq: 'monthly',
  priority: '0.7',
  lastmod: toLastmod(p.publishedAt),
}));

const journalUrls = posts.map((p) => ({
  loc: `/journal/${p.slug}`,
  changefreq: 'monthly',
  priority: '0.75',
  lastmod: toLastmod(p.updated_at || p.published_at),
}));

const allUrls = [...staticUrls, ...journalUrls, ...photoUrls];
const sitemapXml =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  allUrls
    .map(
      (u) =>
        `  <url>\n    <loc>${SITE}${u.loc}</loc>\n` +
        (u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : '') +
        `    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
    )
    .join('\n') +
  `\n</urlset>\n`;

writeFileSync(join(distDir, 'sitemap.xml'), sitemapXml);
console.log(
  `Wrote sitemap.xml with ${allUrls.length} URLs (${photoUrls.length} photos, ${journalUrls.length} journal posts).`,
);

// ---------------------------------------------------------------------------
// ai-catalog.json, at both paths agents look in.
//
// The ARD specification says the manifest lives at /.well-known/ai-catalog.json,
// but PageSpeed's agentic-browsing audit fetches /ai-catalog.json, and a path
// that does not exist here does not 404: the SPA rewrite answers it with
// index.html, so a validator gets "<!DOCTYPE" where it wanted JSON and reports
// the manifest as malformed rather than missing.
//
// public/ai-catalog.json is the one source of truth and Vite copies it to the
// root. This copies that same bytes into .well-known rather than committing a
// second file, because two files that must stay identical eventually do not.
{
  const src = join(distDir, 'ai-catalog.json');
  if (existsSync(src)) {
    mkdirSync(join(distDir, '.well-known'), { recursive: true });
    copyFileSync(src, join(distDir, '.well-known', 'ai-catalog.json'));
    console.log('Wrote .well-known/ai-catalog.json (copy of /ai-catalog.json).');
  } else {
    failProd('public/ai-catalog.json is missing, so the agent catalog would 404.');
  }
}

// ---------------------------------------------------------------------------
// Build manifest, a fingerprint of exactly what content this build baked in.
//
// Prerendered pages are a snapshot, so the site can be silently behind the
// database: a photo published in admin, or a journal post edited, changes
// nothing on disk until someone rebuilds. Without a record of what the last
// build contained there is no way to answer "is a rebuild needed?", so the
// rebuild button had to fire unconditionally and spend a build either way.
//
// api/admin/_rebuild-status.ts computes the SAME fingerprint live and compares
// it to this file. Counts catch publishes, unpublishes and deletions; the max
// updated_at catches edits to something already published. If you change the
// shape here, change it there, the two queries are deliberately identical and
// are the only thing keeping the comparison honest.
// ---------------------------------------------------------------------------
let manifest = { builtAt: new Date().toISOString(), photos: null, journal: null };
try {
  const [ph] = await sql`
    SELECT count(*)::int AS published, max(updated_at) AS latest
    FROM gallery_photos
    WHERE status = 'published' AND deleted_at IS NULL
  `;
  const [jo] = await sql`
    SELECT count(*)::int AS published, max(updated_at) AS latest
    FROM journal_posts
    WHERE status = 'published' AND published_at IS NOT NULL
  `;
  manifest = {
    builtAt: manifest.builtAt,
    photos: { published: ph.published, latest: ph.latest ? new Date(ph.latest).toISOString() : null },
    journal: { published: jo.published, latest: jo.latest ? new Date(jo.latest).toISOString() : null },
  };
} catch (err) {
  // A manifest we could not build must not fail the deploy, the worst case is
  // the button falls back to "unknown" and stays clickable, which is how it
  // behaved before this existed.
  console.warn(`[prerender] could not build content manifest: ${err.message}`);
}
writeFileSync(join(distDir, 'build-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(
  `Wrote build-manifest.json (photos ${manifest.photos?.published ?? '?'}, journal ${manifest.journal?.published ?? '?'}).`,
);

// ---------------------------------------------------------------------------
// Reachability check.
//
// The bug this exists to catch: for months every build printed "Pre-rendered
// 227 individual photo pages" and "Wrote sitemap.xml with 236 URLs" and went
// green, while exactly 13 pages were reachable by following links from the
// homepage. Both numbers count what was GENERATED. Neither can fail when the
// link graph is broken, because generating a page and linking to it are
// different things.
//
// So walk the graph the way a crawler that does not run JavaScript does:
// start at /, follow internal <a href>, resolve each URL to the file Vercel
// would actually serve for it, and repeat. Then assert every sitemap URL was
// discovered. Submitting a URL in a sitemap is a hint; being linked is what
// crawlers weight.
// ---------------------------------------------------------------------------
/**
 * Mirror of how Vercel resolves a URL for this project: /a/b is served by
 * dist/a/b.html when that file exists (the rewrites in vercel.json); anything
 * else falls through to the SPA shell, except under /photo/, /journal/ and
 * /gallery/, where a missing page is a real 404 (checked after the walk).
 * Modelling it generically (rather than listing the routes) is what keeps this
 * honest when new prerendered sections are added.
 */
const fileFor = (urlPath) => {
  if (urlPath === '/') return join(distDir, 'index.html');
  const candidate = join(distDir, `${urlPath.replace(/^\//, '')}.html`);
  if (existsSync(candidate)) return candidate;
  return join(distDir, 'index.html');
};

const internalLinks = (html) => {
  const out = new Set();
  for (const m of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gi)) {
    let href = m[1].trim();
    if (!href.startsWith('/')) continue;              // external, mailto:, tel:, #
    href = href.split('#')[0].split('?')[0];
    if (!href || href.startsWith('/assets/') || href.startsWith('/api/')) continue;
    if (href.length > 1 && href.endsWith('/')) href = href.slice(0, -1);
    out.add(href);
  }
  return out;
};

const reachable = new Set();
const queue = ['/'];
while (queue.length) {
  const urlPath = queue.shift();
  if (reachable.has(urlPath)) continue;
  reachable.add(urlPath);
  const file = fileFor(urlPath);
  if (!existsSync(file)) continue;
  for (const next of internalLinks(readFileSync(file, 'utf-8'))) {
    if (!reachable.has(next)) queue.push(next);
  }
}

const sitemapPaths = allUrls.map((u) => u.loc);
const unreachable = sitemapPaths.filter((loc) => !reachable.has(loc));
const orphanedFromSitemap = [...reachable].filter((r) => !sitemapPaths.includes(r));

console.log(
  `Link-reachable from /: ${reachable.size} pages (sitemap lists ${sitemapPaths.length}).`,
);

if (unreachable.length) {
  console.error(
    `[prerender] ${unreachable.length} sitemap URL(s) are NOT reachable by following links:`,
  );
  for (const u of unreachable.slice(0, 15)) console.error(`  - ${u}`);
  if (unreachable.length > 15) console.error(`  ... and ${unreachable.length - 15} more`);
  failProd(`${unreachable.length} sitemap URL(s) unreachable by link-walking.`);
} else {
  console.log('Every sitemap URL is reachable by following links from the homepage.');
}

// A link into /photo/, /journal/ or /gallery/ with no page behind it is now a
// 404 for whoever follows it, not the SPA shell, so it is a broken link.
{
  const dead = [...reachable].filter(
    (u) => /^\/(photo|journal|gallery)\//.test(u) && !existsSync(join(distDir, `${u.slice(1)}.html`)),
  );
  if (dead.length) {
    console.error(`[prerender] ${dead.length} internal link(s) point at a page that will 404:`);
    for (const u of dead.slice(0, 15)) console.error(`  - ${u}`);
    failProd(`${dead.length} internal link(s) to a missing /photo, /journal or /gallery page.`);
  } else {
    console.log('No internal link points at a missing /photo, /journal or /gallery page.');
  }
}

// Not fatal, a page can be legitimately linked without being a ranking
// target. Worth surfacing so the sitemap does not quietly fall behind.
if (orphanedFromSitemap.length) {
  console.warn(
    `[prerender] linked but absent from sitemap: ${orphanedFromSitemap.join(', ')}`,
  );
}


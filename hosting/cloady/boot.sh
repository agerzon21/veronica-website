#!/bin/sh
# The container's start (Dockerfile CMD): the two build steps that read the database, then the server.
#  1. The gallery's static photos (scripts/build-gallery-statics.mjs): every published photo without a file is exported
#     from Drive into the built site, and the manifest the functions read is written next to them. Photos exported before
#     are kept on the volume (FILES_DIR/gallery-photos), so a new image doesn't fetch them from Drive again.
#  2. The prerendered pages (scripts/prerender-photos.mjs): photo, category and journal pages and the sitemap.
#  3. The server (hosting/cloady/server.ts).
# On vero-preview (PREVIEW=1) only, first: the app's own Postgres gets the migrations and the stand-in data (preview-db.mjs).
# Done once per container: a restart of the same container keeps what it made (dist/.prerendered). A failed step is
# said loudly and the server starts anyway with what the image had, as a site with yesterday's pages beats no site.
set -u
cd /app
export DB_DRIVER=pg VERO_SERVER=1
CACHE="${FILES_DIR:-/data/files}/gallery-photos"
# A volume the server cannot write to loses every contract signed from now on: said first, loudly.
if [ -n "${FILES_DIR:-}" ] && ! ( mkdir -p "$FILES_DIR" && touch "$FILES_DIR/.writable" ) 2>/dev/null; then echo "boot: FILES_DIR ($FILES_DIR) is not writable: signed contracts cannot be saved"; fi
if [ "${PREVIEW:-}" = "1" ] && ! node hosting/cloady/preview-db.mjs; then echo "boot: STEP FAILED: the preview's stand-in database"; fi
if [ ! -f dist/.prerendered ]; then
  if [ -d "$CACHE" ]; then cp -Rn "$CACHE/." dist/assets/photos/ 2>/dev/null || true; fi
  if GALLERY_PHOTOS_DIR=/app/dist/assets/photos GALLERY_MANIFEST=/app/.server/api/_gallery-statics.json GALLERY_STATICS_AT_START= node scripts/build-gallery-statics.mjs; then
    mkdir -p "$CACHE" && cp -Rn dist/assets/photos/. "$CACHE/" 2>/dev/null || echo "boot: could not keep the photos on the volume"
  else echo "boot: STEP FAILED: the gallery's static photos (the image's own manifest stays)"; fi
  if ! node scripts/prerender-photos.mjs; then echo "boot: STEP FAILED: the prerendered pages (the SPA answers those addresses until the next start)"
  elif ! GALLERY_PHOTOS_DIR=/app/dist/assets/photos GALLERY_MANIFEST=/app/.server/api/_gallery-statics.json GALLERY_STATICS_AT_START= node scripts/build-gallery-statics.mjs --check; then echo "boot: STEP FAILED: a published photo has no file (tried again at the next start)"
  else date -u +%FT%TZ > dist/.prerendered; fi
fi
exec node .server/hosting/cloady/server.js

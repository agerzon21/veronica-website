# vero.photography in one container, for Cloady (or any Docker host). Vercel ignores this file and builds as always.
#   docker build -t vero .        then compose.yml (the site, its Postgres and the volume for the contracts)
# The image runs `npm run build` as Vercel does (every check, tsc, vite), except the two steps that read the database
# (the gallery's static photos and the prerendered pages): the database lives inside the app and can't be reached while
# an image is built, so hosting/cloady/boot.sh does those two when the container starts, then starts the server.
# The whole folder stays in the image because those two steps read src/ and scripts/ as the build does.
FROM node:22-bookworm-slim
# pg_dump 18 for the move (hosting/cloady/dbcopy.ts): at least the version of the databases it copies.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
 && install -d /usr/share/postgresql-common/pgdg \
 && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
 && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update && apt-get install -y --no-install-recommends postgresql-client-18 \
 && apt-get purge -y curl gnupg && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund && npm cache clean --force
COPY . .
# No git in the image (and no .git in its context): the "variants are committed" check of build-hero-variants.mjs is the commit's own.
ENV GALLERY_STATICS_AT_START=1 NO_GIT_IN_BUILD=1 TZ=:UTC
RUN npm run build && node hosting/cloady/build.mjs && chown -R node:node /app
# The volume's folder, owned by the user the server runs as: Docker gives a new named volume this owner (compose.yml `files`).
RUN mkdir -p /data/files && chown node:node /data/files
ENV NODE_ENV=production PORT=3000
USER node
EXPOSE 3000
CMD ["sh", "hosting/cloady/boot.sh"]

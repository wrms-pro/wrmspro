FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat openssl postgresql-client bash ffmpeg

# Install dependencies only when needed
FROM base AS deps
WORKDIR /app

COPY package.json package-lock.json* ./
COPY prisma ./prisma/
COPY prisma.config.ts ./prisma.config.ts
RUN npm ci

# Runtime packages, resolved in a clean tree.
#
# Next.js `output: 'standalone'` traces what the app imports and copies it, but
# the trace misses files for packages with native bindings and for Prisma's
# generated engine -- it copies their package.json and not the rest. Those have
# to be reinstalled at runtime.
#
# This used to be done by `rm -rf`-ing the stubs out of the standalone
# node_modules and running `npm install` on top. npm's dependency resolver then
# reads a tree whose graph no longer closes and dies with
# "Cannot read properties of null (reading 'edgesOut')" -- which is what it did,
# so the production image did not build at all.
#
# Installing into an empty directory and copying the result in means npm never
# sees the mixed tree. `FROM base` so native binaries match the runner's
# platform and libc.
FROM base AS runtime-deps
WORKDIR /runtime
# Pinned to the ranges package.json declares. `npm run check:deps` compares the
# two and fails when they drift -- which they had, to a 7.6.0 runtime under a
# 7.8.0-generated client.
RUN npm init -y > /dev/null \
    && npm install --omit=dev --no-audit --no-fund \
       prisma@7.9.1 \
       @prisma/client@7.8.0 \
       @prisma/adapter-pg@7.10.0 \
       dotenv@17.2.4 \
       tsx@4.23.13 \
       sharp@0.35.3
# `pg` is deliberately not named here. @prisma/adapter-pg depends on pg ^8.16.3
# and resolves it in this same install. Naming it separately meant picking a
# version by hand, and the hand-picked one (8.13.1) was below the range the
# adapter requires -- which check:deps caught only because it also noticed the
# project declares no `pg` at all.

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma client
RUN npx prisma generate

ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ARG APP_VERSION=development
ENV APP_VERSION=${APP_VERSION}
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --home /home/nextjs nextjs

# Copy public assets
COPY --from=builder /app/public ./public

# Set correct permissions for prerender cache
RUN mkdir .next && chown nextjs:nodejs .next

# Copy standalone build
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Copy prisma schema and config for migrations
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/prisma.config.ts ./prisma.config.ts

# Copy generated Prisma client
COPY --from=builder --chown=nextjs:nodejs /app/src/generated ./src/generated

# Drop the traced stubs, then lay the fully-resolved tree from `runtime-deps`
# over the top. COPY merges directories, so the clean packages and everything
# they depend on land in node_modules without npm ever reading a tree that is
# half-traced and half-real.
RUN rm -rf \
      /app/node_modules/pg \
      /app/node_modules/pg-types \
      /app/node_modules/pg-pool \
      /app/node_modules/pg-connection-string \
      /app/node_modules/pg-protocol \
      /app/node_modules/pg-int8 \
      /app/node_modules/pg-cloudflare \
      /app/node_modules/pgpass \
      /app/node_modules/postgres-array \
      /app/node_modules/postgres-bytea \
      /app/node_modules/postgres-date \
      /app/node_modules/postgres-interval \
      /app/node_modules/split2 \
      /app/node_modules/prisma \
      /app/node_modules/@prisma \
      /app/node_modules/.prisma

COPY --from=runtime-deps --chown=nextjs:nodejs /runtime/node_modules/ /app/node_modules/

# Assert the next-ws patch survived, rather than re-applying it.
#
# `package.json`'s `prepare` script runs `next-ws patch --yes`, and npm runs
# `prepare` after the `npm ci` in the deps stage -- so the builder's `next` is
# already patched and `next build` traces the patched copy into the standalone
# output. The runner used to re-apply the patch because the old in-place
# `npm install` re-resolved the tree and replaced that patched `next` with a
# fresh one from the registry. Nothing reinstalls `next` any more, so there is
# nothing to undo the patch.
#
# It is asserted rather than assumed because the failure is silent: an
# unpatched server accepts no WebSocket upgrades, so live updates and work
# board sync stop while every page still renders. That is the shape of bug
# that reaches production and stays there.
RUN grep -q "next-ws/server" /app/node_modules/next/dist/server/next-server.js \
    || (echo "next-ws patch missing from the standalone build: WebSocket routes would silently not work" && exit 1)

# sharp is the only native module in the tree. Its binary lives in a
# platform-specific optional dependency (@img/sharp-linuxmusl-x64 on this
# image), which is why it is installed by name in the runtime-deps stage
# against the platform the image actually runs on.

# Fail the build here rather than at the first certificate download: a native
# module that cannot be loaded throws while the route module is being
# evaluated, which reaches the browser as an empty HTTP 500 with nothing in it
# to explain itself.
RUN node -e "require('sharp'); console.log('sharp loads')"

# Copy init script
COPY --chown=nextjs:nodejs init-db.sh ./init-db.sh
RUN chmod +x ./init-db.sh

# Create uploads directories
RUN mkdir -p /app/data/uploads && chown -R nextjs:nodejs /app/data

USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

ENTRYPOINT ["./init-db.sh"]
CMD ["node", "server.js"]

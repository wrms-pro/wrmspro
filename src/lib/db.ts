import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { logger } from "@/lib/logger";
import { generatedEnv } from "./env";

const log = logger.child({ component: "db" });

// AWS Amplify Next.js SSR Lambda workaround:
// Ensure process.env is populated immediately upon module import
if (typeof process !== 'undefined' && process.env) {
  for (const [key, val] of Object.entries(generatedEnv)) {
    if (val && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  let url = process.env.DATABASE_URL || generatedEnv.DATABASE_URL || '';

  if (!url) {
    log.error('DATABASE_URL is missing or empty in createPrismaClient');
    throw new Error('[FATAL] DATABASE_URL is missing or empty!');
  }

  try {
    const u = new URL(url);
    log.info('initialising prisma with the pg adapter', {
      host: u.hostname,
      port: u.port || '5432',
      database: u.pathname.replace(/^\//, ''),
    });
  } catch {
    // An unparseable URL is not worth failing on here -- the connection
    // attempt below will say so far more precisely.
    log.info('initialising prisma with the pg adapter');
  }

  if (url.includes('sslmode=')) {
    url = url.replace(/([&?]sslmode=[^&]+)/g, '');
  }

  const isLocal = url.includes('localhost') || url.includes('127.0.0.1');

  // Hand PrismaPg a PoolConfig, never a `pg.Pool` instance.
  //
  // PrismaPg decides what it was handed with `poolOrConfig instanceof pg.Pool`,
  // resolved against the copy of `pg` the adapter loaded itself. That check is
  // an identity test, not a shape test, and it is why this only ever broke in
  // production: locally there is one `pg` and it passes. In the Amplify
  // standalone bundle the compiled server chunk and /var/task/node_modules
  // resolve `pg` separately, so a Pool constructed here is not an `instanceof`
  // the adapter's Pool. The check then falls through to the config branch and
  // the Pool object is read as a PoolConfig -- where there is no host, no
  // connectionString and no ssl to find -- so pg applies its own defaults and
  // dials 127.0.0.1:5432.
  //
  // That is the whole of "Can't reach database server at 127.0.0.1:5432". It
  // happens with a correct DATABASE_URL sitting in process.env, which is why
  // bundling the environment harder and re-binding the cached client never
  // moved it, and why a direct pg.Pool query to the same URL succeeds.
  //
  // Passing config removes the dependency on module identity entirely: the
  // adapter builds the pool with its own `pg`, from values it can read.
  const adapter = new PrismaPg({
    connectionString: url,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 5000,
    // Sized for the deployment, not left to pg's default of ten.
    //
    // On Amplify each Lambda container serves one request at a time, so a
    // pool here only ever parallelises the work of a single request: the
    // authenticated layout's wave of independent reads, plus whatever the
    // page fans out. Five covers that. Ten did nothing more for latency and
    // multiplied against every warm container -- eight of them would exhaust
    // a db.t3.micro's ~85 connections on their own -- and a frozen container
    // never fires its idle timer, so nothing gave them back.
    //
    // maxLifetime recycles a connection after five minutes even if it stays
    // busy, which is what eventually releases the ones a thawed container has
    // been holding since before it was frozen.
    max: 5,
    idleTimeoutMillis: 10_000,
    maxLifetimeSeconds: 300,
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });
}

export const db = new Proxy({} as PrismaClient, {
  get(target, prop) {
    const currentUrl = process.env.DATABASE_URL || generatedEnv.DATABASE_URL || '';
    if (!globalForPrisma.prisma || (globalForPrisma as any)._cachedUrl !== currentUrl) {
      if (currentUrl) {
        globalForPrisma.prisma = createPrismaClient();
        (globalForPrisma as any)._cachedUrl = currentUrl;
      } else if (!globalForPrisma.prisma) {
        globalForPrisma.prisma = createPrismaClient();
      }
    }
    return (globalForPrisma.prisma as any)[prop];
  }
});

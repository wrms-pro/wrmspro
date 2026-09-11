import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'health' })

/**
 * Liveness and readiness, for a load balancer.
 *
 * There was no health endpoint, so an ALB target group would have had to check
 * `/`. That works and is the wrong thing to do: `/` renders a full page
 * through the app router on every check, a few times a minute, forever — and
 * worse, it can return 200 while the database is unreachable, which is
 * precisely the state a health check exists to notice.
 *
 * ## What it checks, and what it deliberately does not
 *
 * `SELECT 1`. That is the whole check: can this task reach Postgres and get an
 * answer. It is not scoped to a tenant, touches no policied table, and needs
 * no session — a health check that could fail for an authorisation reason
 * would take the service out of rotation for a bug that is not about health.
 *
 * It does not check SMTP, Stripe, or the licence endpoint. Those are outbound
 * dependencies whose being down does not mean *this task* should be replaced,
 * and a health check that fails on a third party's outage turns their incident
 * into ours.
 *
 * ## Why 503 rather than 500
 *
 * 503 is the code a load balancer and an orchestrator both read as "not ready,
 * try another task". A 500 says the request failed, which invites a retry
 * against the same instance.
 */
export const dynamic = 'force-dynamic'

export async function GET() {
  const startedAt = Date.now()

  try {
    await db.$queryRaw`SELECT 1`
  } catch (err) {
    // Deliberately no error detail in the body. This endpoint is reachable
    // without authentication, and a connection string or a Postgres error can
    // name the host and the database. The cause goes to the logs, which is
    // where whoever is on call is already looking.
    //
    // That is what the comment said while the body carried `error` and
    // `stack` anyway, so a database outage published the Postgres message --
    // host, port, database, usually the user -- and a full stack trace to
    // anyone polling the endpoint. The words were right; the object was not.
    log.error('health check failed', {
      err: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err,
    })
    return NextResponse.json(
      { status: 'unhealthy', database: 'unreachable' },
      { status: 503, headers: { 'cache-control': 'no-store' } }
    )
  }

  return NextResponse.json(
    {
      status: 'ok',
      database: 'ok',
      // Which build is answering. On a rolling deploy this is the difference
      // between "the new version is live" and "the new version is running
      // somewhere and the old one is still serving".
      version: process.env.APP_VERSION ?? 'unknown',
      latencyMs: Date.now() - startedAt,
    },
    { headers: { 'cache-control': 'no-store' } }
  )
}

import type { Prisma } from '@prisma/client'
import { db } from '@/lib/db'
import { forEachOrganization } from '@/lib/cron/for-each-organization'
import { withTenant } from '@/lib/tenant-db'
import { signPayload } from './sign'
import { checkWebhookUrl } from './ssrf'
import { isDemoContext } from '@/lib/api-demo-guard'

/**
 * ## Tenancy, and why only half of this file needed converting
 *
 * `webhook_deliveries` carries no `organizationId` — it reaches its tenant
 * through `webhookId`, and the row-level policies do not cover it. `webhooks`
 * does carry one and is policied. That split is the whole story here:
 *
 *  - `updateMany`/`findMany`/`deleteMany` on delivery rows alone keep working
 *    with no tenant declared, which is why `recoverStuckDeliveries` is left on
 *    the module client rather than dressed up in a transaction that would buy
 *    nothing.
 *  - anything that *joins* to `webhooks` — the `include: { webhook: true }`
 *    that loads the URL and secret, the relation filter that finds an
 *    organisation's due rows — is policy-filtered. With no
 *    `app.current_organization` set, the join matches nothing.
 *
 * That second case is the dangerous one, because it does not raise. Before
 * this change `deliverOnce` would have loaded the delivery, found
 * `delivery.webhook` null, and returned — leaving the row parked in
 * `inflight` until the stuck-recovery sweep flipped it back, forever. Every
 * webhook in the product would have stopped firing the day the policies came
 * on, with nothing in the logs saying so.
 *
 * So `deliverOnce` now takes the organisation it is delivering for. Both
 * direct callers already have one; the cron sweep, which used to ask "which
 * rows anywhere are due?", now asks it once per workshop — ADR-014 class 3,
 * resolved the same way as every other sweep (see `forEachOrganization`).
 *
 * ## Three phases, not one transaction
 *
 * The claim, the HTTP POST and the outcome write cannot share a transaction.
 * A Postgres transaction held open across someone else's server is a
 * connection hostage to their timeout, and worse: the row recording the
 * failure would be rolled back on the way out. So this is claim-and-load in
 * one transaction, deliver outside every transaction, record the outcome in a
 * second one — the same shape the messaging code uses, and what
 * `check:network-in-tx` enforces.
 */

const DELIVERY_TIMEOUT_MS = 10_000
const RESPONSE_TRUNCATE_BYTES = 4096
const MAX_PAYLOAD_BYTES = 256 * 1024
const USER_AGENT = 'WRMS-Pro-Webhooks/1.0'
const AUTO_DISABLE_THRESHOLD = 20
const STUCK_INFLIGHT_MS = 5 * 60 * 1000

/**
 * attempt 1 → ~1m, 2 → ~5m, 3 → ~30m, 4 → ~2h, 5 → ~6h.
 */
function nextBackoff(attempt: number): Date {
  const base = [60, 300, 1800, 7200, 21_600][Math.min(attempt - 1, 4)] ?? 21_600
  const jitter = Math.floor(Math.random() * Math.min(base * 0.2, 60))
  return new Date(Date.now() + (base + jitter) * 1000)
}

/**
 * Atomic claim: flip status from pending/retrying → inflight only if no other
 * worker grabbed it. Returns false if another process already owns this row.
 *
 * The `webhook: { organizationId }` clause is not decoration. Delivery ids are
 * passed in from callers that discovered them elsewhere, and this is the point
 * at which a delivery belonging to another workshop stops: the claim finds
 * nothing, `count` is 0, and the caller returns without loading the URL or the
 * signing secret. Failing here rather than after the claim also matters —
 * a claim that succeeded and then bailed would leave the row `inflight` until
 * the stuck sweep rescued it.
 */
async function claimDelivery(
  tx: Prisma.TransactionClient,
  deliveryId: string,
  organizationId: string
): Promise<boolean> {
  const r = await tx.webhookDelivery.updateMany({
    where: {
      id: deliveryId,
      status: { in: ['pending', 'retrying'] },
      webhook: { organizationId },
    },
    data: { status: 'inflight' },
  })
  return r.count === 1
}

/**
 * Recover deliveries left in "inflight" by a crashed/killed worker. Anything
 * older than STUCK_INFLIGHT_MS gets flipped back to "retrying" so the next
 * cron tick will pick it up.
 *
 * Cross-organisation on purpose, and safe to leave that way: it touches only
 * `webhook_deliveries`, which the policies do not cover, and it decides what to
 * recover from a status and a timestamp rather than from anything tenant-owned.
 * There is no join to filter and no organisation to declare.
 */
export async function recoverStuckDeliveries(): Promise<number> {
  const cutoff = new Date(Date.now() - STUCK_INFLIGHT_MS)
  const r = await db.webhookDelivery.updateMany({
    where: { status: 'inflight', updatedAt: { lt: cutoff } },
    data: { status: 'retrying', nextRetryAt: new Date() },
  })
  return r.count
}

/**
 * Attempt one HTTP delivery. Atomically claims the row first; updates the
 * row in place with the outcome. Never throws.
 *
 * `organizationId` is the workshop the webhook belongs to. A delivery that
 * belongs to a different one is not claimed and not delivered.
 */
export async function deliverOnce(deliveryId: string, organizationId: string): Promise<void> {
  if (await isDemoContext(organizationId)) {
    return
  }

  // Phase 1: claim and load, one transaction, no network inside it.
  const delivery = await withTenant(organizationId, async (tx) => {
    const claimed = await claimDelivery(tx, deliveryId, organizationId)
    if (!claimed) return null

    return tx.webhookDelivery.findUnique({
      where: { id: deliveryId },
      include: { webhook: true },
    })
  })

  if (!delivery || !delivery.webhook) return

  if (!delivery.webhook.isActive) {
    await withTenant(organizationId, (tx) =>
      tx.webhookDelivery.update({
        where: { id: deliveryId },
        data: { status: 'failed', errorMessage: 'webhook is disabled' },
      })
    )
    return
  }

  const attempt = delivery.attempt + 1
  const startedAt = Date.now()
  const body = delivery.payload

  if (Buffer.byteLength(body, 'utf8') > MAX_PAYLOAD_BYTES) {
    await finalize(delivery.id, delivery.webhookId, organizationId, attempt, delivery.maxAttempts, {
      ok: false,
      statusCode: null,
      responseBody: null,
      errorMessage: 'payload exceeds maximum allowed size',
      durationMs: 0,
      forceFinal: true,
    })
    return
  }

  const safety = await checkWebhookUrl(delivery.webhook.url)
  if (!safety.ok) {
    await finalize(delivery.id, delivery.webhookId, organizationId, attempt, delivery.maxAttempts, {
      ok: false,
      statusCode: null,
      responseBody: null,
      errorMessage: `target rejected: ${safety.reason}`,
      durationMs: 0,
      forceFinal: true,
    })
    return
  }

  const signature = signPayload(delivery.webhook.secret, body)
  let statusCode: number | null = null
  let responseBody: string | null = null
  let errorMessage: string | null = null
  let ok = false

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS)

  // Phase 2: the delivery itself, outside every transaction.
  try {
    const res = await fetch(delivery.webhook.url, {
      method: 'POST',
      signal: controller.signal,
      redirect: 'manual',
      headers: {
        'content-type': 'application/json',
        'user-agent': USER_AGENT,
        'x-wrms-event': delivery.event,
        'x-wrms-delivery': delivery.id,
        'x-wrms-signature': signature,
        'x-wrms-attempt': String(attempt),
      },
      body,
    })
    statusCode = res.status
    if (statusCode >= 300 && statusCode < 400) {
      errorMessage = 'redirects are not followed for security'
      ok = false
    } else {
      const text = await res.text().catch(() => '')
      responseBody = text.slice(0, RESPONSE_TRUNCATE_BYTES)
      ok = res.ok
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      errorMessage = `timeout after ${DELIVERY_TIMEOUT_MS}ms`
    } else {
      errorMessage = err instanceof Error ? err.message : String(err)
    }
  } finally {
    clearTimeout(timeout)
  }

  // Phase 3: record what happened.
  await finalize(delivery.id, delivery.webhookId, organizationId, attempt, delivery.maxAttempts, {
    ok,
    statusCode,
    responseBody,
    errorMessage,
    durationMs: Date.now() - startedAt,
  })
}

async function finalize(
  deliveryId: string,
  webhookId: string,
  organizationId: string,
  attempt: number,
  maxAttempts: number,
  outcome: {
    ok: boolean
    statusCode: number | null
    responseBody: string | null
    errorMessage: string | null
    durationMs: number
    forceFinal?: boolean
  }
): Promise<void> {
  const finalAttempt = outcome.forceFinal || attempt >= maxAttempts
  const status = outcome.ok ? 'success' : finalAttempt ? 'failed' : 'retrying'
  const nextRetryAt = outcome.ok || finalAttempt ? null : nextBackoff(attempt)

  // One transaction: the delivery row and the webhook's health counters
  // describe the same event, and a crash between them would leave a webhook
  // that failed twenty times still reading as healthy.
  await withTenant(organizationId, async (tx) => {
    await tx.webhookDelivery.update({
      where: { id: deliveryId },
      data: {
        attempt,
        status,
        statusCode: outcome.statusCode,
        responseBody: outcome.responseBody,
        errorMessage: outcome.errorMessage,
        durationMs: outcome.durationMs,
        nextRetryAt,
        deliveredAt: outcome.ok ? new Date() : undefined,
      },
    })

    if (outcome.ok) {
      await tx.webhook.update({
        where: { id: webhookId },
        data: {
          lastTriggeredAt: new Date(),
          lastSuccessAt: new Date(),
          failureCount: 0,
        },
      })
      return
    }

    if (!finalAttempt) {
      await tx.webhook.update({
        where: { id: webhookId },
        data: { lastTriggeredAt: new Date() },
      })
      return
    }

    // Permanent failure — bump counter and auto-disable past the threshold so
    // we stop hammering a clearly-broken endpoint.
    const updated = await tx.webhook.update({
      where: { id: webhookId },
      data: {
        lastTriggeredAt: new Date(),
        lastFailureAt: new Date(),
        failureCount: { increment: 1 },
      },
      select: { failureCount: true, isActive: true },
    })

    if (updated.isActive && updated.failureCount >= AUTO_DISABLE_THRESHOLD) {
      await tx.webhook.update({
        where: { id: webhookId },
        data: { isActive: false },
      })
    }
  })
}

/**
 * Deliver everything that is due, one workshop at a time.
 *
 * `limit` is per organisation rather than across all of them, which is a
 * change worth naming: it used to be a global cap, so a single workshop with a
 * broken endpoint and a thousand queued retries could fill the batch and starve
 * everyone else for as long as it kept failing. Per-organisation, the worst it
 * can do is spend its own budget.
 *
 * Organisations are visited sequentially (`forEachOrganization`), so peak
 * concurrency is one workshop's batch rather than every workshop's at once —
 * and one workshop's failure no longer ends the tick for the rest.
 */
export async function processDueDeliveries(limit: number = 100): Promise<number> {
  const sweep = await forEachOrganization('webhook-deliveries', async (organizationId) => {
    const due = await withTenant(organizationId, (tx) =>
      tx.webhookDelivery.findMany({
        where: {
          status: { in: ['pending', 'retrying'] },
          OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: new Date() } }],
          webhook: { organizationId },
        },
        orderBy: { createdAt: 'asc' },
        take: limit,
        select: { id: true },
      })
    )

    // Outside the transaction above: every one of these is an HTTP POST.
    await Promise.allSettled(due.map((d) => deliverOnce(d.id, organizationId)))
    return due.length
  })

  return sweep.results.reduce((total, delivered) => total + delivered, 0)
}

export const __TEST__ = { nextBackoff, AUTO_DISABLE_THRESHOLD, MAX_PAYLOAD_BYTES }

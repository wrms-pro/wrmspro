import { createHash } from 'node:crypto'
import { ConflictError } from '@/lib/errors'
import { withTenant } from '@/lib/tenant-db'
import { isSchemaDriftError } from '@/lib/schema-safe-select'

export const IDEMPOTENCY_HEADER = 'idempotency-key'
const DEFAULT_TTL_SECONDS = 24 * 60 * 60

export function extractIdempotencyKey(request: Request | Headers): string | null {
  const headers = request instanceof Headers ? request : request.headers
  const raw = headers.get(IDEMPOTENCY_HEADER)
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 128) return null
  if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return null
  return trimmed
}

export function hashIdempotencyPayload(payload: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(payload ?? null))
    .digest('hex')
}

export type IdempotencyExecutionResult<T> = {
  replayed: boolean
  statusCode: number
  body: T
}

/**
 * Tenant-scoped mutation idempotency wrapper.
 *
 * Ensures the same `(organizationId, idempotencyKey)` executes at most once and
 * replays the cached outcome if retried or replayed from the offline queue.
 * Rejects key reuse with a mismatched payload (`409 Conflict`).
 * Falls back transparently if `idempotency_records` has not been migrated yet (`P2021`).
 */
export async function executeWithIdempotency<T>(input: {
  organizationId: string
  userId?: string | null
  idempotencyKey: string | null
  route: string
  method: string
  payload: unknown
  ttlSeconds?: number
  execute: () => Promise<{ statusCode?: number; body: T }>
}): Promise<IdempotencyExecutionResult<T>> {
  const {
    organizationId,
    userId = null,
    idempotencyKey,
    route,
    method,
    payload,
    ttlSeconds = DEFAULT_TTL_SECONDS,
    execute,
  } = input

  if (!idempotencyKey) {
    const fresh = await execute()
    return {
      replayed: false,
      statusCode: fresh.statusCode ?? 200,
      body: fresh.body,
    }
  }

  const requestHash = hashIdempotencyPayload(payload)
  const now = new Date()

  try {
    const existing = await withTenant(organizationId, (tx) =>
      tx.idempotencyRecord.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey,
          },
        },
        select: {
          id: true,
          requestHash: true,
          statusCode: true,
          responseBody: true,
          expiresAt: true,
        },
      })
    )

    if (existing && existing.expiresAt > now) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictError(
          'This Idempotency-Key was already used with a different request payload.'
        )
      }
      return {
        replayed: true,
        statusCode: existing.statusCode,
        body: existing.responseBody as T,
      }
    }
  } catch (err) {
    if (err instanceof ConflictError) throw err
    if (!isSchemaDriftError(err)) throw err
  }

  const outcome = await execute()
  const statusCode = outcome.statusCode ?? 200
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000)

  try {
    await withTenant(organizationId, async (tx) => {
      await tx.idempotencyRecord.upsert({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey,
          },
        },
        update: {
          userId,
          route,
          method,
          requestHash,
          statusCode,
          responseBody: (outcome.body ?? null) as never,
          expiresAt,
        },
        create: {
          organizationId,
          userId,
          idempotencyKey,
          route,
          method,
          requestHash,
          statusCode,
          responseBody: (outcome.body ?? null) as never,
          expiresAt,
        },
      })
    })
  } catch (err) {
    if (!isSchemaDriftError(err)) {
      const prismaCode = (err as { code?: unknown })?.code
      if (prismaCode === 'P2002') {
        const raced = await withTenant(organizationId, (tx) =>
          tx.idempotencyRecord.findUnique({
            where: {
              organizationId_idempotencyKey: {
                organizationId,
                idempotencyKey,
              },
            },
            select: {
              requestHash: true,
              statusCode: true,
              responseBody: true,
            },
          })
        )
        if (raced) {
          if (raced.requestHash !== requestHash) {
            throw new ConflictError(
              'This Idempotency-Key was already used with a different request payload.'
            )
          }
          return {
            replayed: true,
            statusCode: raced.statusCode,
            body: raced.responseBody as T,
          }
        }
      }
      throw err
    }
  }

  return {
    replayed: false,
    statusCode,
    body: outcome.body,
  }
}

/**
 * Non-blocking offline / failed-replay mutation queue.
 *
 * When a state-changing request cannot reach the server while offline (or hits a
 * network drop), it is parked here with its client-generated `Idempotency-Key`
 * so replaying on reconnect never duplicates records and never throws a dead
 * full-page error screen over the operator's workspace.
 */

export const OFFLINE_QUEUE_STORAGE_KEY = 'wrms_offline_mutation_queue'
export const OFFLINE_QUEUE_EVENT = 'wrms:offline-queue-changed'

export type QueuedMutationStatus = 'pending' | 'replaying' | 'parked'

export type QueuedMutation = {
  id: string
  idempotencyKey: string
  requestId: string
  url: string
  method: string
  headers: Record<string, string>
  body?: string
  status: QueuedMutationStatus
  attempts: number
  lastError?: string
  createdAt: string
}

export type OfflineQueueSummary = {
  total: number
  pending: number
  parked: number
  items: QueuedMutation[]
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function readOfflineQueue(): QueuedMutation[] {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(OFFLINE_QUEUE_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function writeOfflineQueue(items: QueuedMutation[]): void {
  const storage = getStorage()
  if (!storage) return
  try {
    if (items.length === 0) {
      storage.removeItem(OFFLINE_QUEUE_STORAGE_KEY)
    } else {
      storage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(items))
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT, { detail: summarizeQueue(items) }))
    }
  } catch {
    // Ignore storage quota errors silently; never crash UI on offline persistence
  }
}

export function summarizeQueue(items: QueuedMutation[] = readOfflineQueue()): OfflineQueueSummary {
  let pending = 0
  let parked = 0
  for (const item of items) {
    if (item.status === 'parked') parked++
    else pending++
  }
  return { total: items.length, pending, parked, items }
}

export function enqueueOfflineMutation(input: {
  idempotencyKey: string
  requestId: string
  url: string
  method: string
  headers: Record<string, string>
  body?: string
  lastError?: string
  parkImmediately?: boolean
}): QueuedMutation {
  const existing = readOfflineQueue()
  const duplicate = existing.find((item) => item.idempotencyKey === input.idempotencyKey)
  if (duplicate) return duplicate

  const entry: QueuedMutation = {
    id: input.idempotencyKey,
    idempotencyKey: input.idempotencyKey,
    requestId: input.requestId,
    url: input.url,
    method: input.method,
    headers: input.headers,
    body: input.body,
    status: input.parkImmediately ? 'parked' : 'pending',
    attempts: input.parkImmediately ? 1 : 0,
    lastError: input.lastError,
    createdAt: new Date().toISOString(),
  }
  writeOfflineQueue([...existing, entry])
  return entry
}

export async function replayOfflineQueue(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  options: { includeParked?: boolean } = {}
): Promise<OfflineQueueSummary> {
  const current = readOfflineQueue()
  if (current.length === 0) return summarizeQueue([])

  const remaining: QueuedMutation[] = []
  for (const item of current) {
    if (item.status === 'parked' && !options.includeParked) {
      remaining.push(item)
      continue
    }

    try {
      const response = await fetchImpl(item.url, {
        method: item.method,
        headers: {
          ...item.headers,
          'Idempotency-Key': item.idempotencyKey,
          'x-request-id': item.requestId,
          'x-offline-replay': '1',
        },
        body: item.body,
        credentials: 'include',
      })

      if (!response.ok) {
        remaining.push({
          ...item,
          status: 'parked',
          attempts: item.attempts + 1,
          lastError: `HTTP ${response.status}`,
        })
      }
      // Successful replay removes the entry from remaining
    } catch (err) {
      remaining.push({
        ...item,
        status: 'parked',
        attempts: item.attempts + 1,
        lastError: err instanceof Error ? err.message : 'Network error',
      })
    }
  }

  writeOfflineQueue(remaining)
  return summarizeQueue(remaining)
}

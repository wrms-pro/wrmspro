/**
 * When to retry a realtime socket, and when to stop.
 *
 * The notification and work-board sockets retried every 3 seconds, forever.
 * On the production host the endpoint answers 426 (Amplify's Lambda cannot
 * hold a WebSocket, and its install skips the next-ws patch), so every open
 * app tab made a request -- and an auth check against the database -- every
 * 3 seconds for as long as it stayed open, with nothing to show for it.
 *
 * Now: exponential backoff with jitter, capped at a minute, and a socket that
 * has never managed to open gives up after a few tries. One that has been
 * connected before keeps trying (a deploy or restart drops it), still backing
 * off. The page works without the socket; it just is not live-updated.
 */
export const WS_BASE_DELAY_MS = 3_000
export const WS_MAX_DELAY_MS = 60_000
export const WS_MAX_ATTEMPTS_NEVER_OPENED = 6

/** Delay before retry number `attempt` (1-based), or null to stop retrying. */
export function wsReconnectDelay(
  attempt: number,
  everOpened: boolean,
  random: () => number = Math.random
): number | null {
  if (!everOpened && attempt > WS_MAX_ATTEMPTS_NEVER_OPENED) return null
  const exp = Math.min(WS_MAX_DELAY_MS, WS_BASE_DELAY_MS * 2 ** (attempt - 1))
  // +/- 20 % so many tabs reconnecting after one restart do not arrive together.
  return Math.round(exp * (0.8 + random() * 0.4))
}

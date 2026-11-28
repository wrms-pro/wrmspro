import { describe, expect, it } from 'vitest'
import { WS_MAX_ATTEMPTS_NEVER_OPENED, WS_MAX_DELAY_MS, wsReconnectDelay } from '@/lib/ws-backoff'

const noJitter = () => 0.5 // multiplier 1.0

describe('wsReconnectDelay', () => {
  it('backs off exponentially from 3 s', () => {
    expect([1, 2, 3, 4].map((n) => wsReconnectDelay(n, true, noJitter))).toEqual([
      3000, 6000, 12000, 24000,
    ])
  })

  it('never waits more than a minute', () => {
    expect(wsReconnectDelay(20, true, noJitter)).toBe(WS_MAX_DELAY_MS)
  })

  it('gives up on a socket that has never opened', () => {
    // Production answers 426: retrying every 3 s forever was a request and an
    // auth check per open tab, every 3 s, for nothing.
    expect(wsReconnectDelay(WS_MAX_ATTEMPTS_NEVER_OPENED, false, noJitter)).not.toBeNull()
    expect(wsReconnectDelay(WS_MAX_ATTEMPTS_NEVER_OPENED + 1, false, noJitter)).toBeNull()
  })

  it('keeps retrying one that has connected before', () => {
    expect(wsReconnectDelay(50, true, noJitter)).toBe(WS_MAX_DELAY_MS)
  })

  it('spreads reconnects by +/- 20 %', () => {
    expect(wsReconnectDelay(1, true, () => 0)).toBe(2400)
    expect(wsReconnectDelay(1, true, () => 1)).toBe(3600)
  })
})

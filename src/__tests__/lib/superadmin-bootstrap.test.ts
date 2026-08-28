/**
 * Who becomes platform super admin on first registration.
 *
 * `isSuperAdmin` is not a tenant role -- it short-circuits the permission check
 * in resolveAuthorization and the category check on the file route, so it reads
 * across organisation boundaries. Handing it to whoever registers first is the
 * correct bootstrap for a self-hosted install and a land-grab on a hosted one.
 */
import { describe, expect, it } from 'vitest'
import { shouldBootstrapSuperAdmin } from '@/lib/superadmin-bootstrap'

describe('shouldBootstrapSuperAdmin', () => {
  describe('self-hosted', () => {
    it('promotes the first user', () => {
      // Somebody has to be able to administer a fresh install.
      expect(shouldBootstrapSuperAdmin({ userCount: 1, cloudMode: false })).toBe(true)
    })

    it('promotes nobody afterwards', () => {
      expect(shouldBootstrapSuperAdmin({ userCount: 2, cloudMode: false })).toBe(false)
      expect(shouldBootstrapSuperAdmin({ userCount: 50, cloudMode: false })).toBe(false)
    })
  })

  describe('cloud', () => {
    it('refuses the first user', () => {
      // The case this exists for. Sign-up is public, so "first to register"
      // is a race whose prize is every tenant's data.
      expect(shouldBootstrapSuperAdmin({ userCount: 1, cloudMode: true })).toBe(false)
    })

    it('refuses everyone else too', () => {
      expect(shouldBootstrapSuperAdmin({ userCount: 2, cloudMode: true })).toBe(false)
    })
  })

  it('never promotes on a count that cannot be a first registration', () => {
    // The hook counts *after* the insert, so 0 should be unreachable. If it
    // ever is, the safe answer is still no.
    expect(shouldBootstrapSuperAdmin({ userCount: 0, cloudMode: false })).toBe(false)
    expect(shouldBootstrapSuperAdmin({ userCount: -1, cloudMode: false })).toBe(false)
  })

  it('lets cloud mode override every other consideration', () => {
    // Reading it the other way round -- count first, then mode -- is the bug.
    const counts = [0, 1, 2, 100]
    expect(
      counts.map((userCount) => shouldBootstrapSuperAdmin({ userCount, cloudMode: true }))
    ).toEqual([false, false, false, false])
  })
})

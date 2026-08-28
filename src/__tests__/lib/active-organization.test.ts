/**
 * Which workshop a multi-org user lands in when they have not chosen one.
 *
 * This was `findFirst({ where: { userId } })` with no `orderBy`, so Postgres
 * returned whichever row the planner yielded first. That can change between
 * queries, after a VACUUM, or when the plan changes -- so a user belonging to
 * two workshops could land in a different one on each page load, and two
 * concurrent requests could disagree about which organisation they were acting
 * in. A record created in one would then not appear in the list the user was
 * looking at.
 */
import { describe, expect, it } from 'vitest'
import { pickDefaultMembership } from '@/lib/active-organization'

const member = (id: string, organizationId: string, role = 'member') => ({
  id,
  organizationId,
  role,
})

describe('pickDefaultMembership', () => {
  it('returns null when the user belongs to nothing', () => {
    // withAuth turns this into "No organization found".
    expect(pickDefaultMembership([])).toBeNull()
  })

  it('returns the only membership', () => {
    expect(pickDefaultMembership([member('m1', 'org-a')])?.organizationId).toBe('org-a')
  })

  it('prefers a workshop the user owns over one they were invited to', () => {
    // Someone who owns a workshop and was also invited elsewhere should land
    // in their own, regardless of which membership is older.
    const picked = pickDefaultMembership([
      member('m1', 'org-invited', 'member'),
      member('m2', 'org-owned', 'owner'),
    ])
    expect(picked?.organizationId).toBe('org-owned')
  })

  it('ranks owner above admin above member', () => {
    const picked = pickDefaultMembership([
      member('m1', 'org-member', 'member'),
      member('m2', 'org-admin', 'admin'),
      member('m3', 'org-owner', 'owner'),
    ])
    expect(picked?.organizationId).toBe('org-owner')
  })

  it('falls back to the earliest membership at equal rank', () => {
    // cuids embed a timestamp, so ascending id is chronological -- the
    // workshop they have had longest, which is almost always the one they mean.
    const picked = pickDefaultMembership([
      member('m3', 'org-newest'),
      member('m1', 'org-oldest'),
      member('m2', 'org-middle'),
    ])
    expect(picked?.organizationId).toBe('org-oldest')
  })

  it('is stable no matter what order the database returns rows in', () => {
    // The actual bug: the answer must not depend on the query plan.
    const rows = [
      member('m3', 'org-c', 'member'),
      member('m1', 'org-a', 'member'),
      member('m2', 'org-b', 'owner'),
    ]
    const permutations = [
      [rows[0], rows[1], rows[2]],
      [rows[2], rows[1], rows[0]],
      [rows[1], rows[2], rows[0]],
      [rows[0], rows[2], rows[1]],
    ]
    const picked = permutations.map((p) => pickDefaultMembership(p)?.organizationId)
    expect(new Set(picked).size).toBe(1)
    expect(picked[0]).toBe('org-b')
  })

  it('does not mutate the caller array', () => {
    // It sorts, and the caller holds the rows it just fetched.
    const rows = [member('m3', 'org-c'), member('m1', 'org-a')]
    pickDefaultMembership(rows)
    expect(rows.map((r) => r.id)).toEqual(['m3', 'm1'])
  })

  it('treats an absent role as an ordinary member rather than crashing', () => {
    const picked = pickDefaultMembership([
      { id: 'm2', organizationId: 'org-b', role: null },
      { id: 'm1', organizationId: 'org-a' },
    ])
    expect(picked?.organizationId).toBe('org-a')
  })

  it('keeps whatever else the caller selected', () => {
    // cached-session selects roleId and the custom role's permissions too; the
    // picked row must carry them through.
    const picked = pickDefaultMembership([
      { id: 'm1', organizationId: 'org-a', role: 'owner', roleId: 'r1' },
    ])
    expect(picked).toMatchObject({ roleId: 'r1' })
  })
})

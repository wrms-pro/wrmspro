/**
 * Which workshop an inbound SMS webhook belongs to.
 *
 * This was three copies of one lookup, one per provider handler, each asking
 * `app_settings` whose value is the presented secret and taking its
 * organisation. `app_settings` is policied, so under row-level security that
 * lookup matches nothing, the handler answers 403, and every inbound SMS in
 * the product is rejected — silently, from the workshop's point of view: the
 * replies just stop.
 *
 * So the URL now carries `org` beside the secret and the lookup is scoped. The
 * old shape still resolves, because workshops that already configured SMS are
 * not going to re-paste a URL on our schedule; it warns instead, and that
 * warning is the migration list.
 *
 * The tests worth having are about what `org` does and does not buy. It says
 * which workshop's secret to compare against. It is not itself a credential,
 * and supplying someone else's must fail.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const warn = vi.fn()
vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({
      info: vi.fn(),
      warn: (...a: unknown[]) => warn(...a),
      error: vi.fn(),
      debug: vi.fn(),
    }),
  },
}))

vi.mock('@/lib/db', () => ({
  db: {
    $executeRaw: vi.fn(),
    $transaction: vi.fn(),
    appSetting: { findFirst: vi.fn() },
  },
}))

import { db } from '@/lib/db'
import { TENANT_SETTING } from '@/lib/tenant-db'
import { ORG_SMS_KEYS } from '@/features/sms/Schema/smsSettingsSchema'
import { resolveInboundOrganization } from '@/features/sms/Lib/resolveInboundOrganization'

const ORG_A = 'org-a'
const SECRET = 'whsec-org-a-inbound'

let declared: string[] = []

const urlFor = (params: Record<string, string>) => {
  const url = new URL('https://shop.example/api/webhooks/sms/twilio')
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return url
}

beforeEach(() => {
  vi.resetAllMocks()
  declared = []
  warn.mockClear()

  vi.mocked(db.$executeRaw).mockImplementation((async (_s: unknown, ...values: unknown[]) => {
    if (String(values[0]) === TENANT_SETTING) declared.push(String(values[1]))
    return 1
  }) as never)
  vi.mocked(db.$transaction).mockImplementation((async (fn: (c: unknown) => unknown) =>
    fn(db)) as never)
})

describe('the scoped URL shape', () => {
  it('declares the organisation before reading anything', async () => {
    vi.mocked(db.appSetting.findFirst).mockResolvedValue({ value: SECRET } as never)

    const org = await resolveInboundOrganization(urlFor({ org: ORG_A, org_secret: SECRET }))

    expect(org).toBe(ORG_A)
    expect(declared).toEqual([ORG_A])
    expect(vi.mocked(db.appSetting.findFirst)).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: ORG_A, key: ORG_SMS_KEYS.SMS_WEBHOOK_SECRET },
      })
    )
  })

  it('still checks the secret — `org` says which one, not that it is right', async () => {
    // The whole risk of putting the organisation in the URL: if naming a
    // workshop were enough, anyone could post inbound messages into anyone's
    // inbox. It is not enough, and this is where that is held.
    vi.mocked(db.appSetting.findFirst).mockResolvedValue({ value: SECRET } as never)

    const org = await resolveInboundOrganization(
      urlFor({ org: ORG_A, org_secret: 'not-the-right-secret' })
    )

    expect(org).toBeNull()
  })

  it('refuses a workshop that has no secret configured', async () => {
    vi.mocked(db.appSetting.findFirst).mockResolvedValue(null)

    const org = await resolveInboundOrganization(urlFor({ org: ORG_A, org_secret: SECRET }))

    expect(org).toBeNull()
  })

  it('does not fall back to the unscoped lookup when org is present', async () => {
    // Falling back would undo the whole point: a wrong `org` would then find
    // the right workshop anyway, and the scoped path would never be exercised.
    vi.mocked(db.appSetting.findFirst).mockResolvedValue(null)

    await resolveInboundOrganization(urlFor({ org: 'org-that-does-not-exist', org_secret: SECRET }))

    expect(vi.mocked(db.appSetting.findFirst)).toHaveBeenCalledTimes(1)
  })
})

describe('the legacy URL shape', () => {
  it('resolves, and says it will stop working', async () => {
    vi.mocked(db.appSetting.findFirst).mockResolvedValue({ organizationId: ORG_A } as never)

    const org = await resolveInboundOrganization(urlFor({ org_secret: SECRET }))

    expect(org).toBe(ORG_A)
    // No transaction: there is no tenant to declare, which is exactly the
    // problem being warned about.
    expect(declared).toEqual([])
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('will stop working under RLS'),
      expect.objectContaining({ organizationId: ORG_A })
    )
  })

  it('names the workshop in the warning, so there is a list to migrate', async () => {
    vi.mocked(db.appSetting.findFirst).mockResolvedValue({ organizationId: ORG_A } as never)

    await resolveInboundOrganization(urlFor({ org_secret: SECRET }))

    const [, context] = warn.mock.calls[0] as [string, { organizationId: string; remedy: string }]
    expect(context.organizationId).toBe(ORG_A)
    expect(context.remedy).toMatch(/Settings/)
  })

  it('returns null for a secret matching no workshop, and warns about nothing', async () => {
    vi.mocked(db.appSetting.findFirst).mockResolvedValue(null)

    const org = await resolveInboundOrganization(urlFor({ org_secret: 'made-up' }))

    expect(org).toBeNull()
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('no secret at all', () => {
  it('resolves nothing without touching the database', async () => {
    const org = await resolveInboundOrganization(urlFor({ org: ORG_A }))

    expect(org).toBeNull()
    expect(vi.mocked(db.appSetting.findFirst)).not.toHaveBeenCalled()
  })
})

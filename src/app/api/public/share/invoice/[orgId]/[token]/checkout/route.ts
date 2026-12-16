import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withTenant } from '@/lib/tenant-db'
import { getPaymentProvider, getEnabledProviders } from '@/lib/payment-providers'
import { rateLimit } from '@/lib/rate-limit'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { isDemoContext } from '@/lib/api-demo-guard'
import { calculateInvoiceAmounts } from '@/features/invoices/Lib/invoiceAmounts'
import { apiError } from '@/lib/api-error'
import { showableStripeError } from '@/lib/stripe-errors'
import { moneyFromColumn } from '@/lib/money-prisma'
import { isShareExpired, readShareExpiryRules, shareExpiry } from '@/lib/share-expiry'
import { resolveWorkshopTimeZone } from '@/lib/timezone'

const checkoutSchema = z.object({
  provider: z.enum(['stripe', 'vipps', 'paypal']),
  amount: z.number().positive(),
})

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orgId: string; token: string }> }
) {
  const limited = await rateLimit(request, { limit: 10, windowMs: 60_000 })
  if (limited) return limited

  try {
    const { orgId: orgParam, token } = await params

    // Resolve slug (e.g. "egelandauto") or UUID to the real org ID
    const resolvedOrg = await resolvePortalOrg(orgParam)
    const orgId = resolvedOrg?.id ?? orgParam

    if (await isDemoContext(orgId)) {
      return NextResponse.json({
        url: `${process.env.NEXT_PUBLIC_APP_URL || ''}/share/invoice/${orgParam}/${token}?demo_payment=mock`,
      })
    }

    // Scoped to the organisation the URL names rather than found by token and
    // compared afterwards. This route takes a payment, so the lookup that
    // decides which invoice is being paid should not be able to reach outside
    // the workshop the link belongs to in the first place.
    const invoice = await withTenant(orgId, (tx) =>
      tx.invoice.findFirst({
        where: {
          organizationId: orgId,
          OR: [{ publicToken: token }, { serviceRecord: { publicToken: token } }],
        },
        include: {
          payments: true,
          serviceRecord: {
            include: {
              partItems: true,
              laborItems: true,
              vehicle: {
                select: { organizationId: true },
              },
            },
          },
        },
      })
    )

    if (!invoice) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    // A withdrawn invoice cannot be paid. The share link keeps working after a
    // void -- deliberately, so the customer can still see what they were sent
    // -- and nothing here knew that voiding existed, so this endpoint would
    // take a card payment for a document the workshop had already taken back.
    // Refunding that is a great deal harder than refusing it.
    if (invoice.voidedAt) {
      return NextResponse.json(
        { error: 'This invoice has been cancelled and can no longer be paid.' },
        { status: 400 }
      )
    }

    const record = { ...invoice.serviceRecord, ...invoice, id: invoice.serviceRecordId }

    const body = await request.json()
    const parsed = checkoutSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.flatten() },
        { status: 400 }
      )
    }

    const { provider, amount } = parsed.data

    // The share page shows the customer this same figure, from this same
    // function, so the number they read is the number their card is charged
    // against. Exact throughout: as floats a settled invoice lands near 1e-13
    // rather than 0, which is greater than zero, so it never reports as paid
    // in full and would still admit another charge.
    const { balanceDue } = calculateInvoiceAmounts(record)

    if (!balanceDue.isPositive()) {
      return NextResponse.json({ error: 'Invoice is already paid in full' }, { status: 400 })
    }

    // The extra cent has always been tolerated here. Keep it: an overpayment
    // that used to go through still should.
    const maxAmount = balanceDue.add(moneyFromColumn(0.01))
    if (amount < 0.01 || moneyFromColumn(amount).greaterThan(maxAmount)) {
      return NextResponse.json(
        { error: `Amount must be between 0.01 and ${balanceDue.toString(2)}` },
        { status: 400 }
      )
    }

    // Load org payment settings
    const settings = await withTenant(orgId, (tx) =>
      tx.appSetting.findMany({
        where: { organizationId: orgId },
      })
    )
    const settingsMap: Record<string, string> = {}
    for (const s of settings) settingsMap[s.key] = s.value

    const srFacts = invoice.serviceRecord as unknown as {
      sharedAt?: Date | null
      shareRenewedAt?: Date | null
      shareExpiresAt?: Date | null
      shareNeverExpires?: boolean
      manuallyPaidAt?: Date | null
    }
    const rules = readShareExpiryRules(settingsMap)
    const timeZone = resolveWorkshopTimeZone(
      settingsMap['workshop.timezone'],
      settingsMap['workshop.timezoneDetected']
    )
    const linkExpiry = shareExpiry(
      {
        sharedAt: srFacts.sharedAt ?? null,
        renewedAt: srFacts.shareRenewedAt ?? null,
        expiresAt: srFacts.shareExpiresAt ?? null,
        neverExpires: srFacts.shareNeverExpires ?? false,
        payment: { paid: false, at: srFacts.manuallyPaidAt ?? null },
      },
      rules.invoice,
      timeZone
    )
    if (isShareExpired(linkExpiry)) {
      return NextResponse.json({ error: 'Share link expired' }, { status: 410 })
    }

    const enabledProviders = getEnabledProviders(settingsMap)
    if (!enabledProviders.includes(provider)) {
      return NextResponse.json(
        { error: `Payment provider "${provider}" is not enabled` },
        { status: 400 }
      )
    }

    const currencyCode = settingsMap['workshop.currencyCode'] || 'AUD'
    const invoiceNumber = record.invoiceNumber || `INV-${record.id.slice(-8).toUpperCase()}`

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || ''
    const invoiceUrl = `${appUrl}/share/invoice/${orgId}/${token}`

    const paymentProvider = getPaymentProvider(provider, settingsMap)
    const result = await paymentProvider.createCheckout({
      amount,
      currency: currencyCode,
      invoiceNumber,
      description: `Payment for ${invoiceNumber} - ${record.title}`,
      successUrl: invoiceUrl,
      cancelUrl: invoiceUrl,
      serviceRecordId: record.id,
      orgId,
    })

    return NextResponse.json(result)
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: 'Checkout failed',
      context: { route: 'share/invoice/checkout' },
    })
  }
}

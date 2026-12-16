import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withTenant } from '@/lib/tenant-db'
import { columnFromMoney } from '@/lib/money-prisma'
import { getPaymentProvider, getEnabledProviders } from '@/lib/payment-providers'
import { rateLimit } from '@/lib/rate-limit'
import { notify } from '@/lib/notify'
import { resolvePortalOrg } from '@/lib/portal-slug'
import { apiError } from '@/lib/api-error'
import { findSharedDocument } from '@/lib/share-link.server'

const verifySchema = z.object({
  provider: z.enum(['stripe', 'vipps', 'paypal']),
  externalId: z.string().min(1),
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

    const shared = await findSharedDocument('invoice', token, orgId)
    if (!shared) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    if (!shared.open) {
      return NextResponse.json({ error: 'Share link expired' }, { status: 410 })
    }

    const invoice = await withTenant(orgId, (tx) =>
      tx.invoice.findFirst({
        where: {
          organizationId: orgId,
          OR: [{ publicToken: token }, { serviceRecord: { publicToken: token } }],
        },
        include: {
          customer: { select: { name: true } },
          serviceRecord: {
            include: {
              vehicle: { select: { id: true, customer: { select: { name: true } } } },
            },
          },
        },
      })
    )

    if (!invoice) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    const body = await request.json()
    const parsed = verifySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request', details: parsed.error.flatten() },
        { status: 400 }
      )
    }

    const { provider, externalId } = parsed.data

    // Load org payment settings
    const settings = await withTenant(orgId, (tx) =>
      tx.appSetting.findMany({
        where: { organizationId: orgId },
      })
    )
    const settingsMap: Record<string, string> = {}
    for (const s of settings) settingsMap[s.key] = s.value

    const enabledProviders = getEnabledProviders(settingsMap)
    if (!enabledProviders.includes(provider)) {
      return NextResponse.json({ error: `Provider "${provider}" is not enabled` }, { status: 400 })
    }

    const paymentProvider = getPaymentProvider(provider, settingsMap)
    const result = await paymentProvider.verifyPayment(externalId)

    if (!result || !result.paid) {
      return NextResponse.json({ verified: false })
    }

    // The provider call above is a network round trip and stays outside. The
    // check and the write go together -- see the Payment model for why that
    // narrows the window rather than closing it.
    const recorded = await withTenant(orgId, async (tx) => {
      const existing = await tx.payment.findFirst({
        where: { externalId },
      })
      if (existing) return false

      await tx.payment.create({
        data: {
          amount: columnFromMoney(result.amount),
          method: provider,
          provider,
          externalId,
          serviceRecordId: invoice.serviceRecordId,
          invoiceId: invoice.id,
        },
      })
      return true
    })

    if (recorded) {
      // Outside the transaction: it sends a bell and an email.
      notify({
        organizationId: orgId,
        type: 'invoice_payment',
        title: 'Invoice Payment Received',
        message: `${(invoice.customer ?? invoice.serviceRecord.vehicle?.customer)?.name || 'A customer'} paid ${result.amount.toString(2)} for invoice ${invoice.invoiceNumber || invoice.serviceRecord.title}`,
        entityType: 'invoice',
        entityId: invoice.id,
        entityUrl: invoice.serviceRecord.vehicle
          ? `/vehicles/${invoice.serviceRecord.vehicle.id}?tab=service&record=${invoice.serviceRecordId}`
          : `/sales/${invoice.serviceRecordId}`,
      })
    }

    return NextResponse.json({
      verified: true,
      // A display value crossing the wire, which the client formats. `toNumber`
      // belongs at exactly this edge and nowhere earlier.
      amount: result.amount.toNumber(),
    })
  } catch (error) {
    return apiError(error, {
      fallback: 'Verification failed',
      context: { route: 'share/invoice/verify' },
    })
  }
}

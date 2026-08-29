import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getPaymentProvider, getEnabledProviders } from "@/lib/payment-providers";
import { rateLimit } from "@/lib/rate-limit";
import { resolvePortalOrg } from "@/lib/portal-slug";
import { calculateDiscountAmountExact, calculateStoredTotalsExact } from "@/lib/tax";
import { Money } from "@/lib/money";
import { apiError } from "@/lib/api-error";
import { showableStripeError } from "@/lib/stripe-errors";

const checkoutSchema = z.object({
  provider: z.enum(["stripe", "vipps", "paypal"]),
  amount: z.number().positive(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orgId: string; token: string }> },
) {
  const limited = await rateLimit(request, { limit: 10, windowMs: 60_000 });
  if (limited) return limited;

  try {
    const { orgId: orgParam, token } = await params;

    // Resolve slug (e.g. "egelandauto") or UUID to the real org ID
    const resolvedOrg = await resolvePortalOrg(orgParam);
    const orgId = resolvedOrg?.id ?? orgParam;

    const record = await db.serviceRecord.findUnique({
      where: { publicToken: token },
      include: {
        payments: true,
        partItems: true,
        laborItems: true,
        vehicle: {
          select: { organizationId: true },
        },
      },
    });

    if (!record || record.organizationId !== orgId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { provider, amount } = parsed.data;

    // Calculate balance due — mirrors invoice-view.tsx so the server's
    // notion of total matches what the customer sees on the share page.
    // Exact throughout: this figure caps what the customer's card is charged,
    // and decides whether a settled invoice is accepted for payment at all. In
    // floats a fully-paid invoice lands at ~1e-13 rather than 0, which is
    // greater than zero, so it never reports as paid in full.
    const computedSubtotal = Money.sum([
      ...record.partItems.map((p) => Money.fromNumber(p.total)),
      ...record.laborItems.map((l) => Money.fromNumber(l.total)),
    ]);
    const { totalAmount: computedTotalMoney } = calculateStoredTotalsExact({
      subtotal: computedSubtotal,
      discountAmount: calculateDiscountAmountExact({
        subtotal: computedSubtotal,
        discountType: record.discountType,
        discountValue: Money.fromNumber(record.discountValue),
      }),
      taxRate: record.taxRate,
      taxInclusive: record.taxInclusive ?? false,
    });
    const computedTotal = computedTotalMoney.toNumber();
    const displayTotal =
      record.totalAmount > 0
        ? record.totalAmount
        : computedTotal > 0
          ? computedTotal
          : record.cost;
    const paidFromPayments = Money.sum(record.payments.map((p) => Money.fromNumber(p.amount)))
      .round(2)
      .toNumber();
    const totalPaid = record.manuallyPaid ? displayTotal : paidFromPayments;
    const balanceDue = Money.fromNumber(displayTotal)
      .subtract(Money.fromNumber(totalPaid))
      .toNumber();

    if (balanceDue <= 0) {
      return NextResponse.json(
        { error: "Invoice is already paid in full" },
        { status: 400 },
      );
    }

    if (amount < 0.01 || amount > balanceDue + 0.01) {
      return NextResponse.json(
        { error: `Amount must be between 0.01 and ${balanceDue.toFixed(2)}` },
        { status: 400 },
      );
    }

    // Load org payment settings
    const settings = await db.appSetting.findMany({
      where: { organizationId: orgId },
    });
    const settingsMap: Record<string, string> = {};
    for (const s of settings) settingsMap[s.key] = s.value;

    const enabledProviders = getEnabledProviders(settingsMap);
    if (!enabledProviders.includes(provider)) {
      return NextResponse.json(
        { error: `Payment provider "${provider}" is not enabled` },
        { status: 400 },
      );
    }

    const currencyCode = settingsMap["workshop.currencyCode"] || "USD";
    const invoiceNumber =
      record.invoiceNumber || `INV-${record.id.slice(-8).toUpperCase()}`;

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "";
    const invoiceUrl = `${appUrl}/share/invoice/${orgId}/${token}`;

    const paymentProvider = getPaymentProvider(provider, settingsMap);
    const result = await paymentProvider.createCheckout({
      amount,
      currency: currencyCode,
      invoiceNumber,
      description: `Payment for ${invoiceNumber} - ${record.title}`,
      successUrl: invoiceUrl,
      cancelUrl: invoiceUrl,
      serviceRecordId: record.id,
      orgId,
    });

    return NextResponse.json(result);
  } catch (error) {
    return apiError(showableStripeError(error), {
      fallback: "Checkout failed",
      context: { route: "share/invoice/checkout" },
    });
  }
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withTenant } from "@/lib/tenant-db";
import { columnFromMoney } from "@/lib/money-prisma";
import { SETTING_KEYS } from "@/features/settings/Schema/settingsSchema";
import { getPaymentProvider } from "@/lib/payment-providers";
import { requestLogger } from "@/lib/request-context";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // Vipps sends callbacks with reference and status
    const reference = body.reference as string | undefined;
    const orgId = body.metadata?.orgId as string | undefined;
    const serviceRecordId = body.metadata?.serviceRecordId as string | undefined;

    if (!reference || !orgId || !serviceRecordId) {
      // Try to extract from the reference pattern: inv-{serviceRecordId}-{timestamp}
      if (reference) {
        const parts = reference.match(/^inv-(.+)-\d+$/);
        if (parts) {
          // We need orgId from the service record lookup
          const record = await db.serviceRecord.findUnique({
            where: { id: parts[1] },
            select: { id: true, organizationId: true },
          });

          if (record) {
            return await processVippsPayment(
              reference,
              record.organizationId!,
              record.id,
            );
          }
        }
      }
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 },
      );
    }

    // The reference is `inv-{serviceRecordId}-{timestamp}`, written by this
    // application at checkout. The body's metadata is not trusted to name a
    // different record than the one the reference itself encodes.
    const encoded = reference.match(/^inv-(.+)-\d+$/)?.[1];
    if (!encoded || encoded !== serviceRecordId) {
      return NextResponse.json({ error: "Reference does not match record" }, { status: 400 });
    }

    return await processVippsPayment(reference, orgId, serviceRecordId);
  } catch (error) {
    (await requestLogger({ route: "webhooks/vipps" })).error("Webhook processing failed", {
      err: error,
    });
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }
}

async function processVippsPayment(
  reference: string,
  orgId: string,
  serviceRecordId: string,
) {
  // Idempotent check
  const existing = await withTenant(orgId, (tx) =>
    tx.payment.findFirst({
      where: { externalId: reference },
    }),
  );
  if (existing) {
    return NextResponse.json({ received: true });
  }

  // Load org settings
  const settings = await withTenant(orgId, (tx) =>
    tx.appSetting.findMany({
      where: { organizationId: orgId },
    }),
  );
  const settingsMap: Record<string, string> = {};
  for (const s of settings) settingsMap[s.key] = s.value;

  if (!settingsMap[SETTING_KEYS.PAYMENT_VIPPS_CLIENT_ID]) {
    return NextResponse.json(
      { error: "Vipps not configured for this org" },
      { status: 400 },
    );
  }

  const provider = getPaymentProvider("vipps", settingsMap);
  const result = await provider.verifyPayment(reference);

  if (!result || !result.paid) {
    return NextResponse.json({ received: true, status: "not_paid" });
  }

  // Vipps was asked about `reference`; its answer must be about `reference`.
  if (result.reference !== reference) {
    (await requestLogger({ route: "webhooks/vipps" })).warn(
      "payment looked up by reference came back under another",
      { reference },
    );
    return NextResponse.json({ error: "Payment does not match reference" }, { status: 400 });
  }

  // The provider call above is a network round trip and is deliberately not
  // in a transaction. The record check and the write are, together: the check
  // is what makes the write belong to this workshop.
  await withTenant(orgId, async (tx) => {
    const record = await tx.serviceRecord.findFirst({
      where: { id: serviceRecordId, organizationId: orgId },
      select: { id: true },
    });
    if (!record) return;

    await tx.payment.create({
      data: {
        amount: columnFromMoney(result.amount),
        method: "vipps",
        provider: "vipps",
        externalId: reference,
        serviceRecordId,
      },
    });
  });

  return NextResponse.json({ received: true });
}

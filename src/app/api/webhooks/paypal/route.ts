import { NextResponse } from "next/server";
import { withTenant } from "@/lib/tenant-db";
import { columnFromMoney } from "@/lib/money-prisma";
import { SETTING_KEYS } from "@/features/settings/Schema/settingsSchema";
import { getPaymentProvider } from "@/lib/payment-providers";
import { requestLogger } from "@/lib/request-context";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // PayPal webhook event
    const eventType = body.event_type as string | undefined;

    if (eventType !== "PAYMENT.CAPTURE.COMPLETED") {
      return NextResponse.json({ received: true });
    }

    const resource = body.resource;
    if (!resource) {
      return NextResponse.json(
        { error: "Missing resource" },
        { status: 400 },
      );
    }

    // Extract custom_id which contains "serviceRecordId:orgId"
    const customId =
      resource.custom_id ||
      resource.supplementary_data?.related_ids?.custom_id;
    const orderId =
      resource.supplementary_data?.related_ids?.order_id || resource.id;

    if (!customId || !orderId) {
      return NextResponse.json(
        { error: "Missing custom_id or order_id" },
        { status: 400 },
      );
    }

    const [serviceRecordId, orgId] = customId.split(":");
    if (!serviceRecordId || !orgId) {
      return NextResponse.json(
        { error: "Invalid custom_id format" },
        { status: 400 },
      );
    }

    return await processPayPalPayment(orderId, orgId, serviceRecordId);
  } catch (error) {
    (await requestLogger({ route: "webhooks/paypal" })).error("Webhook processing failed", {
      err: error,
    });
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }
}

async function processPayPalPayment(
  orderId: string,
  orgId: string,
  serviceRecordId: string,
) {
  // Idempotent check
  const existing = await withTenant(orgId, (tx) =>
    tx.payment.findFirst({
      where: { externalId: orderId },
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

  if (!settingsMap[SETTING_KEYS.PAYMENT_PAYPAL_CLIENT_ID]) {
    return NextResponse.json(
      { error: "PayPal not configured for this org" },
      { status: 400 },
    );
  }

  // Verify the order with PayPal API
  const provider = getPaymentProvider("paypal", settingsMap);
  const result = await provider.verifyPayment(orderId);

  if (!result || !result.paid) {
    return NextResponse.json({ received: true, status: "not_paid" });
  }

  // The record to credit comes from PayPal's copy of the order, which this
  // application wrote at checkout -- not from the webhook body, which anyone
  // can POST. A paid order for one invoice used to be creditable to any other
  // by naming it here.
  if (result.reference !== `${serviceRecordId}:${orgId}`) {
    (await requestLogger({ route: "webhooks/paypal" })).warn(
      "webhook names a record the order was not created for",
      { orderId, claimed: `${serviceRecordId}:${orgId}` },
    );
    return NextResponse.json({ error: "Order does not match record" }, { status: 400 });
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
        method: "paypal",
        provider: "paypal",
        externalId: orderId,
        serviceRecordId,
      },
    });
  });

  return NextResponse.json({ received: true });
}

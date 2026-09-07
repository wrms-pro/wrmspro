import { NextResponse } from "next/server";
import { withTenant } from "@/lib/tenant-db";
import { resolveInboundOrganization } from "@/features/sms/Lib/resolveInboundOrganization";
import { notify } from "@/lib/notify";
import { requestLogger } from "@/lib/request-context";

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);

    if (!url.searchParams.get("org_secret")) {
      return NextResponse.json({ error: "Missing org_secret" }, { status: 400 });
    }

    const organizationId = await resolveInboundOrganization(url);
    if (!organizationId) {
      return NextResponse.json({ error: "Invalid org_secret" }, { status: 403 });
    }

    // Telnyx sends JSON with a data wrapper
    const payload = (await request.json()) as {
      data?: {
        event_type?: string;
        payload?: {
          from?: { phone_number?: string };
          to?: { phone_number?: string }[] | string;
          text?: string;
          id?: string;
        };
      };
    };

    const eventType = payload.data?.event_type;

    // Only process inbound messages
    if (eventType !== "message.received") {
      return NextResponse.json({ received: true });
    }

    const msgPayload = payload.data?.payload;
    const from = msgPayload?.from?.phone_number || "";
    const toRaw = msgPayload?.to;
    const to = Array.isArray(toRaw)
      ? toRaw[0]?.phone_number || ""
      : typeof toRaw === "string"
        ? toRaw
        : "";
    const body = msgPayload?.text || "";
    const messageId = msgPayload?.id;

    if (!from || !body) {
      return NextResponse.json({ received: true });
    }

    // The secret lookup above is the tenant-discovering query -- it is how this
    // request learns which workshop it belongs to, so it cannot itself be
    // scoped (see ADR-014). Everything after it can be, and the match and the
    // record it produces belong in one transaction: the message stores the
    // customer it matched.
    //
    // `notify` stays outside. It sends a bell and an email, and a transaction
    // held open across someone else's mail server is a connection nobody else
    // can use.
    const { customer, message } = await withTenant(organizationId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { organizationId, phone: from },
        select: { id: true, name: true },
      });

      const message = await tx.smsMessage.create({
        data: {
          direction: "inbound",
          fromNumber: from,
          toNumber: to,
          body,
          status: "received",
          providerMsgId: messageId || undefined,
          organizationId,
          customerId: customer?.id,
        },
      });

      return { customer, message };
    });

    await notify({
      organizationId,
      type: "sms_inbound",
      title: "New SMS received",
      message: customer
        ? `${customer.name}: ${body.slice(0, 100)}`
        : `${from}: ${body.slice(0, 100)}`,
      entityType: "sms_message",
      entityId: message.id,
      entityUrl: customer
        ? `/messages?customerId=${customer.id}`
        : "/settings/sms",
    });

    return NextResponse.json({ received: true });
  } catch (error) {
    (await requestLogger({ route: "webhooks/sms/telnyx" })).error("Inbound SMS failed", {
      err: error,
    });
    return NextResponse.json({ received: true });
  }
}

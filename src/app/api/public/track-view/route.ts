import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  // Generous: a share page calls this once per view, and a viewer
  // refreshing is normal. It is still a write, and the view count is
  // what the workshop reads to know the customer opened the document.
  const limited = await rateLimit(request, { limit: 60, windowMs: 60_000 });
  if (limited) return limited;

  try {
    const body = await request.json();
    const { type, token } = body;

    if (!type || !token || !["quote", "invoice"].includes(type)) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    if (type === "quote") {
      const quote = await db.quote.findFirst({
        where: { publicToken: token },
        select: { id: true },
      });
      if (!quote) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      await db.quote.update({
        where: { id: quote.id },
        data: {
          viewCount: { increment: 1 },
          lastViewedAt: new Date(),
        },
      });
    } else {
      const record = await db.serviceRecord.findFirst({
        where: { publicToken: token },
        select: { id: true },
      });
      if (!record) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
      await db.serviceRecord.update({
        where: { id: record.id },
        data: {
          viewCount: { increment: 1 },
          lastViewedAt: new Date(),
        },
      });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

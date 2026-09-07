import { NextResponse } from "next/server";
import { respondToQuote } from "@/features/quotes/Actions/quoteResponseActions";
import { apiError } from "@/lib/api-error";
import { rateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  // A token-gated write from an unauthenticated caller, same as the share
  // invoice verify route that is already limited at this rate.
  const limited = await rateLimit(request, { limit: 10, windowMs: 60_000 });
  if (limited) return limited;

  try {
    const body = await request.json();
    const result = await respondToQuote(body);
    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (error) {
    return apiError(error, {
      fallback: "Failed to process quote response",
      status: 400,
      extra: { success: false },
      context: { route: "forms/quote-response" },
    });
  }
}

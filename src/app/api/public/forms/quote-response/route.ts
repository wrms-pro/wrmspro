import { NextResponse } from "next/server";
import { respondToQuote } from "@/features/quotes/Actions/quoteResponseActions";
import { apiError } from "@/lib/api-error";

export async function POST(request: Request) {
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

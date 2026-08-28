import { NextResponse } from "next/server";
import { createQuoteRequest, cancelQuoteRequest } from "@/features/inspections/Actions/quoteRequestActions";
import { apiError } from "@/lib/api-error";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await createQuoteRequest(body);
    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (error) {
    return apiError(error, {
      fallback: "Failed to create quote request",
      status: 400,
      extra: { success: false },
      context: { route: "forms/inspection-quote-request" },
    });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json();
    const result = await cancelQuoteRequest(body);
    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  } catch (error) {
    return apiError(error, {
      fallback: "Failed to cancel quote request",
      status: 400,
      extra: { success: false },
      context: { route: "forms/inspection-quote-request" },
    });
  }
}

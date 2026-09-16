import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getStripeClient } from "@/lib/stripe-config";
import { FinalizeView } from "./finalize-view";

export default async function OnboardingFinalizePage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; redirect?: string }>;
}) {
  const params = await searchParams;
  const sessionId = params.session_id;

  const session = await auth.api.getSession({ headers: new Headers(await headers()) });
  if (!session?.user?.id) {
    redirect("/auth/sign-in");
  }

  if (!sessionId) {
    redirect("/onboarding");
  }

  const stripe = await getStripeClient();
  let checkoutSession;
  try {
    checkoutSession = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    redirect("/onboarding");
  }

  // Ensure this is an onboarding subscription checkout
  if (checkoutSession.metadata?.type !== "onboarding_subscription") {
    redirect("/onboarding");
  }

  return (
    <div className="grid-bg flex min-h-screen items-center justify-center p-4">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 h-96 w-96 rounded-full bg-brand/10 blur-3xl" />
        <div className="absolute -bottom-40 -left-40 h-96 w-96 rounded-full bg-brand/5 blur-3xl" />
      </div>
      <FinalizeView sessionId={sessionId} />
    </div>
  );
}

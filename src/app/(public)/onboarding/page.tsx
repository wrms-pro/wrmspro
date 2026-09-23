import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { safeInternalPath } from "@/lib/safe-redirect";
import {
  OnboardingEntry,
  type PendingInvitation,
} from "@/features/onboarding/Components/OnboardingEntry";
import { SignOutButton } from "@/features/onboarding/Components/SignOutButton";

/**
 * The invitation this user should be offered, if any.
 *
 * A token in the URL wins -- that is the link from the invitation email, and
 * it may belong to someone who already has a workshop and is being invited to
 * a second. Otherwise, any pending invitation addressed to this account's
 * email: that is how a person who signed up with Google, or who signed up by
 * email without following the link, finds the team that is waiting for them.
 */
async function findPendingInvitation(
  token: string | undefined,
  email: string,
): Promise<PendingInvitation | null> {
  const now = new Date();
  const select = {
    token: true,
    role: true,
    email: true,
    status: true,
    expiresAt: true,
    organization: { select: { name: true } },
  } as const;

  const invitation = token
    ? await db.teamInvitation.findUnique({ where: { token }, select })
    : await db.teamInvitation.findFirst({
        where: { email, status: "pending", expiresAt: { gt: now } },
        orderBy: { createdAt: "desc" },
        select,
      });

  if (!invitation) return null;
  // acceptInvitation enforces every one of these again before it acts; this
  // only decides whether the offer is worth showing.
  if (invitation.status !== "pending" || invitation.expiresAt <= now) return null;
  if (invitation.email !== email) return null;

  return {
    token: invitation.token,
    organizationName: invitation.organization.name,
    role: invitation.role,
  };
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; invite?: string }>;
}) {
  const params = await searchParams;
  const redirectTo = params.redirect ? safeInternalPath(params.redirect) : undefined;
  const session = await auth.api.getSession({ headers: new Headers(await headers()) });

  if (!session?.user?.id) {
    redirect("/auth/sign-in");
  }

  const [membership, invitation, userFlags] = await Promise.all([
    db.organizationMember.findFirst({
      where: { userId: session.user.id },
      select: { organizationId: true },
    }),
    findPendingInvitation(params.invite, session.user.email),
    db.user.findUnique({
      where: { id: session.user.id },
      select: { isSuperAdmin: true },
    }),
  ]);

  // Already in a workshop and nothing to accept: onboarding has nothing to
  // offer. This used to land on "/" -- the marketing page -- which is also
  // where the wizard sent every new user after setup.
  if (membership && !invitation) {
    redirect(redirectTo ?? "/dashboard");
  }

  // Super admins with no workshop belong in the admin panel.
  if (userFlags?.isSuperAdmin && !invitation) {
    redirect(redirectTo ?? "/admin");
  }

  return (
    <div className="grid-bg flex min-h-screen items-center justify-center p-4">
      <SignOutButton />
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 h-96 w-96 rounded-full bg-brand/10 blur-3xl" />
        <div className="absolute -bottom-40 -left-40 h-96 w-96 rounded-full bg-brand/5 blur-3xl" />
      </div>
      <OnboardingEntry
        invitation={invitation}
        hasMembership={!!membership}
        redirectTo={redirectTo}
        userName={session.user.name || ""}
      />
    </div>
  );
}

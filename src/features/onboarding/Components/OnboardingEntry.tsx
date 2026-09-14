"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2, Mail, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { acceptInvitation } from "@/features/team/Actions/acceptInvitation";
import { safeInternalPath } from "@/lib/safe-redirect";
import { OnboardingWizard } from "./OnboardingWizard";

export type PendingInvitation = {
  token: string;
  organizationName: string;
  role: string;
};

/**
 * The first screen after sign-up.
 *
 * Someone who was invited to an existing workshop is offered that workshop
 * first. Before this, only the password sign-up form with the invitation
 * token in its URL ever accepted an invitation; a person who signed up with
 * Google, or who already had an account, arrived here and was walked through
 * creating a workshop of their own -- a second business, and on the cloud a
 * second trial -- while the invitation they had clicked stayed pending.
 *
 * A user with no workshop yet may still decline and set up their own.
 */
export function OnboardingEntry({
  invitation,
  hasMembership,
  redirectTo,
  userName,
}: {
  invitation: PendingInvitation | null;
  hasMembership: boolean;
  redirectTo?: string;
  userName: string;
}) {
  const t = useTranslations("onboarding.invite");
  const router = useRouter();
  const [declined, setDeclined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!invitation || declined) {
    return <OnboardingWizard redirectTo={redirectTo} userName={userName} />;
  }

  const join = async () => {
    setJoining(true);
    setError(null);
    const result = await acceptInvitation({ token: invitation.token });
    if (!result.success) {
      setError(result.error || t("failed"));
      setJoining(false);
      return;
    }
    router.push(safeInternalPath(redirectTo));
    router.refresh();
  };

  return (
    <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-3xl border border-white/10 bg-background/80 p-8 shadow-2xl backdrop-blur-xl sm:p-12">
      <div className="flex flex-col items-center text-center">
        <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-brand/10 shadow-inner">
          <Mail className="h-10 w-10 text-brand" />
        </div>
        <h1 className="mb-3 text-3xl font-bold tracking-tight">{t("title")}</h1>
        <p className="mb-8 max-w-md text-lg text-muted-foreground">
          {t("description", { organization: invitation.organizationName, role: invitation.role })}
        </p>

        {error && (
          <div className="mb-6 flex w-full items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-left text-sm text-destructive-text">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        <Button
          size="lg"
          className="h-14 w-full rounded-full px-10 text-lg sm:w-auto"
          onClick={join}
          disabled={joining}
        >
          {joining && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
          {joining ? t("joining") : t("join", { organization: invitation.organizationName })}
        </Button>

        {!hasMembership && (
          <button
            type="button"
            onClick={() => setDeclined(true)}
            disabled={joining}
            className="mt-6 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {t("createOwn")}
          </button>
        )}
      </div>
    </div>
  );
}

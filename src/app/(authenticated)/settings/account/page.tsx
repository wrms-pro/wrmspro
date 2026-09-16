import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { AccountSettings } from "./account-settings";

export default async function AccountSettingsPage() {
  const session = await auth.api.getSession({ headers: new Headers(await headers()) });
  if (!session) redirect("/auth/sign-in");

  const [user, verificationSetting, credential] = await Promise.all([
    db.user.findUnique({
      where: { id: session.user.id },
      select: { twoFactorEnabled: true, emailVerified: true },
    }),
    db.systemSetting.findUnique({
      where: { key: "email.verificationRequired" },
      select: { value: true },
    }),
    // Someone who signed up with Google has no password. The change-password
    // form and the two-factor setup (which asks for the password) both used
    // to render for them regardless and fail with "invalid password".
    db.account.findFirst({
      where: { userId: session.user.id, providerId: "credential" },
      select: { id: true },
    }),
  ]);

  return (
    <AccountSettings
      twoFactorEnabled={user?.twoFactorEnabled ?? false}
      emailVerified={user?.emailVerified ?? false}
      emailVerificationRequired={verificationSetting?.value === "true"}
      hasPassword={!!credential}
    />
  );
}

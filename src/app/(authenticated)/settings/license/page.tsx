import { getAuthContext } from "@/lib/get-auth-context";
import { withTenant } from "@/lib/tenant-db";
import { redirect } from "next/navigation";
import { getFeatures, getSubscriptionForOrg, isCloudMode } from "@/lib/features";
import { LicenseSettings } from "@/features/settings/Components/license-settings";
import { LicenseStatusCloud } from "@/features/settings/Components/license-status-cloud";
import { SETTING_KEYS } from "@/features/settings/Schema/settingsSchema";
import { isDemoMode } from "@/lib/demo";

export default async function LicensePage() {
  const authContext = await getAuthContext();
  if (!authContext) redirect("/auth/sign-in");

  if (isCloudMode()) {
    const [features, subscription] = await Promise.all([
      getFeatures(authContext.organizationId),
      getSubscriptionForOrg(authContext.organizationId),
    ]);
    return (
      <LicenseStatusCloud
        whiteLabel={features.brandingRemoved}
        planName={subscription?.plan.name ?? null}
      />
    );
  }

  const settings = await withTenant(authContext.organizationId, (tx) =>
    tx.appSetting.findMany({
      where: {
        organizationId: authContext.organizationId,
        key: {
          in: [
            SETTING_KEYS.LICENSE_KEY,
            SETTING_KEYS.LICENSE_VALID,
            SETTING_KEYS.LICENSE_CHECKED_AT,
            SETTING_KEYS.LICENSE_PLAN,
          ],
        },
      },
      select: { key: true, value: true },
    })
  );

  const map = new Map(settings.map((s) => [s.key, s.value]));

  return (
    <LicenseSettings
      initialKey={map.get(SETTING_KEYS.LICENSE_KEY) || ""}
      initialValid={map.get(SETTING_KEYS.LICENSE_VALID) === "true"}
      initialCheckedAt={map.get(SETTING_KEYS.LICENSE_CHECKED_AT) || ""}
      demoMode={isDemoMode}
    />
  );
}

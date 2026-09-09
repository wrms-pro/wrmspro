"use client";

import { useSettingsPermission } from "./settings-permission-context";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";

export function ReadOnlyBanner() {
  const { canEdit } = useSettingsPermission();
  const t = useTranslations("settings");
  if (canEdit) return null;

  return (
    <div className="mb-4 flex items-center gap-2 rounded-lg border border-warning/20 bg-warning/5 p-3">
      <Lock className="h-4 w-4 text-warning shrink-0" />
      <p className="text-sm text-warning">
        {t("readOnly.banner")}
      </p>
    </div>
  );
}

export function SaveButton({ children }: { children: React.ReactNode }) {
  const { canEdit } = useSettingsPermission();
  if (!canEdit) return null;
  return <>{children}</>;
}

export function ReadOnlyWrapper({ children }: { children: React.ReactNode }) {
  const { canEdit } = useSettingsPermission();

  if (canEdit) return <>{children}</>;

  return (
    <div className="pointer-events-none opacity-60 select-none">
      {children}
    </div>
  );
}

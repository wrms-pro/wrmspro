import { redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { getLayoutData } from "@/lib/get-layout-data";
import { pickMessages } from "@/i18n/client-messages";
import { DateSettingsProvider } from "@/components/date-settings-context";
import { ConfirmProvider } from "@/components/confirm-dialog";

export default async function PresenterLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [data, messages] = await Promise.all([getLayoutData(), getMessages()]);

  if (data.status === "unauthenticated") redirect("/auth/sign-in");
  if (data.status === "no-organization") redirect("/onboarding");

  return (
    <NextIntlClientProvider messages={pickMessages(messages, ["common", "workBoard"])}>
      <DateSettingsProvider
        dateFormat={data.dateFormat}
        timeFormat={data.timeFormat}
        timezone={data.timezone}
      >
        <ConfirmProvider>{children}</ConfirmProvider>
      </DateSettingsProvider>
    </NextIntlClientProvider>
  );
}

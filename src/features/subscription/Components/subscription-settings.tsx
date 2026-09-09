"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { AppCard } from "@/components/app-card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Check,
  CreditCard,
  Loader2,
  Shield,
  X,
  AlertTriangle,
  Users,
  MessageSquare,
} from "lucide-react";
import { cancelSubscription, resumeSubscription } from "@/features/subscription/Actions/subscriptionActions";
import type { PlanFeatures } from "@/lib/features";

type ValidPlan = "starter" | "small" | "team" | "large";

const PLAN_DATA: Record<ValidPlan, { label: string; price: number; users: number; color: string }> = {
  starter: { label: "Starter", price: 85,  users: 1,  color: "bg-slate-600 hover:bg-slate-700" },
  small:   { label: "Small",   price: 115, users: 3,  color: "bg-info hover:bg-info" },
  team:    { label: "Team",    price: 150, users: 6,  color: "bg-violet-600 hover:bg-violet-700" },
  large:   { label: "Large",   price: 250, users: 15, color: "bg-warning hover:bg-warning" },
};

type Props = {
  plan: string;
  isDemo: boolean;
  status: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  currentPeriodStart: string | null;
  planPrice: number;
  planInterval: string;
  hasStripeCustomer: boolean;
  usage: { customers: number; members: number };
  features: PlanFeatures;
};

export function SubscriptionSettings({
  plan,
  isDemo,
  status,
  cancelAtPeriodEnd,
  currentPeriodEnd,
  currentPeriodStart,
  planPrice,
  planInterval,
  hasStripeCustomer,
  usage,
  features,
}: Props) {
  const t = useTranslations("settings");
  const locale = useLocale();
  const router = useRouter();
  const [checkoutLoading, setCheckoutLoading] = useState<ValidPlan | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [billingLoading, setBillingLoading] = useState(false);
  const [extraUsersInput, setExtraUsersInput] = useState("0");

  const isPaid = plan in PLAN_DATA;
  const isCanceling = cancelAtPeriodEnd && status === "active";
  const isPastDue = status === "past_due";
  const isTrialing = status === "trialing";

  const demoDaysRemaining =
    isDemo && currentPeriodEnd
      ? Math.max(0, Math.ceil((new Date(currentPeriodEnd).getTime() - Date.now()) / 86_400_000))
      : null;

  const handleCheckout = async (selectedPlan: ValidPlan) => {
    setCheckoutLoading(selectedPlan);
    try {
      const extraUsers = Math.max(0, parseInt(extraUsersInput || "0", 10) || 0);
      const res = await fetch("/api/protected/subscription/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: selectedPlan, extraUsers }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.error ?? t("subscription.checkoutError"));
        setCheckoutLoading(null);
      }
    } catch {
      toast.error(t("subscription.checkoutError"));
      setCheckoutLoading(null);
    }
  };

  const handleCancel = async () => {
    setCancelLoading(true);
    const result = await cancelSubscription();
    if (result.success) {
      toast.success(t("subscription.cancelSuccess"));
      router.refresh();
    } else {
      toast.error(result.error ?? t("subscription.cancelError"));
    }
    setCancelLoading(false);
  };

  const handleResume = async () => {
    setResumeLoading(true);
    const result = await resumeSubscription();
    if (result.success) {
      toast.success(t("subscription.resumeSuccess"));
      router.refresh();
    } else {
      toast.error(result.error ?? t("subscription.resumeError"));
    }
    setResumeLoading(false);
  };

  const handleBillingPortal = async () => {
    setBillingLoading(true);
    try {
      const res = await fetch("/api/protected/subscription/billing-portal", { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.error ?? t("subscription.billingPortalError"));
        setBillingLoading(false);
      }
    } catch {
      toast.error(t("subscription.billingPortalError"));
      setBillingLoading(false);
    }
  };

  const formatDate = (iso: string | null) => {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
  };

  const intervalLabel = planInterval === "month" ? t("subscription.perMonth") : t("subscription.perYear");

  const planMeta = PLAN_DATA[plan as ValidPlan];

  const planBadge = planMeta ? (
    <Badge className={planMeta.color}>{planMeta.label}</Badge>
  ) : (
    <Badge variant="secondary">{t("subscription.planFree")}</Badge>
  );

  const statusBadge = isPastDue ? (
    <Badge variant="destructive">{t("subscription.statusPastDue")}</Badge>
  ) : isTrialing ? (
    <Badge variant="outline" className="border-info text-info">14-day Trial</Badge>
  ) : isCanceling ? (
    <Badge variant="outline" className="border-warning text-warning">{t("subscription.statusCanceling")}</Badge>
  ) : status === "active" ? (
    <Badge variant="outline" className="border-success text-success">{t("subscription.statusActive")}</Badge>
  ) : null;

  const featureRows: { label: string; type: "usage" | "boolean"; value: boolean | string }[] = [
    {
      label: t("subscription.featureCustomers"),
      type: "usage",
      value: features.maxCustomers >= 999999
        ? t("subscription.usageUnlimited", { used: String(usage.customers) })
        : t("subscription.usageOf", { used: String(usage.customers), limit: String(features.maxCustomers) }),
    },
    {
      label: t("subscription.featureTeamMembers"),
      type: "usage",
      value: features.maxUsers >= 999999
        ? t("subscription.usageUnlimited", { used: String(usage.members) })
        : t("subscription.usageOf", { used: String(usage.members), limit: String(features.maxUsers) }),
    },
    { label: t("subscription.featureSmtp"),            type: "boolean", value: features.smtp },
    { label: t("subscription.featureApi"),             type: "boolean", value: features.api },
    { label: t("subscription.featurePayments") + " / Invoicing", type: "boolean", value: features.payments },
    { label: t("subscription.featureCustomFields"),    type: "boolean", value: features.customFields },
    { label: t("subscription.featureSms"),             type: "boolean", value: features.sms },
    { label: t("subscription.featureCustomerPortal"),  type: "boolean", value: features.customerPortal },
    { label: t("subscription.featureCustomTemplates"), type: "boolean", value: features.customTemplates },
    { label: t("subscription.featureBrandingRemoved"), type: "boolean", value: features.brandingRemoved },
  ];

  return (
    <div className="space-y-6">
      {/* Current Plan */}
      <AppCard
        title={
          <span className="flex items-center gap-2">
            <Shield className="h-5 w-5" /> {t("subscription.title")}
          </span>
        }
        description={t("subscription.description")}
        contentClassName="space-y-4"
      >
        <div className="flex items-center gap-3">
          <Label>{t("subscription.currentPlan")}:</Label>
          {planBadge}
          {isDemo ? (
            <Badge variant="outline" className="border-warning text-warning">{t("subscription.demoBadge")}</Badge>
          ) : statusBadge}
        </div>

        {isDemo && currentPeriodEnd && (
          <div className="text-sm text-warning">
            {t("subscription.demoExpiresIn", { days: demoDaysRemaining ?? 0, date: formatDate(currentPeriodEnd) })}
          </div>
        )}

        {isPaid && !isDemo && planPrice > 0 && (
          <div className="text-sm text-muted-foreground">${planPrice}/{intervalLabel}</div>
        )}

        {isPaid && !isDemo && currentPeriodStart && currentPeriodEnd && (
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">{t("subscription.billingPeriod")}:</span>
              <span>{t("subscription.billingPeriodDates", { start: formatDate(currentPeriodStart), end: formatDate(currentPeriodEnd) })}</span>
            </div>
            {!isCanceling && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">{t("subscription.nextRenewal")}:</span>
                <span>{formatDate(currentPeriodEnd)}</span>
              </div>
            )}
          </div>
        )}

        {isPastDue && (
          <div className="flex items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3">
            <AlertTriangle className="h-4 w-4 text-destructive-text shrink-0" />
            <p className="text-sm text-destructive-text">{t("subscription.pastDueWarning")}</p>
          </div>
        )}

        {plan === "free" && !isDemo && (
          <div className="flex items-center gap-2 rounded-md border border-destructive bg-destructive/15 p-4 shadow-sm">
            <Shield className="h-5 w-5 text-destructive-text shrink-0" />
            <div className="flex flex-col">
              <p className="text-sm font-bold text-destructive-text">Your trial has expired.</p>
              <p className="text-xs text-destructive-text/90">Please select a plan below to unlock your account and restore access to your workshop data.</p>
            </div>
          </div>
        )}

        {isCanceling && currentPeriodEnd && (
          <div className="flex items-center gap-2 rounded-md border border-warning/50 bg-warning/10 p-3">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
            <p className="text-sm text-warning">
              {t("subscription.cancelingWarning", { date: formatDate(currentPeriodEnd) })}
            </p>
          </div>
        )}
      </AppCard>

      {/* Plan Features */}
      <AppCard title={t("subscription.featuresTitle")} description={t("subscription.featuresDescription")}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {featureRows.map((row) => (
            <div key={row.label} className="flex items-center justify-between rounded-md border px-3 py-2">
              <span className="text-sm">{row.label}</span>
              {row.type === "usage" ? (
                <span className="text-sm text-muted-foreground">{row.value as string}</span>
              ) : row.value ? (
                <div className="flex items-center gap-1 text-success">
                  <Check className="h-4 w-4" />
                  <span className="text-xs">{t("subscription.included")}</span>
                </div>
              ) : (
                <div className="flex items-center gap-1 text-muted-foreground">
                  <X className="h-4 w-4" />
                  <span className="text-xs">{t("subscription.notIncluded")}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </AppCard>

      {/* Manage Subscription */}
      {isPaid && !isDemo && (
        <AppCard title={t("subscription.manageTitle")} contentClassName="flex flex-wrap gap-3">
          {hasStripeCustomer && (
            <Button variant="outline" onClick={handleBillingPortal} disabled={billingLoading}>
              {billingLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CreditCard className="mr-2 h-4 w-4" />}
              {t("subscription.manageBilling")}
            </Button>
          )}
          {isCanceling ? (
            <Button variant="default" onClick={handleResume} disabled={resumeLoading}>
              {resumeLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("subscription.resumeSubscription")}
            </Button>
          ) : (
            status === "active" && !cancelAtPeriodEnd && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive">{t("subscription.cancelSubscription")}</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("subscription.cancelDialogTitle")}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t("subscription.cancelDialogDescription", { date: formatDate(currentPeriodEnd) })}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("subscription.cancelDialogCancel")}</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={handleCancel} disabled={cancelLoading}>
                      {cancelLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {t("subscription.cancelDialogConfirm")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )
          )}
        </AppCard>
      )}

      {/* Upgrade / Subscribe — shown for free and demo users */}
      {(plan === "free" || isDemo) && (
        <AppCard
          title="Choose Your Plan"
          description="All plans include a 7-day free trial · + $15/m per extra user · + $0.10 per SMS"
        >
          {/* Extra users selector */}
          <div className="flex items-center gap-3 mb-6 p-3 rounded-md bg-muted/50 border">
            <Users className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-sm">Extra users/employees needed beyond plan limit?</span>
            <Input
              type="number"
              min="0"
              max="100"
              value={extraUsersInput}
              onChange={(e) => setExtraUsersInput(e.target.value)}
              className="w-20 h-8"
            />
            <span className="text-sm text-muted-foreground">× $15/m</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(Object.entries(PLAN_DATA) as [ValidPlan, typeof PLAN_DATA[ValidPlan]][]).map(([key, meta]) => (
              <div
                key={key}
                className="flex flex-col items-center rounded-lg border p-5 gap-3 hover:border-brand/50 transition-colors"
              >
                <div className="text-center">
                  <div className="text-lg font-bold">{meta.label}</div>
                  <div className="text-2xl font-black mt-1">${meta.price}<span className="text-sm font-normal text-muted-foreground">/mo + GST</span></div>
                </div>
                <div className="text-center space-y-1 text-sm text-muted-foreground">
                  <div className="flex items-center gap-1.5 justify-center">
                    <Users className="h-3.5 w-3.5" />
                    {meta.users} user{meta.users > 1 ? "s" : ""}
                  </div>
                  <div className="flex items-center gap-1.5 justify-center">
                    <MessageSquare className="h-3.5 w-3.5" />
                    $0.10 / SMS
                  </div>
                  <div className="text-xs text-success font-medium mt-1">7-day free trial</div>
                </div>
                <Button
                  className={`w-full text-white ${meta.color}`}
                  size="sm"
                  onClick={() => handleCheckout(key)}
                  disabled={checkoutLoading !== null}
                >
                  {checkoutLoading === key ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Sign Up
                </Button>
              </div>
            ))}
          </div>

          <p className="text-xs text-muted-foreground mt-4 text-center">
            Full support from our team · Cancel anytime · Prices are in AUD + GST
          </p>
        </AppCard>
      )}
    </div>
  );
}

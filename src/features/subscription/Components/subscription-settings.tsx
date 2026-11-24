'use client'

import { useState } from 'react'
import { PLAN_PRICING } from '@/lib/pricing'
import { toast } from 'sonner'
import { useLocale, useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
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
} from '@/components/ui/alert-dialog'
import { Check, CreditCard, Loader2, Shield, AlertTriangle, Users, Zap } from 'lucide-react'
import {
  cancelSubscription,
  resumeSubscription,
} from '@/features/subscription/Actions/subscriptionActions'
import type { PlanFeatures } from '@/lib/features'

type ValidPlan = 'starter' | 'small' | 'team' | 'large'

const PLAN_DATA: Record<
  ValidPlan,
  { label: string; price: number; users: number; color: string; highlight: string }
> = {
  starter: {
    label: PLAN_PRICING.starter.name,
    price: PLAN_PRICING.starter.monthly,
    users: PLAN_PRICING.starter.users,
    color: 'border-slate-200 dark:border-slate-800',
    highlight: 'bg-slate-100 dark:bg-slate-800',
  },
  small: {
    label: PLAN_PRICING.small.name,
    price: PLAN_PRICING.small.monthly,
    users: PLAN_PRICING.small.users,
    color: 'border-sky-500/30',
    highlight: 'bg-sky-500/10 text-sky-500',
  },
  team: {
    label: PLAN_PRICING.team.name,
    price: PLAN_PRICING.team.monthly,
    users: PLAN_PRICING.team.users,
    color: 'border-brand',
    highlight: 'bg-brand text-brand-foreground',
  },
  // Was labelled "Enterprise" here only; the plan is Large everywhere else.
  large: {
    label: PLAN_PRICING.large.name,
    price: PLAN_PRICING.large.monthly,
    users: PLAN_PRICING.large.users,
    color: 'border-warning/50',
    highlight: 'bg-warning/10 text-warning',
  },
}

type Props = {
  plan: string
  isDemo: boolean
  status: string | null
  cancelAtPeriodEnd: boolean
  currentPeriodEnd: string | null
  currentPeriodStart: string | null
  planPrice: number
  planInterval: string
  hasStripeCustomer: boolean
  usage: { customers: number; members: number }
  features: PlanFeatures
  /** Every plan has a yearly Stripe price, so annual billing can be offered. */
  annualAvailable: boolean
}

const PLAN_ORDER: ValidPlan[] = ['starter', 'small', 'team', 'large']

/** Extra seats cost the same per month on either billing period. */
const EXTRA_USER_MONTHLY = 15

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
  annualAvailable,
}: Props) {
  const t = useTranslations('settings')
  const locale = useLocale()
  const router = useRouter()
  const [checkoutLoading, setCheckoutLoading] = useState<ValidPlan | null>(null)
  const [cancelLoading, setCancelLoading] = useState(false)
  const [resumeLoading, setResumeLoading] = useState(false)
  const [billingLoading, setBillingLoading] = useState(false)

  // Interactive extra users slider
  const [extraUsers, setExtraUsers] = useState<number[]>([0])
  // Annual is shown only when it can be bought; otherwise every price is monthly.
  const currentInterval = planInterval === 'year' ? 'year' : 'month'
  const [billing, setBilling] = useState<'month' | 'year'>(
    annualAvailable && currentInterval === 'year' ? 'year' : 'month'
  )
  const interval = annualAvailable ? billing : 'month'

  const isPaid = plan in PLAN_DATA && plan !== 'free'
  const isCanceling = cancelAtPeriodEnd && status === 'active'
  const isPastDue = status === 'past_due'
  const isTrialing = status === 'trialing'

  const daysRemaining = currentPeriodEnd
    ? Math.max(0, Math.ceil((new Date(currentPeriodEnd).getTime() - Date.now()) / 86_400_000))
    : 0

  const isTrialExpired =
    (isTrialing && daysRemaining === 0) ||
    status === 'incomplete_expired' ||
    (status === 'canceled' && !isPaid) ||
    (plan === 'free' && !isPaid)
  const isExpiringSoon = daysRemaining <= 3 && !isTrialExpired
  const progressPercent =
    currentPeriodEnd && currentPeriodStart
      ? Math.min(
          100,
          Math.max(
            0,
            ((Date.now() - new Date(currentPeriodStart).getTime()) /
              (new Date(currentPeriodEnd).getTime() - new Date(currentPeriodStart).getTime())) *
              100
          )
        )
      : 0

  const handleCheckout = async (selectedPlan: ValidPlan) => {
    setCheckoutLoading(selectedPlan)
    try {
      const res = await fetch('/api/protected/subscription/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: selectedPlan, extraUsers: extraUsers[0], interval }),
      })
      const data = await res.json()
      if (data.url) {
        window.location.href = data.url
      } else {
        toast.error(data.error ?? t('subscription.checkoutError'))
        setCheckoutLoading(null)
      }
    } catch {
      toast.error(t('subscription.checkoutError'))
      setCheckoutLoading(null)
    }
  }

  const handleCancel = async () => {
    setCancelLoading(true)
    const result = await cancelSubscription()
    if (result.success) {
      toast.success(t('subscription.cancelSuccess'))
      router.refresh()
    } else {
      toast.error(result.error ?? t('subscription.cancelError'))
    }
    setCancelLoading(false)
  }

  const handleResume = async () => {
    setResumeLoading(true)
    const result = await resumeSubscription()
    if (result.success) {
      toast.success(t('subscription.resumeSuccess'))
      router.refresh()
    } else {
      toast.error(result.error ?? t('subscription.resumeError'))
    }
    setResumeLoading(false)
  }

  const handleBillingPortal = async () => {
    setBillingLoading(true)
    try {
      const res = await fetch('/api/protected/subscription/billing-portal', { method: 'POST' })
      const data = await res.json()
      if (data.url) {
        window.location.href = data.url
      } else {
        toast.error(data.error ?? t('subscription.billingPortalError'))
        setBillingLoading(false)
      }
    } catch {
      toast.error(t('subscription.billingPortalError'))
      setBillingLoading(false)
    }
  }

  return (
    <div className="space-y-10 max-w-6xl mx-auto pb-12">
      {/* License Status Header */}
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-card p-8 shadow-sm">
        <div className="absolute top-0 right-0 p-8 opacity-10">
          <Shield className="w-48 h-48" />
        </div>
        <div className="relative z-10">
          <h2 className="text-3xl font-bold tracking-tight mb-2">License & Billing</h2>
          <div className="flex items-center gap-3 mb-6">
            <Badge
              variant={
                isPastDue || isTrialExpired ? 'destructive' : isTrialing ? 'secondary' : 'default'
              }
              className="text-sm px-3 py-1"
            >
              {isPastDue
                ? 'PAYMENT FAILED'
                : isTrialExpired
                  ? 'TRIAL EXPIRED'
                  : isTrialing
                    ? 'FREE TRIAL'
                    : isCanceling
                      ? 'CANCELLING'
                      : 'ACTIVE'}
            </Badge>
            {isPaid && (
              <span className="text-muted-foreground font-medium">
                {PLAN_DATA[plan as ValidPlan]?.label} Plan
              </span>
            )}
          </div>

          {currentPeriodEnd && (
            <div className="max-w-2xl mt-8">
              <div className="flex justify-between items-end mb-2">
                <div>
                  <div className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
                    {isTrialing ? 'Free Trial' : 'Billing Period'}
                  </div>
                  <div
                    className={`text-2xl font-bold ${isExpiringSoon || isTrialExpired ? 'text-destructive' : ''}`}
                  >
                    {daysRemaining} Days Remaining
                  </div>
                </div>
                <div className="text-sm text-muted-foreground">
                  {isTrialing
                    ? isTrialExpired
                      ? 'Trial expired on'
                      : 'Trial ends'
                    : isCanceling
                      ? 'Access ends'
                      : 'Renews'}{' '}
                  {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
                    new Date(currentPeriodEnd)
                  )}
                </div>
              </div>
              <div className="h-3 w-full bg-secondary rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-1000 ${isExpiringSoon || isTrialExpired ? 'bg-destructive animate-pulse' : 'bg-brand'}`}
                  style={{ width: `${isTrialExpired ? 100 : progressPercent}%` }}
                />
              </div>

              {isTrialExpired && (
                <div className="mt-4 flex items-center gap-2 text-destructive text-sm font-medium bg-destructive/10 p-3 rounded-lg border border-destructive/20">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Your 14-day free trial has expired. Subscribe to a plan below to create new work
                  orders, vehicles, and customers. Existing records remain safely preserved in
                  read-only mode.
                </div>
              )}
              {isExpiringSoon && isTrialing && (
                <div className="mt-4 flex items-center gap-2 text-destructive text-sm font-medium bg-destructive/10 p-3 rounded-lg">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Your trial is expiring soon. Upgrade now to prevent disruption to your workshop
                  operations.
                </div>
              )}
            </div>
          )}

          {hasStripeCustomer && (
            <div className="mt-8 flex items-center gap-4">
              <Button
                onClick={handleBillingPortal}
                disabled={billingLoading}
                variant="outline"
                className="h-11"
              >
                {billingLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <CreditCard className="mr-2 h-4 w-4" />
                )}
                Manage Payment Methods & Invoices
              </Button>

              {isCanceling ? (
                <Button
                  onClick={handleResume}
                  disabled={resumeLoading}
                  variant="default"
                  className="h-11"
                >
                  {resumeLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Resume Subscription
                </Button>
              ) : isPaid ? (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost"
                      className="h-11 text-muted-foreground hover:text-destructive"
                    >
                      Cancel Subscription
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will cancel your WRMS Pro subscription at the end of your billing
                        cycle. You will lose access to all premium features and your workshop data
                        will be locked.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep Subscription</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={handleCancel}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        {cancelLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Cancel Subscription
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Pricing Cards */}
      <div>
        <div className="mb-8">
          <h3 className="text-2xl font-bold">Choose Your Plan</h3>
          <p className="text-muted-foreground">
            Select the plan that fits your team size and operational needs.
          </p>
          {annualAvailable && (
            <div
              className="mt-4 inline-flex rounded-full border p-1"
              role="radiogroup"
              aria-label="Billing period"
            >
              {(['month', 'year'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={billing === option}
                  onClick={() => setBilling(option)}
                  className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${billing === option ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}
                >
                  {option === 'month' ? 'Monthly' : 'Annually (save 20%)'}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {(Object.entries(PLAN_DATA) as [ValidPlan, (typeof PLAN_DATA)[ValidPlan]][]).map(
            ([key, p]) => {
              // A trial started without a card (isDemo) has not bought anything
              // yet: its plan stays buyable. It used to show as the current plan
              // with its button disabled, so a trialing workshop could not
              // subscribe to the plan it was trying.
              const isActive =
                plan === key && !isDemo && (!annualAvailable || currentInterval === interval)
              const tierIndex = PLAN_ORDER.indexOf(key)
              const currentIndex = isPaid && !isDemo ? PLAN_ORDER.indexOf(plan as ValidPlan) : -1
              const actionLabel =
                currentIndex < 0 || isPastDue
                  ? 'Subscribe'
                  : tierIndex > currentIndex
                    ? 'Upgrade'
                    : tierIndex < currentIndex
                      ? 'Downgrade'
                      : 'Switch billing'
              const extraPrice = extraUsers[0] * EXTRA_USER_MONTHLY
              const basePrice = interval === 'year' ? PLAN_PRICING[key].annualMonthly : p.price
              const totalMonthly = basePrice + extraPrice

              return (
                <div
                  key={key}
                  className={`relative flex flex-col rounded-3xl border-2 p-6 transition-all duration-300 ${p.color} ${isActive ? 'shadow-lg shadow-brand/10 scale-[1.02]' : 'hover:border-foreground/20'}`}
                >
                  {isActive && (
                    <div className="absolute -top-4 left-1/2 -translate-x-1/2 rounded-full bg-brand px-4 py-1 text-xs font-bold text-brand-foreground uppercase tracking-wider shadow-md">
                      Current Plan
                    </div>
                  )}

                  <div className="mb-6">
                    <div
                      className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold mb-4 ${p.highlight}`}
                    >
                      {p.label}
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-4xl font-extrabold">${totalMonthly}</span>
                      <span className="text-muted-foreground">/mo</span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-2">
                      {interval === 'year'
                        ? `Billed $${(totalMonthly * 12).toLocaleString(locale)} annually. Cancel anytime.`
                        : 'Billed monthly. Cancel anytime.'}
                    </p>
                  </div>

                  <div className="flex-1 space-y-4 mb-8">
                    <div className="flex items-center gap-3 text-sm">
                      <div className="rounded-full bg-emerald-500/10 p-1">
                        <Check className="h-3 w-3 text-emerald-500" />
                      </div>
                      <strong>{p.users + extraUsers[0]}</strong> User Accounts
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <div className="rounded-full bg-emerald-500/10 p-1">
                        <Check className="h-3 w-3 text-emerald-500" />
                      </div>
                      Unlimited Invoices & Quotes
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <div className="rounded-full bg-emerald-500/10 p-1">
                        <Check className="h-3 w-3 text-emerald-500" />
                      </div>
                      Digital Vehicle Inspections
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <div className="rounded-full bg-emerald-500/10 p-1">
                        <Check className="h-3 w-3 text-emerald-500" />
                      </div>
                      Inventory Management
                    </div>
                    {key !== 'starter' && (
                      <div className="flex items-center gap-3 text-sm font-medium">
                        <div className="rounded-full bg-brand/10 p-1">
                          <Zap className="h-3 w-3 text-brand" />
                        </div>
                        Advanced Roles & Permissions
                      </div>
                    )}
                  </div>

                  <Button
                    size="lg"
                    className={`w-full h-12 rounded-xl text-base font-semibold ${isActive ? '' : 'bg-foreground text-background hover:bg-foreground/90'}`}
                    disabled={isActive || checkoutLoading !== null}
                    onClick={() => handleCheckout(key)}
                    variant={isActive ? 'outline' : 'default'}
                  >
                    {checkoutLoading === key ? (
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    ) : null}
                    {isActive ? 'Current Plan' : actionLabel}
                  </Button>
                </div>
              )
            }
          )}
        </div>
      </div>

      {/* Add-ons Section */}
      <div className="rounded-3xl border border-border/50 bg-muted/20 p-8">
        <h3 className="text-xl font-bold mb-6 flex items-center gap-2">
          <Users className="h-5 w-5 text-brand" />
          Need More Users?
        </h3>
        <div className="max-w-xl">
          <p className="text-muted-foreground mb-6">
            If your workshop is growing, you can instantly add extra user licenses to any plan for{' '}
            <strong>$15/user/month</strong>.
          </p>
          <div className="space-y-8">
            <div>
              <div className="flex justify-between mb-4">
                <Label className="text-base font-semibold">Extra Users: {extraUsers[0]}</Label>
                <span className="font-bold text-brand">+${extraUsers[0] * 15}/mo</span>
              </div>
              <Slider
                value={extraUsers}
                onValueChange={setExtraUsers}
                max={20}
                step={1}
                className="py-4"
              />
            </div>
            <div className="bg-brand/10 p-4 rounded-xl flex items-center gap-4 text-sm text-brand font-medium">
              <Check className="h-5 w-5" />
              Adjust the slider above to see the new total price reflected instantly on the pricing
              cards.
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

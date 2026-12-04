'use client'

import { useState } from 'react'
import { PLAN_PRICING } from '@/lib/pricing'
import Link from 'next/link'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * The billing-period toggle and the plan cards that read it.
 *
 * This is the one piece of the pricing page with state, and it used to make
 * the entire page a client component -- navigation, hero copy and footer
 * shipped and hydrated as JavaScript so that one switch could flip four
 * prices. Everything around it is now a server component; only this island
 * hydrates.
 */
const pricingTiers = [
  {
    name: 'Starter',
    description: 'Perfect for independent mechanics and small shops.',
    monthlyPrice: PLAN_PRICING.starter.monthly,
    annualPrice: PLAN_PRICING.starter.annualMonthly,
    features: [
      '14 days free trial',
      '1 User/Employee included',
      '+ $15/mo per extra user',
      '10¢ per SMS notification',
      'Full support from our team',
      'Core Workshop Features',
      'Unlimited Work Orders & Invoicing',
      'Basic Inventory Tracking',
    ],
    missingFeatures: ['Customer portal', 'Automated reminders', 'API access'],
  },
  {
    name: 'Small',
    description: 'Ideal for small, growing garages with a few bays.',
    monthlyPrice: PLAN_PRICING.small.monthly,
    annualPrice: PLAN_PRICING.small.annualMonthly,
    features: [
      '14 days free trial',
      '3 Users/Employees included',
      '+ $15/mo per extra user',
      '10¢ per SMS notification',
      'Full support from our team',
      'Everything in Starter, plus:',
      'Customer Portal Access',
      'Team Scheduling & Calendars',
    ],
    missingFeatures: ['Automated reminders', 'API access'],
  },
  {
    name: 'Team',
    description: 'For established workshops with a dedicated team of technicians.',
    monthlyPrice: PLAN_PRICING.team.monthly,
    annualPrice: PLAN_PRICING.team.annualMonthly,
    popular: true,
    features: [
      '14 days free trial',
      '6 Users/Employees included',
      '+ $15/mo per extra user',
      '10¢ per SMS notification',
      'Full support from our team',
      'Everything in Small, plus:',
      'Automated SMS Reminders',
      'Advanced Inventory Control',
      'Technician Time Tracking',
    ],
    missingFeatures: ['API access'],
  },
  {
    name: 'Large',
    description: 'For high-volume service centers and multi-location franchises.',
    monthlyPrice: PLAN_PRICING.large.monthly,
    annualPrice: PLAN_PRICING.large.annualMonthly,
    features: [
      '14 days free trial',
      '15 Users/Employees included',
      '+ $15/mo per extra user',
      '10¢ per SMS notification',
      'Priority support from our team',
      'Everything in Team, plus:',
      'Multi-location Support',
      'Custom API Integrations',
      'Dedicated Account Manager',
    ],
    missingFeatures: [],
  },
]

/**
 * Yearly prices are shown only when they can be bought. Before annual billing
 * existed in checkout this page defaulted to them, so the price a visitor read
 * was not one they could pay.
 */
export function PricingPlans({ annualAvailable }: { annualAvailable: boolean }) {
  const [annualChosen, setAnnual] = useState(true)
  const annual = annualAvailable && annualChosen

  return (
    <>
      {!annualAvailable && <div className="mt-10 mb-16" />}
      {annualAvailable && (
        <div className="mt-10 mb-16 flex items-center justify-center gap-4">
          <span
            className={`text-sm font-medium ${!annual ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            Monthly
          </span>
          <button
            type="button"
            onClick={() => setAnnual(!annual)}
            className="w-16 h-8 rounded-full bg-border flex items-center p-1 cursor-pointer transition-colors"
            aria-label="Toggle annual billing"
          >
            <div
              className={`w-6 h-6 rounded-full bg-primary shadow-md transform transition-transform duration-300 ${annual ? 'translate-x-8' : 'translate-x-0'}`}
            />
          </button>
          <span
            className={`text-sm font-medium ${annual ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            Annually{' '}
            <span className="ml-1.5 inline-flex items-center rounded-full bg-brand/20 px-2.5 py-0.5 text-xs font-semibold text-brand-text">
              Save 20%
            </span>
          </span>
        </div>
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8 max-w-7xl mx-auto">
        {pricingTiers.map((tier, i) => (
          <div
            key={tier.name}
            className={`relative glass rounded-3xl p-8 flex flex-col ${tier.popular ? 'border-brand/50 shadow-2xl shadow-brand/10 transform md:-translate-y-4' : 'border-border/50'}`}
          >
            {tier.popular && (
              <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2">
                <span className="inline-flex items-center rounded-full bg-primary px-4 py-1 text-sm font-semibold text-primary-foreground shadow-sm">
                  Most Popular
                </span>
              </div>
            )}

            <div className="mb-6">
              <h3 className="text-2xl font-bold mb-2">{tier.name}</h3>
              <p className="text-muted-foreground h-12">{tier.description}</p>
            </div>

            <div className="mb-6 pb-6 border-b border-border/50">
              <span className="text-5xl font-extrabold">
                ${annual ? tier.annualPrice : tier.monthlyPrice}
              </span>
              <span className="text-muted-foreground font-medium">/mo</span>
              {annual && (
                <p className="text-sm text-muted-foreground mt-2">
                  Billed ${(tier.annualPrice * 12).toLocaleString()} annually
                </p>
              )}
            </div>

            <ul className="space-y-4 mb-8 flex-1">
              {tier.features.map((feature) => (
                <li key={feature} className="flex gap-3">
                  <CheckCircle2 className="h-5 w-5 text-chart-2 flex-shrink-0" />
                  <span className="text-sm">{feature}</span>
                </li>
              ))}
              {tier.missingFeatures.map((feature) => (
                <li key={feature} className="flex gap-3 text-muted-foreground">
                  <XCircle className="h-5 w-5 opacity-40 flex-shrink-0" />
                  <span className="text-sm opacity-60 line-through">{feature}</span>
                </li>
              ))}
            </ul>

            <Button
              asChild
              className={`w-full rounded-xl h-12 ${tier.popular ? 'shadow-lg shadow-brand/25' : ''}`}
              variant={tier.popular ? 'default' : 'outline'}
            >
              <Link href="/auth/sign-up">Get Started</Link>
            </Button>
          </div>
        ))}
      </div>
    </>
  )
}

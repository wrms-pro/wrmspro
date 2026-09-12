'use client'

import { useState } from 'react'

import Link from 'next/link'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AuthLogo } from '@/components/auth-logo'

const pricingTiers = [
  {
    name: "Starter",
    description: "Perfect for independent mechanics and small shops.",
    monthlyPrice: 85,
    annualPrice: 68,
    features: [
      "7 day free trial",
      "1 User/Employee included",
      "+ $15/mo per extra user",
      "10¢ per SMS notification",
      "Full support from our team",
      "Core Workshop Features",
      "Unlimited Work Orders & Invoicing",
      "Basic Inventory Tracking"
    ],
    missingFeatures: [
      "Customer portal",
      "Automated reminders",
      "API access"
    ]
  },
  {
    name: "Small",
    description: "Ideal for small, growing garages with a few bays.",
    monthlyPrice: 115,
    annualPrice: 92,
    features: [
      "7 day free trial",
      "3 Users/Employees included",
      "+ $15/mo per extra user",
      "10¢ per SMS notification",
      "Full support from our team",
      "Everything in Starter, plus:",
      "Customer Portal Access",
      "Team Scheduling & Calendars"
    ],
    missingFeatures: [
      "Automated reminders",
      "API access"
    ]
  },
  {
    name: "Team",
    description: "For established workshops with a dedicated team of technicians.",
    monthlyPrice: 150,
    annualPrice: 120,
    popular: true,
    features: [
      "7 day free trial",
      "6 Users/Employees included",
      "+ $15/mo per extra user",
      "10¢ per SMS notification",
      "Full support from our team",
      "Everything in Small, plus:",
      "Automated SMS Reminders",
      "Advanced Inventory Control",
      "Technician Time Tracking"
    ],
    missingFeatures: [
      "API access"
    ]
  },
  {
    name: "Large",
    description: "For high-volume service centers and multi-location franchises.",
    monthlyPrice: 250,
    annualPrice: 200,
    features: [
      "7 day free trial",
      "15 Users/Employees included",
      "+ $15/mo per extra user",
      "10¢ per SMS notification",
      "Priority support from our team",
      "Everything in Team, plus:",
      "Multi-location Support",
      "Custom API Integrations",
      "Dedicated Account Manager"
    ],
    missingFeatures: []
  }
]

export default function PricingPage() {
  const [annual, setAnnual] = useState(true)

  return (
    <div className="min-h-screen bg-background selection:bg-brand/30 text-foreground overflow-hidden">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full glass-panel border-b border-border/40 transition-all">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 relative z-50" aria-label="WRMS Pro home">
            <AuthLogo alt="WRMS Pro" />
          </Link>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            <Link href="/#features" className="hover:text-foreground transition-colors">Features</Link>
            <Link href="/#workflow" className="hover:text-foreground transition-colors">Workflow</Link>
            <Link href="/pricing" className="text-foreground font-semibold">Pricing</Link>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/auth/sign-in" className="text-sm font-medium hover:text-brand-text transition-colors">
              Sign In
            </Link>
            <Button asChild className="rounded-full shadow-lg shadow-brand/20 hover:shadow-brand/30 transition-all">
              <Link href="/auth/sign-up">
                Get Started
              </Link>
            </Button>
          </div>
        </div>
      </nav>

      <main className="pt-32 pb-24 relative z-10">
        <div className="absolute top-0 inset-x-0 h-[500px] bg-gradient-to-b from-brand/10 to-transparent pointer-events-none" />
        
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h1 
              
              
              className="text-4xl md:text-6xl font-extrabold tracking-tight mb-6"
            >
              Simple, transparent <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand to-chart-4">pricing</span>
            </h1>
            <p 
              
              
              
              className="text-xl text-muted-foreground leading-relaxed"
            >
              Choose the perfect plan for your workshop. No hidden fees, no surprises. Upgrade, downgrade, or cancel anytime.
            </p>
            
            <div 
              
              
              
              className="mt-10 flex items-center justify-center gap-4"
            >
              <span className={`text-sm font-medium ${!annual ? 'text-foreground' : 'text-muted-foreground'}`}>Monthly</span>
              <button 
                onClick={() => setAnnual(!annual)}
                className="w-16 h-8 rounded-full bg-border flex items-center p-1 cursor-pointer transition-colors"
                aria-label="Toggle annual billing"
              >
                <div className={`w-6 h-6 rounded-full bg-primary shadow-md transform transition-transform duration-300 ${annual ? 'translate-x-8' : 'translate-x-0'}`} />
              </button>
              <span className={`text-sm font-medium ${annual ? 'text-foreground' : 'text-muted-foreground'}`}>
                Annually <span className="ml-1.5 inline-flex items-center rounded-full bg-brand/20 px-2.5 py-0.5 text-xs font-semibold text-brand-text">Save 20%</span>
              </span>
            </div>
          </div>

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
                  <span className="text-5xl font-extrabold">${annual ? tier.annualPrice : tier.monthlyPrice}</span>
                  <span className="text-muted-foreground font-medium">/mo</span>
                  {annual && <p className="text-sm text-muted-foreground mt-2">Billed ${(tier.annualPrice * 12).toLocaleString()} annually</p>}
                </div>
                
                <ul className="space-y-4 mb-8 flex-1">
                  {tier.features.map(feature => (
                    <li key={feature} className="flex gap-3">
                      <CheckCircle2 className="h-5 w-5 text-chart-2 flex-shrink-0" />
                      <span className="text-sm">{feature}</span>
                    </li>
                  ))}
                  {tier.missingFeatures.map(feature => (
                    <li key={feature} className="flex gap-3 text-muted-foreground">
                      <XCircle className="h-5 w-5 opacity-40 flex-shrink-0" />
                      <span className="text-sm opacity-60 line-through">{feature}</span>
                    </li>
                  ))}
                </ul>
                
                <Button asChild className={`w-full rounded-xl h-12 ${tier.popular ? 'shadow-lg shadow-brand/25' : ''}`} variant={tier.popular ? 'default' : 'outline'}>
                  <Link href="/auth/sign-up">
                    Get Started
                  </Link>
                </Button>
              </div>
            ))}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/40 py-12 bg-background relative z-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">
            <Link href="/" className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 relative z-50" aria-label="WRMS Pro home">
              <AuthLogo alt="WRMS Pro" />
            </Link>
            <div className="flex gap-6 text-sm text-muted-foreground font-medium">
              <Link href="/terms" className="hover:text-brand-text transition-colors">Terms</Link>
              <Link href="/privacy" className="hover:text-brand-text transition-colors">Privacy</Link>
              <Link href="/contact" className="hover:text-brand-text transition-colors">Contact</Link>
            </div>
            <span className="text-sm text-muted-foreground">© 2026 WRMS Pro. All rights reserved.</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

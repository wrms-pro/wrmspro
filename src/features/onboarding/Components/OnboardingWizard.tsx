'use client'

import { useState, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useGlassModal } from '@/components/glass-modal'
import { Loader2, ArrowRight, CheckCircle2, Wrench, Sparkles, Building2 } from 'lucide-react'
import { dispatchSignupConversion } from '@/lib/signup-conversion'

const SHOW_SAMPLE_DATA_STEP = false

type WizardStep = 'welcome' | 'workshopName' | 'sampleData' | 'planSelection' | 'provisioning'

export function OnboardingWizard({
  redirectTo,
  userName,
}: {
  redirectTo?: string
  userName: string
}) {
  const t = useTranslations('onboarding.form')
  const tw = useTranslations('onboarding.wizard')
  const tb = useTranslations('common.buttons')
  const [step, setStep] = useState<WizardStep>('welcome')
  const [workshopName, setWorkshopName] = useState('')
  const [loadSampleData, setLoadSampleData] = useState<boolean | null>(null)
  const [isRedirecting, setIsRedirecting] = useState(false)
  const modal = useGlassModal()

  useEffect(() => {
    // Extract first name and suggest a workshop name
    const firstName = userName ? userName.split(' ')[0] : 'My'
    setWorkshopName(`${firstName}'s Workshop`)
  }, [userName])

  const handleLaunch = (withSampleData: boolean) => {
    setLoadSampleData(withSampleData)
    setStep('planSelection')
  }

  const handleCheckout = async (plan: string) => {
    setIsRedirecting(true)
    setStep('provisioning')

    try {
      let timezone: string | undefined
      try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined
      } catch {
        timezone = undefined
      }

      const { provisionOnboarding } = await import('../Actions/provisionOnboarding')
      const result = await provisionOnboarding(
        workshopName,
        loadSampleData ?? false,
        plan,
        timezone
      )

      if (!result.success) {
        throw new Error(result.error || 'Failed to provision workspace')
      }

      // Authoritative success boundary: a new WRMS Pro organisation has been
      // created in the database (provisionOnboarding returned { success: true }).
      // Dispatch the Google Ads signup conversion EXACTLY ONCE here and then
      // redirect to /dashboard inside the bounded onComplete callback.
      // If Google is blocked or unavailable, onComplete fires after the safety
      // timeout and the user still reaches /dashboard.
      dispatchSignupConversion(() => {
        window.location.href = '/dashboard'
      })
    } catch (err: any) {
      modal.open('error', 'Setup Failed', err.message || 'An unexpected error occurred')
      setIsRedirecting(false)
      setStep('planSelection')
    }
  }

  return (
    <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-3xl bg-background/80 backdrop-blur-xl shadow-2xl border border-white/10 p-8 sm:p-12 transition-all duration-500 ease-in-out">
      {/* Step 1: Welcome */}
      {step === 'welcome' && (
        <div className="flex flex-col items-center text-center animate-in fade-in slide-in-from-bottom-8 duration-700">
          <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-brand/10 shadow-inner">
            <Sparkles className="h-10 w-10 text-brand" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight mb-3">
            {userName
              ? tw('welcomeTitleNamed', { name: userName.split(' ')[0] })
              : tw('welcomeTitle')}
          </h1>
          <p className="text-muted-foreground text-lg mb-10 max-w-md">{tw('welcomeBody')}</p>
          <Button
            size="lg"
            className="h-14 w-full sm:w-auto px-10 text-lg rounded-full"
            onClick={() => setStep('workshopName')}
          >
            {tw('getStarted')} <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
        </div>
      )}

      {/* Step 2: Workshop Name */}
      {step === 'workshopName' && (
        <div className="flex flex-col animate-in fade-in slide-in-from-right-8 duration-500">
          <div className="mb-8">
            <h2 className="text-2xl font-bold mb-2 flex items-center gap-2">
              <Building2 className="text-brand h-6 w-6" /> {tw('nameTitle')}
            </h2>
            <p className="text-muted-foreground">{tw('nameBody')}</p>
          </div>
          <div className="space-y-6">
            <Input
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              className="h-16 text-xl bg-background/50 border-2 focus-visible:ring-brand"
              placeholder={tw('namePlaceholder')}
              autoFocus
            />
            <div className="flex justify-between items-center pt-4">
              <Button variant="ghost" onClick={() => setStep('welcome')}>
                {tb('back')}
              </Button>
              <Button
                size="lg"
                className="h-12 px-8 rounded-full"
                disabled={!workshopName.trim()}
                onClick={() => {
                  if (SHOW_SAMPLE_DATA_STEP) {
                    setStep('sampleData')
                  } else {
                    handleLaunch(false)
                  }
                }}
              >
                {tw('continue')} <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Sample Data Choice (hidden while clean-state onboarding is enforced) */}
      {SHOW_SAMPLE_DATA_STEP && step === 'sampleData' && (
        <div className="flex flex-col animate-in fade-in slide-in-from-right-8 duration-500">
          <div className="mb-8 text-center">
            <h2 className="text-2xl font-bold mb-2">{tw('startTitle')}</h2>
            <p className="text-muted-foreground">{tw('startBody')}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 mb-8">
            <button
              type="button"
              onClick={() => handleLaunch(true)}
              className="group text-left p-6 rounded-2xl border-2 border-transparent bg-brand/5 hover:bg-brand/10 hover:border-brand/30 transition-all focus:outline-none focus:ring-2 focus:ring-brand"
            >
              <div className="mb-4 inline-block rounded-full bg-brand/20 p-3 text-brand">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="font-semibold text-lg mb-2">{tw('demoTitle')}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{tw('demoBody')}</p>
            </button>

            <button
              type="button"
              onClick={() => handleLaunch(false)}
              className="group text-left p-6 rounded-2xl border-2 border-border bg-background/50 hover:border-foreground/30 transition-all focus:outline-none focus:ring-2 focus:ring-foreground"
            >
              <div className="mb-4 inline-block rounded-full bg-muted p-3 text-muted-foreground">
                <Wrench className="h-6 w-6" />
              </div>
              <h3 className="font-semibold text-lg mb-2">{tw('cleanTitle')}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{tw('cleanBody')}</p>
            </button>
          </div>

          <div className="flex justify-center">
            <Button variant="ghost" onClick={() => setStep('workshopName')}>
              {tb('back')}
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Plan Selection */}
      {step === 'planSelection' && (
        <div className="flex flex-col animate-in fade-in slide-in-from-right-8 duration-500">
          <div className="mb-8 text-center">
            <h2 className="text-2xl font-bold mb-2">Choose your plan</h2>
            <p className="text-muted-foreground">
              All plans include a 14-day free trial. You won't be charged today.
            </p>
          </div>

          <div className="flex flex-col gap-3 mb-8">
            {[
              { id: 'starter', name: 'Starter', price: '$85/mo', users: '1 User' },
              { id: 'small', name: 'Small', price: '$115/mo', users: '3 Users' },
              { id: 'team', name: 'Team', price: '$150/mo', users: '6 Users' },
              { id: 'large', name: 'Large', price: '$250/mo', users: '15 Users' },
            ].map((plan) => (
              <button
                type="button"
                key={plan.id}
                onClick={() => handleCheckout(plan.id)}
                disabled={isRedirecting}
                className="flex items-center justify-between p-4 rounded-xl border border-border bg-background/50 hover:bg-brand/5 hover:border-brand/30 transition-all text-left group"
              >
                <div>
                  <h3 className="font-semibold text-lg">{plan.name}</h3>
                  <p className="text-sm text-muted-foreground">{plan.users} included</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-bold">{plan.price}</span>
                  <div className="h-8 w-8 rounded-full bg-brand/10 text-brand flex items-center justify-center group-hover:bg-brand group-hover:text-white transition-colors">
                    <ArrowRight className="h-4 w-4" />
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="flex justify-center">
            <Button
              variant="ghost"
              disabled={isRedirecting}
              onClick={() => setStep(SHOW_SAMPLE_DATA_STEP ? 'sampleData' : 'workshopName')}
            >
              {tb('back')}
            </Button>
          </div>

          {isRedirecting && (
            <div className="absolute inset-0 bg-background/50 backdrop-blur-sm flex items-center justify-center rounded-3xl z-50">
              <div className="flex flex-col items-center gap-4">
                <Loader2 className="h-10 w-10 text-brand animate-spin" />
                <p className="font-medium text-lg">Redirecting to checkout...</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 5: Provisioning Loading State (Kept for finalize screen, though mostly handled there) */}
      {step === 'provisioning' && (
        <div className="flex flex-col items-center justify-center py-12 animate-in fade-in zoom-in-95 duration-500 text-center">
          <div className="relative mb-8">
            <div className="absolute inset-0 rounded-full bg-brand/20 animate-ping" />
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-brand text-brand-foreground shadow-lg">
              <Loader2 className="h-10 w-10 animate-spin" />
            </div>
          </div>
          <h2 className="text-2xl font-bold mb-2">Provisioning Workspace...</h2>
          <p className="text-muted-foreground animate-pulse">
            Setting up <strong>{workshopName}</strong>
            {loadSampleData ? ' and generating sample records' : ''}...
          </p>
          <div className="mt-8 space-y-3 text-sm text-left opacity-70">
            <div className="flex items-center gap-2 text-brand">
              <CheckCircle2 className="h-4 w-4" /> Creating secure tenant
            </div>
            <div className="flex items-center gap-2 text-brand">
              <CheckCircle2 className="h-4 w-4" /> Installing standard templates
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Configuring dashboard
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

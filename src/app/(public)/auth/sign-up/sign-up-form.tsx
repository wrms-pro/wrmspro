'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { signUp } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, XCircle } from 'lucide-react'
import { AuthLogo } from '@/components/auth-logo'
import { acceptInvitation } from '@/features/team/Actions/acceptInvitation'

export function SignUpForm({
  inviteToken,
  emailVerificationRequired,
  redirectTo,
}: {
  inviteToken?: string
  emailVerificationRequired?: boolean
  redirectTo?: string
}) {
  const t = useTranslations('auth.signUp')
  const tc = useTranslations('common')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [error, setError] = useState('')
  const [emailAlreadyExists, setEmailAlreadyExists] = useState(false)
  const [showTermsError, setShowTermsError] = useState(false)
  const [loading, setLoading] = useState(false)
  const termsRef = useRef<HTMLInputElement>(null)
  const router = useRouter()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Validate terms before hitting the API — gives clear feedback instead of a silent disabled button
    if (!termsAccepted) {
      setError(t('errors.termsRequired'))
      setShowTermsError(true)
      termsRef.current?.focus()
      termsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    setLoading(true)
    setError('')
    setEmailAlreadyExists(false)
    setShowTermsError(false)

    try {
      const result = await signUp.email({ name, email, password })
      if (result.error) {
        const message = result.error.message || t('errors.couldNotCreate')
        const lower = message.toLowerCase()
        const isDisabled = lower.includes('disabled') || lower.includes('failed to create')
        const isDuplicate =
          ('code' in result.error &&
            typeof result.error.code === 'string' &&
            result.error.code.toLowerCase().includes('exist')) ||
          lower.includes('already') ||
          lower.includes('exist')
        if (isDuplicate) {
          setEmailAlreadyExists(true)
          setError(t('errors.emailExists'))
        } else {
          setError(isDisabled ? t('errors.registrationDisabled') : message)
        }
      } else if (inviteToken) {
        const acceptResult = await acceptInvitation({ token: inviteToken })
        if (acceptResult.success) {
          // Invited users have a known email — skip verification, go straight to dashboard
          router.push(redirectTo || '/')
          router.refresh()
        } else {
          setError(acceptResult.error || t('errors.invitationFailed'))
          router.push(
            redirectTo ? `/onboarding?redirect=${encodeURIComponent(redirectTo)}` : '/onboarding'
          )
          router.refresh()
        }
      } else if (emailVerificationRequired) {
        router.push('/auth/verify-email')
        router.refresh()
      } else {
        router.push(
          redirectTo ? `/onboarding?redirect=${encodeURIComponent(redirectTo)}` : '/onboarding'
        )
        router.refresh()
      }
    } catch {
      setError(tc('errors.unexpected'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex bg-background">
      {/* Left side: Premium Branding */}
      <div className="hidden lg:flex w-1/2 relative bg-card border-r border-border/40 items-center justify-center overflow-hidden">
        <div className="absolute inset-0 grid-bg opacity-20" />
        <div className="absolute -top-[20%] -left-[10%] h-[70%] w-[70%] rounded-full bg-primary/20 blur-[120px] mix-blend-screen animate-pulse" />
        <div className="absolute bottom-[10%] -right-[10%] h-[60%] w-[60%] rounded-full bg-chart-3/20 blur-[120px] mix-blend-screen" />
        
        <div className="relative z-10 p-12 text-center max-w-lg">
          <div className="mb-8 flex justify-center">
             <div className="h-16 w-16 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
               <AuthLogo alt={tc('brandName')} />
             </div>
          </div>
          <h2 className="text-4xl font-bold tracking-tight mb-4">Join WRMS Pro</h2>
          <p className="text-lg text-muted-foreground">The most powerful self-hosted workshop management platform. Everything you need to scale your business.</p>
        </div>
      </div>

      {/* Right side: Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12 relative overflow-hidden">
        <div className="absolute -top-40 -right-40 h-96 w-96 rounded-full bg-primary/10 blur-[100px]" />
        
        <div className="w-full max-w-md relative z-10">
          <div className="mb-8 text-center lg:text-left">
            <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {inviteToken ? t('descriptionInvite') : t('descriptionDefault')}
            </p>
          </div>

          {error && (
            <div className="mb-6 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">
                <p>{error}</p>
                {emailAlreadyExists && (
                  <p className="mt-1 text-xs">
                    <Link href="/auth/sign-in" className="font-medium underline">
                      {t('signInInstead')}
                    </Link>
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="name">{t('fullName')}</Label>
              <Input
                id="name"
                type="text"
                placeholder={t('fullNamePlaceholder')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="h-12 bg-background/50 text-base"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">{tc('form.email')}</Label>
              <Input
                id="email"
                type="email"
                placeholder={tc('form.emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-12 bg-background/50 text-base"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">{tc('form.password')}</Label>
              <Input
                id="password"
                type="password"
                placeholder={t('passwordPlaceholder')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className="h-12 bg-background/50 text-base"
              />
              <p className="text-xs text-muted-foreground">{t('passwordHint')}</p>
            </div>

            <div
              className={`flex items-center gap-3 rounded-lg p-3 transition-colors ${
                showTermsError ? 'bg-destructive/10 ring-1 ring-destructive/40' : 'bg-muted/30'
              }`}
            >
              <input
                ref={termsRef}
                id="terms"
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => {
                  setTermsAccepted(e.target.checked)
                  if (e.target.checked) setShowTermsError(false)
                }}
                className="h-5 w-5 shrink-0 rounded border-border accent-primary"
              />
              <Label htmlFor="terms" className="text-sm font-medium text-muted-foreground leading-snug cursor-pointer">
                {t('agreeToTerms')}{' '}
                <Link
                  href="/terms"
                  target="_blank"
                  className="font-medium text-primary hover:underline"
                >
                  {tc('terms.termsOfService')}
                </Link>
              </Label>
            </div>

            <Button type="submit" className="h-12 w-full text-base font-medium rounded-xl mt-2" disabled={loading}>
              {loading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : null}
              {inviteToken ? t('createAccountJoin') : t('createAccount')}
            </Button>
          </form>

          <p className="mt-8 text-center text-sm text-muted-foreground">
            {t('alreadyHaveAccount')}{' '}
            <Link href="/auth/sign-in" className="font-semibold text-primary hover:underline">
              {tc('buttons.signIn')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

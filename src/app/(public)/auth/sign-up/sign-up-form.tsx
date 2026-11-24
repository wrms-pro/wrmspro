'use client'

import { useRef, useState, useEffect } from 'react'
import { passwordPolicyError } from '@/lib/password-policy'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { signUp, signIn, useSession } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Eye, EyeOff, Loader2, XCircle } from 'lucide-react'
import { acceptInvitation } from '@/features/team/Actions/acceptInvitation'
import { safeInternalPath } from '@/lib/safe-redirect'
import { rememberPendingVerificationEmail } from '@/lib/pending-verification'
import { Separator } from '@/components/ui/separator'
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile'

function GoogleIcon(props: React.ComponentProps<'svg'>) {
  return (
    <svg viewBox="0 0 24 24" {...props}>
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
      <path d="M1 1h22v22H1z" fill="none" />
    </svg>
  )
}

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
  const [googleLoading, setGoogleLoading] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const termsRef = useRef<HTMLInputElement>(null)
  const turnstileRef = useRef<TurnstileInstance>(null)

  /** See the note in sign-in-form: a Turnstile token is single-use. */
  const resetTurnstile = () => {
    setTurnstileToken('')
    turnstileRef.current?.reset()
  }
  const router = useRouter()

  const { data: session, isPending } = useSession()
  useEffect(() => {
    if (session?.user && !isPending) {
      router.push(safeInternalPath(redirectTo))
      router.refresh()
    }
  }, [session, isPending, router, redirectTo])

  // The shared rule (lib/password-policy), which the server also enforces.
  const validatePassword = (pass: string) => passwordPolicyError(pass) === null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!validatePassword(password)) {
      setError(tc('errors.passwordComplexity'))
      return
    }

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
      if (turnstileSiteKey && !turnstileToken) {
        setLoading(false)
        return
      }

      // callbackURL is where the verification link lands once it has signed
      // the user in (autoSignInAfterVerification). Without it Better Auth
      // defaulted to "/", the marketing homepage.
      // The invitation rides along too: onboarding accepts it once the
      // verified user arrives signed in.
      const landingQuery = new URLSearchParams()
      if (inviteToken) landingQuery.set('invite', inviteToken)
      if (redirectTo) landingQuery.set('redirect', safeInternalPath(redirectTo))
      const verifiedLanding = landingQuery.size ? `/onboarding?${landingQuery}` : '/onboarding'
      const result = await signUp.email(
        { name, email, password, callbackURL: verifiedLanding },
        {
          headers: {
            'x-turnstile-token': turnstileToken,
          },
        }
      )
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
        // Correcting the email and pressing the button again would otherwise
        // replay a spent token and fail for a reason the form cannot explain.
        resetTurnstile()
      } else if (emailVerificationRequired) {
        // An invitation addressed to this email vouches for it: the server
        // then marks it verified and signs the person in (lib/auth.ts,
        // invitationVouchesFor), so accept and go straight in. If that did
        // not happen -- a different email, an expired link -- the normal
        // verification path below still applies.
        if (inviteToken) {
          const accepted = await acceptInvitation({ token: inviteToken })
          if (accepted.success) {
            router.push(safeInternalPath(redirectTo))
            router.refresh()
            return
          }
        }
        // Without an invitation, sign-up creates no session; the verification
        // link carries the user to onboarding (verifiedLanding above).
        rememberPendingVerificationEmail(email)
        router.push('/auth/verify-email')
        router.refresh()
      } else if (inviteToken) {
        const acceptResult = await acceptInvitation({ token: inviteToken })
        if (acceptResult.success) {
          // Invited users have a known email — skip verification, go straight to dashboard
          router.push(safeInternalPath(redirectTo))
          router.refresh()
        } else {
          setError(acceptResult.error || t('errors.invitationFailed'))
          router.push(
            redirectTo ? `/onboarding?redirect=${encodeURIComponent(redirectTo)}` : '/onboarding'
          )
          router.refresh()
        }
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

  const handleGoogleSignUp = async () => {
    setGoogleLoading(true)
    setError('')
    try {
      // The invitation token rides along to onboarding, which accepts it.
      // Before this the Google path dropped it: an invited person who chose
      // Google created a workshop of their own (and, on the cloud, a new
      // trial) while the invitation they came from stayed pending.
      const query = new URLSearchParams()
      if (inviteToken) query.set('invite', inviteToken)
      if (redirectTo) query.set('redirect', safeInternalPath(redirectTo))
      const search = query.toString()
      await signIn.social({
        provider: 'google',
        callbackURL: search ? `/onboarding?${search}` : '/onboarding',
        errorCallbackURL: '/auth/sign-in',
      })
    } catch {
      setError(tc('errors.unexpected'))
    } finally {
      setGoogleLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex bg-background">
      {/* Left side: Premium Branding */}
      <div className="hidden lg:flex w-1/2 relative bg-card border-r border-border/40 items-center justify-center overflow-hidden">
        <div className="absolute inset-0 grid-bg opacity-20" />
        <div className="absolute -top-[20%] -left-[10%] h-[70%] w-[70%] rounded-full bg-brand/20 blur-[120px] mix-blend-screen animate-pulse" />
        <div className="absolute bottom-[10%] -right-[10%] h-[60%] w-[60%] rounded-full bg-chart-3/20 blur-[120px] mix-blend-screen" />

        <div className="relative z-10 p-12 text-center max-w-lg">
          <div className="mb-8 flex justify-center">
            <span className="inline-flex size-16 items-center justify-center rounded-2xl border border-border bg-background/60">
              <Image
                src="/wrms_app_logo.png"
                alt=""
                aria-hidden="true"
                width={460}
                height={460}
                className="size-9 dark:hidden"
              />
              <Image
                src="/wrms_app_logo_dark.png"
                alt=""
                aria-hidden="true"
                width={460}
                height={460}
                className="hidden size-9 dark:block"
              />
            </span>
          </div>
          <h2 className="text-4xl font-bold tracking-tight mb-4">{t('panelTitle')}</h2>
          <p className="text-lg text-muted-foreground">{t('panelBody')}</p>
        </div>
      </div>

      {/* Right side: Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12 relative overflow-hidden">
        <div className="absolute -top-40 -right-40 h-96 w-96 rounded-full bg-brand/10 blur-[100px]" />

        <div className="w-full max-w-md relative z-10">
          <div className="mb-8 text-center lg:text-left">
            <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {inviteToken ? t('descriptionInvite') : t('descriptionDefault')}
            </p>
          </div>

          {error && (
            <div className="mb-6 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="flex-1">
                <p>{error}</p>
                {emailAlreadyExists && (
                  <p className="mt-1 text-xs">
                    <Link href="/auth/sign-in" prefetch={false} className="font-medium underline">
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
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder={t('passwordPlaceholder')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  className="h-12 bg-background/50 text-base pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  tabIndex={-1}
                  aria-label={showPassword ? tc('form.hidePassword') : tc('form.showPassword')}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 z-10"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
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
              <Label
                htmlFor="terms"
                className="text-sm font-medium text-muted-foreground leading-snug cursor-pointer"
              >
                {t('agreeToTerms')}{' '}
                <Link
                  prefetch={false}
                  href="/terms"
                  target="_blank"
                  className="font-medium text-brand-text hover:underline"
                >
                  {tc('terms.termsOfService')}
                </Link>{' '}
                {tc('terms.and')}{' '}
                <Link
                  prefetch={false}
                  href="/privacy"
                  target="_blank"
                  className="font-medium text-brand-text hover:underline"
                >
                  {tc('terms.privacyPolicy')}
                </Link>
              </Label>
            </div>

            {turnstileSiteKey && (
              <div className="flex justify-center my-4">
                <Turnstile
                  ref={turnstileRef}
                  siteKey={turnstileSiteKey}
                  onSuccess={setTurnstileToken}
                  onExpire={() => setTurnstileToken('')}
                  onError={() => {
                    setTurnstileToken('')
                    setError(t('errors.securityCheckFailed'))
                  }}
                  options={{ theme: 'auto' }}
                />
              </div>
            )}

            <Button
              type="submit"
              className="h-12 w-full text-base font-medium rounded-xl mt-2"
              disabled={loading || (!!turnstileSiteKey && !turnstileToken)}
            >
              {loading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : null}
              {inviteToken ? t('createAccountJoin') : t('createAccount')}
            </Button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <Separator className="w-full" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">Or</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="h-12 w-full text-base font-medium rounded-xl"
            disabled={googleLoading}
            onClick={handleGoogleSignUp}
          >
            {googleLoading ? (
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            ) : (
              <GoogleIcon className="mr-2 h-5 w-5" />
            )}
            {t('continueWithGoogle')}
          </Button>

          <p className="mt-8 text-center text-sm text-muted-foreground">
            {t('alreadyHaveAccount')}{' '}
            <Link
              href="/auth/sign-in"
              prefetch={false}
              className="font-semibold text-brand-text hover:underline"
            >
              {tc('buttons.signIn')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

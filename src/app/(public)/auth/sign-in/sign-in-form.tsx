'use client'

import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { signIn, useSession } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Eye, EyeOff, Loader2, PlayCircle, XCircle } from 'lucide-react'
import { AuthLogo } from '@/components/auth-logo'
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile'
import { safeInternalPath } from '@/lib/safe-redirect'
import { rememberPendingVerificationEmail } from '@/lib/pending-verification'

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

const DEMO_EMAIL = 'demo@wrms-pro.com'
const DEMO_PASSWORD = 'demo'

function SignInFormInner({
  registrationDisabled,
  demoMode = false,
}: {
  registrationDisabled: boolean
  demoMode?: boolean
}) {
  const t = useTranslations('auth.signIn')
  const tc = useTranslations('common')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [needsVerification, setNeedsVerification] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  const [turnstileToken, setTurnstileToken] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const passwordRef = useRef<HTMLInputElement>(null)
  const turnstileRef = useRef<TurnstileInstance>(null)

  /**
   * A Turnstile token is single-use and expires after about five minutes.
   * The widget hands one over on mount and never volunteers another, so
   * before this every attempt after the first replayed a spent token: the
   * middleware's siteverify call rejected it and the user saw a failure with
   * correct credentials. Any finished attempt therefore discards the token
   * and asks the widget for a fresh one.
   */
  const resetTurnstile = () => {
    setTurnstileToken('')
    turnstileRef.current?.reset()
  }
  const searchParams = useSearchParams()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      if (turnstileSiteKey && !turnstileToken) {
        setLoading(false)
        return
      }

      const result = turnstileToken
        ? await signIn.email(
            { email, password },
            { headers: { 'x-turnstile-token': turnstileToken } }
          )
        : await signIn.email({ email, password })
      if (result.error) {
        setNeedsVerification(false)
        if (result.error.status === 429) {
          setError(t('errors.tooManyAttempts'))
        } else if (result.error.code === 'EMAIL_NOT_VERIFIED') {
          // The server has just sent a fresh link (sendOnSignIn). Say so, and
          // offer the verify page, which can resend to this address.
          rememberPendingVerificationEmail(email)
          setNeedsVerification(true)
          setError(t('errors.emailNotVerified'))
        } else {
          setError(result.error.message || t('errors.invalidCredentials'))
        }
        // Clear password and refocus so the retry is one keystroke away
        setPassword('')
        passwordRef.current?.focus()
        // The attempt consumed the token whether or not the password was
        // right, so the next one needs a new challenge.
        resetTurnstile()
      } else {
        window.location.href = safeInternalPath(searchParams.get('redirect'))
      }
    } catch {
      setError(tc('errors.unexpected'))
      resetTurnstile()
    } finally {
      setLoading(false)
    }
  }

  const handleDemoSignIn = async () => {
    setLoading(true)
    setError('')
    try {
      // The middleware gates every POST to sign-in/email on a Turnstile
      // token, so the demo button has to present one too -- it was sending
      // none, which made demo sign-in fail outright wherever Turnstile is
      // configured.
      const result = await signIn.email(
        { email: DEMO_EMAIL, password: DEMO_PASSWORD },
        { headers: { 'x-turnstile-token': turnstileToken } }
      )
      if (result.error) {
        setError(result.error.message || tc('errors.unexpected'))
        resetTurnstile()
        setLoading(false)
      } else {
        window.location.href = '/dashboard'
      }
    } catch {
      setError(tc('errors.unexpected'))
      setLoading(false)
    }
  }

  // Auto-sign-in when arriving with ?demo=1 (deep-link from marketing site)
  const autoTriggered = useRef(false)
  useEffect(() => {
    if (!demoMode || autoTriggered.current) return
    if (searchParams.get('demo') !== '1') return
    autoTriggered.current = true
    void handleDemoSignIn()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoMode, searchParams])

  const { data: session, isPending } = useSession()
  useEffect(() => {
    if (session?.user && !isPending) {
      window.location.href = safeInternalPath(searchParams.get('redirect'))
    }
  }, [session, isPending, searchParams])

  // Google sends failures back here with ?error=<code> (see errorCallbackURL
  // below). Without that, Better Auth showed its own bare error page at
  // /api/public/auth/error -- which is where a Google sign-up landed whenever
  // registration was switched off.
  const oauthError = searchParams.get('error')
  useEffect(() => {
    if (!oauthError) return
    setError(
      oauthError === 'unable_to_create_user'
        ? t('errors.googleSignUpDisabled')
        : t('errors.googleFailed')
    )
  }, [oauthError, t])

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true)
    setError('')
    try {
      const result = await signIn.social({
        provider: 'google',
        // Better Auth validates this against trustedOrigins; a relative path
        // is what it expects.
        callbackURL: safeInternalPath(searchParams.get('redirect')),
        errorCallbackURL: '/auth/sign-in',
      })
      if (result?.error) {
        setError(result.error.message || t('errors.googleFailed'))
      }
    } catch {
      setError(t('errors.googleFailed'))
    } finally {
      setGoogleLoading(false)
    }
  }

  return (
    <div className="relative z-10 w-full max-w-md">
      <div className="absolute -inset-2 rounded-3xl bg-gradient-to-br from-brand/20 via-brand/5 to-transparent opacity-50 blur-2xl -z-10" />
      <div className="relative rounded-3xl border border-border/50 bg-card/60 backdrop-blur-2xl p-8 shadow-2xl shadow-brand/10">
        <div className="mb-8 text-center">
          <div className="mb-4 inline-flex items-center gap-2">
            <AuthLogo alt={tc('brandName')} />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">{t('title')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t('description')}</p>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex-1">
              <p role="alert">{error}</p>
              {needsVerification ? (
                <p className="mt-1 text-xs">
                  <Link
                    href="/auth/verify-email"
                    prefetch={false}
                    className="font-medium underline"
                  >
                    {t('verifyEmailCta')}
                  </Link>
                </p>
              ) : (
                <p className="mt-1 text-xs">
                  {t('forgotPassword')}{' '}
                  <Link
                    href="/auth/forgot-password"
                    prefetch={false}
                    className="font-medium underline"
                  >
                    {t('resetPasswordCta')}
                  </Link>
                </p>
              )}
            </div>
          </div>
        )}

        {demoMode && (
          <div className="mb-6">
            <Button
              type="button"
              className="h-12 w-full rounded-xl shadow-md transition-all hover:scale-[1.02]"
              disabled={loading}
              onClick={handleDemoSignIn}
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <PlayCircle className="mr-2 h-4 w-4" />
              )}
              Try the demo
            </Button>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Or sign in manually with{' '}
              <code className="rounded-md bg-secondary/50 px-1.5 py-0.5 border border-border/50">
                {DEMO_EMAIL}
              </code>{' '}
              /{' '}
              <code className="rounded-md bg-secondary/50 px-1.5 py-0.5 border border-border/50">
                {DEMO_PASSWORD}
              </code>
            </p>
            <Separator className="my-6 opacity-50" />
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email" className="font-semibold">
              {tc('form.email')}
            </Label>
            <Input
              id="email"
              type="email"
              placeholder={tc('form.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="username webauthn"
              className="h-12 bg-background/50 border-border/50 focus:border-brand focus:ring-1 focus:ring-brand/30 transition-all rounded-xl"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <Label htmlFor="password" className="font-semibold">
                {tc('form.password')}
              </Label>
              <Link
                prefetch={false}
                href="/auth/forgot-password"
                className="text-xs font-medium text-brand hover:text-brand-text transition-colors"
              >
                {t('forgotPassword')}
              </Link>
            </div>
            <div className="relative">
              <Input
                ref={passwordRef}
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder={t('passwordPlaceholder')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-12 bg-background/50 border-border/50 focus:border-brand focus:ring-1 focus:ring-brand/30 transition-all rounded-xl pr-12"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                // Not in the tab order: a keyboard user tabbing from the password
                // field wants the submit button, not this. It stays reachable by
                // pointer and to screen readers via the label below.
                tabIndex={-1}
                aria-label={showPassword ? tc('form.hidePassword') : tc('form.showPassword')}
                aria-pressed={showPassword}
                className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 z-10"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {turnstileSiteKey && (
            <div className="flex justify-center my-4">
              <Turnstile
                ref={turnstileRef}
                siteKey={turnstileSiteKey}
                onSuccess={setTurnstileToken}
                // A token that lapses while the form sits open must not stay in
                // state -- submitting it would fail siteverify and look like a
                // wrong password.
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
            className="h-12 w-full rounded-xl bg-brand text-brand-foreground font-bold shadow-lg shadow-brand/20 hover:shadow-brand/40 hover:-translate-y-0.5 transition-all duration-300"
            disabled={loading || (!!turnstileSiteKey && !turnstileToken)}
          >
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {tc('buttons.signIn')}
          </Button>
        </form>

        <div className="relative my-4">
          <div className="absolute inset-0 flex items-center">
            <Separator className="w-full" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background/50 px-2 text-muted-foreground">{t('or')}</span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          className="mt-3 h-11 w-full"
          disabled={googleLoading}
          onClick={handleGoogleSignIn}
        >
          {googleLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <GoogleIcon className="mr-2 h-4 w-4" />
          )}
          {t('continueWithGoogle')}
        </Button>

        {!registrationDisabled && (
          <p className="mt-6 text-center text-sm text-muted-foreground">
            {t('noAccount')}{' '}
            <Link
              prefetch={false}
              href={`/auth/sign-up${searchParams.get('redirect') ? `?redirect=${encodeURIComponent(searchParams.get('redirect')!)}` : ''}`}
              className="font-medium text-brand-text hover:underline"
            >
              {t('createOne')}
            </Link>
          </p>
        )}

        <p className="mt-4 text-center text-xs text-muted-foreground">
          {t('termsAgreement')}{' '}
          <Link
            href="/terms"
            target="_blank"
            prefetch={false}
            className="text-brand-text hover:underline"
          >
            {tc('terms.termsOfService')}
          </Link>
        </p>
      </div>
    </div>
  )
}

export function SignInForm({
  registrationDisabled,
  demoMode = false,
}: {
  registrationDisabled: boolean
  demoMode?: boolean
}) {
  const tPanel = useTranslations('auth.signIn')
  return (
    <div className="min-h-screen w-full flex bg-background">
      {/* Left side: Premium Branding */}
      <div className="hidden lg:flex w-1/2 relative bg-card border-r border-border/40 items-center justify-center overflow-hidden">
        <div className="absolute inset-0 grid-bg opacity-20" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-2/3 opacity-20 [background:radial-gradient(55%_60%_at_50%_0%,var(--brand)_0%,transparent_70%)]"
        />

        <div className="relative z-10 max-w-lg p-12 text-center">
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
          <h2 className="text-4xl font-bold tracking-tight mb-4">{tPanel('panelTitle')}</h2>
          <p className="text-lg text-muted-foreground">{tPanel('panelBody')}</p>
        </div>
      </div>

      {/* Right side: Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 -right-40 size-96 rounded-full bg-brand/10 blur-[100px]"
        />

        <div className="w-full max-w-md relative z-10">
          <Suspense fallback={<div className="h-[500px] w-full rounded-2xl glass animate-pulse" />}>
            <SignInFormInner registrationDisabled={registrationDisabled} demoMode={demoMode} />
          </Suspense>
        </div>
      </div>
    </div>
  )
}

'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { authClient, signOut, useSession } from '@/lib/auth-client'
import { Button } from '@/components/ui/button'
import { Loader2, Mail, LogOut } from 'lucide-react'
import { useCooldown } from '@/hooks/use-cooldown'
import { AuthLogo } from '@/components/auth-logo'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  readPendingVerificationEmail,
  rememberPendingVerificationEmail,
} from '@/lib/pending-verification'

const POLL_INTERVAL = 5000

export default function VerifyEmailPage() {
  const t = useTranslations('auth.verifyEmail')
  const tc = useTranslations('common')
  const { data: session } = useSession()
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [cooldown, startCooldown] = useCooldown('verify-email', 60)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const redirectingRef = useRef(false)

  // Fetch fresh session and redirect if verified
  const checkVerification = useCallback(async () => {
    if (redirectingRef.current) return
    try {
      const { data } = await authClient.getSession({
        query: { disableCookieCache: true },
      })
      if (data?.user?.emailVerified) {
        redirectingRef.current = true
        if (pollRef.current) clearInterval(pollRef.current)
        // A full load, so the authenticated layout reads the new session
        // cookie rather than a client router cache from before it existed.
        window.location.href = '/dashboard'
      }
    } catch {
      // Network error — will retry on next poll
    }
  }, [])

  // Check immediately on mount + poll every 5 seconds
  useEffect(() => {
    checkVerification()
    pollRef.current = setInterval(checkVerification, POLL_INTERVAL)
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [checkVerification])

  // Also re-check when window regains focus (user may have clicked link in another tab)
  useEffect(() => {
    const onFocus = () => checkVerification()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [checkVerification])

  // Sign-up creates no session while verification is pending, so the address
  // usually comes from the sign-up/sign-in form (see pending-verification).
  const [storedEmail, setStoredEmail] = useState('')
  const [typedEmail, setTypedEmail] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    setStoredEmail(readPendingVerificationEmail())
  }, [])
  const knownEmail = session?.user?.email || storedEmail
  const email = knownEmail || typedEmail.trim()

  const handleResend = useCallback(async () => {
    if (cooldown > 0 || !email) return
    setLoading(true)
    setError('')
    try {
      // better-fetch reports failure in `error`; it does not throw. This used
      // to ignore the result and show "sent" whatever happened.
      const { error: sendError } = await authClient.sendVerificationEmail({
        email,
        callbackURL: '/onboarding',
      })
      if (sendError) {
        setError(sendError.message || t('resendFailed'))
        return
      }
      rememberPendingVerificationEmail(email)
      setSent(true)
      startCooldown()
    } catch {
      setError(t('resendFailed'))
    } finally {
      setLoading(false)
    }
  }, [cooldown, email, startCooldown, t])

  const handleSignOut = async () => {
    await signOut()
    window.location.href = '/auth/sign-in'
  }

  return (
    <div className="grid-bg flex min-h-screen items-center justify-center p-4">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 h-96 w-96 rounded-full bg-brand/10 blur-3xl" />
        <div className="absolute -bottom-40 -left-40 h-96 w-96 rounded-full bg-brand/5 blur-3xl" />
      </div>

      <div className="glass relative z-10 w-full max-w-md rounded-2xl p-8 shadow-2xl">
        <div className="mb-8 text-center">
          <Link
            href="/"
            aria-label={tc('brandName')}
            className="mb-4 inline-flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          >
            <AuthLogo alt={tc('brandName')} />
          </Link>
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-brand/10">
            <Mail className="h-8 w-8 text-brand-text" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{t('title')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {knownEmail ? t('description', { email: knownEmail }) : t('descriptionNoEmail')}
          </p>
        </div>

        <div className="space-y-4">
          {!knownEmail && (
            <div className="space-y-2">
              <Label htmlFor="verify-email-address">{t('emailLabel')}</Label>
              <Input
                id="verify-email-address"
                type="email"
                autoComplete="email"
                value={typedEmail}
                onChange={(e) => setTypedEmail(e.target.value)}
                className="h-11"
              />
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive-text"
            >
              {error}
            </p>
          )}

          {sent && cooldown > 0 ? (
            <div className="space-y-2">
              <div className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-center text-sm text-success dark:text-success">
                {t('resent')}
              </div>
              <p className="text-center text-xs text-muted-foreground">
                {t('resendCooldown', { seconds: cooldown })}
              </p>
            </div>
          ) : (
            <Button
              onClick={handleResend}
              className="h-11 w-full"
              disabled={loading || cooldown > 0 || !email}
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Mail className="mr-2 h-4 w-4" />
              )}
              {cooldown > 0 ? t('resendCooldown', { seconds: cooldown }) : t('resend')}
            </Button>
          )}

          <p className="text-center text-xs text-muted-foreground">{t('checkSpam')}</p>

          <Button variant="ghost" className="h-11 w-full" onClick={handleSignOut}>
            <LogOut className="mr-2 h-4 w-4" />
            {session ? t('signOut') : t('backToSignIn')}
          </Button>
        </div>
      </div>
    </div>
  )
}

'use client'

import { AppCard } from '@/components/app-card'
import { passwordPolicyError } from '@/lib/password-policy'
import { useState, useEffect, useRef } from 'react'
import { useSession } from '@/lib/auth-client'
import { authClient } from '@/lib/auth-client'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import Link from 'next/link'
import {
  BadgeCheck,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  Mail,
  PenLine,
  Pencil,
  Save,
  Shield,
  ShieldOff,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  User,
} from 'lucide-react'

import { QRCodeSVG } from 'qrcode.react'
import {
  requestEmailChange,
  listUserSessions,
  revokeUserSession,
  revokeOtherUserSessions,
  type UserSessionInfo,
} from '@/features/settings/Actions/accountActions'
import {
  saveMemberSignature,
  deleteMemberSignature,
} from '@/features/signatures/Actions/signatureActions'
import {
  beginPasskeyRegistration,
  finishPasskeyRegistration,
  renamePasskey,
  deletePasskey,
  type PasskeySummary,
} from '@/features/settings/Actions/passkeyActions'
import { useCooldown } from '@/hooks/use-cooldown'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded =
    base64Url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((base64Url.length + 3) % 4)
  const raw = atob(padded)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let str = ''
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i])
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function AccountSettings({
  twoFactorEnabled: initialTwoFactorEnabled,
  emailVerified: initialEmailVerified,
  emailVerificationRequired,
  hasPassword,
  initialSessions,
  initialSignature = null,
  initialPasskeys = [],
}: {
  twoFactorEnabled: boolean
  emailVerified: boolean
  emailVerificationRequired: boolean
  /** False for an account that only ever signed in with Google. */
  hasPassword: boolean
  initialSessions?: UserSessionInfo[]
  initialSignature?: string | null
  initialPasskeys?: PasskeySummary[]
}) {
  const { data: session } = useSession()
  const router = useRouter()
  const t = useTranslations('settings')
  const tc = useTranslations('common')
  const [name, setName] = useState('')
  // The new address, only while the "Change email" form is open. Saving the
  // name used to send whatever sat in an always-editable email field through
  // the email-change flow as well, so a name change could fail with "Invalid
  // email address" (tester report, 2nd round, issue 2).
  const [changingEmail, setChangingEmail] = useState(false)
  const [newEmail, setNewEmail] = useState('')
  const [sendingEmailChange, setSendingEmailChange] = useState(false)
  const [sendingReset, setSendingReset] = useState(false)

  useEffect(() => {
    if (session?.user?.name) setName(session.user.name)
  }, [session?.user?.name])

  const emailVerified = initialEmailVerified
  const [sendingVerification, setSendingVerification] = useState(false)
  const [verificationCooldown, startVerificationCooldown] = useCooldown('account-verify-email', 60)
  const [savingProfile, setSavingProfile] = useState(false)
  const [emailChangePassword, setEmailChangePassword] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  const [sendingSetPassword, setSendingSetPassword] = useState(false)

  const [sessions, setSessions] = useState<UserSessionInfo[]>(initialSessions || [])
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [revokingOthers, setRevokingOthers] = useState(false)

  // Signature state
  const [signatureData, setSignatureData] = useState<string | null>(initialSignature)
  const [savingSignature, setSavingSignature] = useState(false)
  const [removingSignature, setRemovingSignature] = useState(false)
  const signatureFileInputRef = useRef<HTMLInputElement | null>(null)

  // Passkey state
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>(initialPasskeys)
  const [registeringPasskey, setRegisteringPasskey] = useState(false)
  const [passkeyNameDialogOpen, setPasskeyNameDialogOpen] = useState(false)
  const [newPasskeyLabel, setNewPasskeyLabel] = useState('')
  const [renamingPasskeyId, setRenamingPasskeyId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deletingPasskeyId, setDeletingPasskeyId] = useState<string | null>(null)

  const handleSignatureFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      toast.error('Please select a PNG, JPEG, or WebP image for your signature.')
      return
    }
    if (file.size > 512 * 1024) {
      toast.error('Signature image must be smaller than 500 KB.')
      return
    }

    const reader = new FileReader()
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null
      if (!dataUrl) {
        toast.error('Could not read the selected image file.')
        return
      }
      setSavingSignature(true)
      try {
        const res = await saveMemberSignature(dataUrl)
        if (res.success && res.data?.signatureData) {
          setSignatureData(res.data.signatureData)
          toast.success('Signature saved')
          router.refresh()
        } else {
          toast.error(res.error || 'Failed to save signature')
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to save signature')
      } finally {
        setSavingSignature(false)
      }
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveSignature = async () => {
    setRemovingSignature(true)
    try {
      const res = await deleteMemberSignature()
      if (res.success) {
        setSignatureData(null)
        toast.success('Signature removed')
        router.refresh()
      } else {
        toast.error(res.error || 'Failed to remove signature')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove signature')
    } finally {
      setRemovingSignature(false)
    }
  }

  const handleRegisterPasskey = async () => {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      !navigator.credentials?.create
    ) {
      toast.error('Passkeys are not supported in this browser or context.')
      return
    }
    setRegisteringPasskey(true)
    try {
      const optionsRes = await beginPasskeyRegistration()
      if (!optionsRes.success || !optionsRes.data) {
        toast.error(optionsRes.error || t('account.passkey.registerFailed'))
        return
      }
      const opts = optionsRes.data
      const publicKey: PublicKeyCredentialCreationOptions = {
        challenge: base64UrlToUint8Array(opts.challenge) as BufferSource,
        rp: opts.rp,
        user: {
          id: base64UrlToUint8Array(opts.user.id) as BufferSource,
          name: opts.user.name,
          displayName: opts.user.displayName,
        },
        pubKeyCredParams: opts.pubKeyCredParams,
        timeout: opts.timeout,
        attestation: opts.attestation,
        authenticatorSelection: opts.authenticatorSelection,
        excludeCredentials: opts.excludeCredentials.map((cred) => ({
          id: base64UrlToUint8Array(cred.id) as BufferSource,
          type: cred.type,
          transports: cred.transports as AuthenticatorTransport[] | undefined,
        })),
      }

      const credential = (await navigator.credentials.create({
        publicKey,
      })) as PublicKeyCredential | null
      if (!credential) {
        toast.error(t('account.passkey.registerFailed'))
        return
      }

      const response = credential.response as AuthenticatorAttestationResponse
      const transports =
        typeof response.getTransports === 'function' ? response.getTransports() : undefined

      const finishRes = await finishPasskeyRegistration({
        id: credential.id,
        rawId: bufferToBase64Url(credential.rawId),
        name: newPasskeyLabel.trim() || undefined,
        transports,
        response: {
          clientDataJSON: bufferToBase64Url(response.clientDataJSON),
          attestationObject: bufferToBase64Url(response.attestationObject),
        },
      })

      if (finishRes.success && finishRes.data) {
        setPasskeys((prev) => [finishRes.data!, ...prev])
        setNewPasskeyLabel('')
        setPasskeyNameDialogOpen(false)
        toast.success(t('account.passkey.registerSuccess'))
        router.refresh()
      } else {
        toast.error(finishRes.error || t('account.passkey.registerFailed'))
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        toast.error('Passkey registration was cancelled.')
      } else {
        toast.error(err instanceof Error ? err.message : t('account.passkey.registerFailed'))
      }
    } finally {
      setRegisteringPasskey(false)
    }
  }

  const handleRenamePasskey = async () => {
    if (!renamingPasskeyId || !renameValue.trim()) return
    try {
      const res = await renamePasskey(renamingPasskeyId, renameValue.trim())
      if (res.success && res.data) {
        setPasskeys((prev) => prev.map((p) => (p.id === renamingPasskeyId ? res.data! : p)))
        setRenamingPasskeyId(null)
        setRenameValue('')
        toast.success('Passkey renamed')
      } else {
        toast.error(res.error || t('account.passkey.renameFailed'))
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('account.passkey.renameFailed'))
    }
  }

  const handleDeletePasskey = async (id: string) => {
    setDeletingPasskeyId(id)
    try {
      const res = await deletePasskey(id)
      if (res.success) {
        setPasskeys((prev) => prev.filter((p) => p.id !== id))
        toast.success(t('account.passkey.deleteSuccess'))
      } else {
        toast.error(res.error || t('account.passkey.deleteFailed'))
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('account.passkey.deleteFailed'))
    } finally {
      setDeletingPasskeyId(null)
    }
  }

  useEffect(() => {
    if (!initialSessions) {
      listUserSessions().then((res) => {
        if (res.success && res.data) {
          setSessions(res.data)
        }
      })
    }
  }, [initialSessions])

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingId(sessionId)
    try {
      const res = await revokeUserSession(sessionId)
      if (res.success) {
        setSessions((prev) => prev.filter((s) => s.id !== sessionId))
        toast.success('Session revoked successfully')
      } else {
        toast.error(res.error || 'Failed to revoke session')
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to revoke session')
    } finally {
      setRevokingId(null)
    }
  }

  const handleRevokeOtherSessions = async () => {
    setRevokingOthers(true)
    try {
      const res = await revokeOtherUserSessions()
      if (res.success) {
        setSessions((prev) => prev.filter((s) => s.isCurrent))
        toast.success(`Revoked ${res.data?.count ?? 0} other sessions`)
      } else {
        toast.error(res.error || 'Failed to revoke sessions')
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to revoke sessions')
    } finally {
      setRevokingOthers(false)
    }
  }

  // A Google-only account gets a password through the reset flow: the link
  // creates the credential account rather than replacing one.
  const handleSendSetPasswordLink = async () => {
    const address = session?.user?.email
    if (!address) return
    setSendingSetPassword(true)
    try {
      const result = await authClient.requestPasswordReset({
        email: address,
        redirectTo: '/auth/reset-password',
      })
      if (result.error) throw new Error(result.error.message)
      toast.success(t('account.setPasswordLinkSent'))
    } catch {
      toast.error(t('account.setPasswordLinkFailed'))
    } finally {
      setSendingSetPassword(false)
    }
  }

  // 2FA state
  const [twoFactorPassword, setTwoFactorPassword] = useState('')
  const [totpURI, setTotpURI] = useState('')
  const [backupCodes, setBackupCodes] = useState<string[]>([])
  const [enabling2FA, setEnabling2FA] = useState(false)
  const [disabling2FA, setDisabling2FA] = useState(false)
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(initialTwoFactorEnabled)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [setupStep, setSetupStep] = useState<'password' | 'qr' | 'verify' | 'backup'>('password')
  const [verifyCode, setVerifyCode] = useState('')
  const [verifying2FA, setVerifying2FA] = useState(false)
  const [copiedBackup, setCopiedBackup] = useState(false)

  // Delete account state
  const handleEnable2FA = async () => {
    if (!twoFactorPassword) {
      toast.error(t('account.enterPasswordError'))
      return
    }
    setEnabling2FA(true)
    try {
      const result = await authClient.twoFactor.enable({ password: twoFactorPassword })
      if (result.error) {
        toast.error(result.error.message || t('account.failedEnable2FA'))
      } else {
        setTotpURI(result.data?.totpURI || '')
        setBackupCodes(result.data?.backupCodes || [])
        setSetupStep('qr')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('account.failedEnable2FA'))
    }
    setEnabling2FA(false)
  }

  const handleDisable2FA = async () => {
    if (!twoFactorPassword) {
      toast.error(t('account.enterPasswordError'))
      return
    }
    setDisabling2FA(true)
    try {
      const result = await authClient.twoFactor.disable({ password: twoFactorPassword })
      if (result.error) {
        toast.error(result.error.message || t('account.failedDisable2FA'))
      } else {
        setTwoFactorEnabled(false)
        setTwoFactorPassword('')
        toast.success(t('account.twoFactorDisabled'))
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('account.failedDisable2FA'))
    }
    setDisabling2FA(false)
  }

  const handleCopyBackupCodes = () => {
    navigator.clipboard.writeText(backupCodes.join('\n'))
    setCopiedBackup(true)
    toast.success(t('account.backupCodesCopied'))
    setTimeout(() => setCopiedBackup(false), 2000)
  }

  const handleVerify2FA = async () => {
    if (!verifyCode.trim()) {
      toast.error(t('account.enterCodeError'))
      return
    }
    setVerifying2FA(true)
    try {
      const result = await authClient.twoFactor.verifyTotp({ code: verifyCode })
      if (result.error) {
        toast.error(result.error.message || t('account.invalidCode'))
      } else {
        setSetupStep('backup')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('account.verificationFailed'))
    }
    setVerifying2FA(false)
  }

  const handleOpenSetupDialog = () => {
    setTwoFactorPassword('')
    setVerifyCode('')
    setSetupStep('password')
    setCopiedBackup(false)
    setDialogOpen(true)
  }

  const handleFinishSetup = () => {
    setTwoFactorEnabled(true)
    setDialogOpen(false)
    setSetupStep('password')
    setTotpURI('')
    setBackupCodes([])
    setTwoFactorPassword('')
    setVerifyCode('')
    toast.success(t('account.twoFactorEnabledSuccess'))
  }

  const handleSendVerificationEmail = async () => {
    if (verificationCooldown > 0) return
    setSendingVerification(true)
    try {
      // The client returns failures rather than throwing them. Only `catch`
      // was checked, so a refused send still announced "sent".
      const result = await authClient.sendVerificationEmail({
        email: session?.user?.email ?? '',
        callbackURL: '/settings/account',
      })
      if (result.error) {
        toast.error(result.error.message || t('account.verificationEmailFailed'))
      } else {
        toast.success(t('account.verificationEmailSent'))
        startVerificationCooldown()
      }
    } catch {
      toast.error(t('account.verificationEmailFailed'))
    }
    setSendingVerification(false)
  }

  const handleUpdateProfile = async () => {
    const trimmed = name.trim()
    if (!trimmed) {
      toast.error(t('account.nameRequired'))
      return
    }
    setSavingProfile(true)
    // `finally`, because the failure branch returns early. The reset used to
    // sit after the try, so any failed save left the button spinning for good
    // (tester report issue 13).
    try {
      const result = await authClient.updateUser({ name: trimmed })
      if (result.error) {
        toast.error(result.error.message || t('account.failedUpdateProfile'))
        return
      }
      toast.success(t('account.profileUpdated'))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('account.failedUpdateProfile'))
    } finally {
      setSavingProfile(false)
    }
  }

  const closeEmailChange = () => {
    setChangingEmail(false)
    setNewEmail('')
    setEmailChangePassword('')
  }

  const handleRequestEmailChange = async () => {
    const address = newEmail.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      toast.error(t('account.invalidNewEmail'))
      return
    }
    if (address === (session?.user?.email ?? '').toLowerCase()) {
      toast.error(t('account.sameEmail'))
      return
    }
    setSendingEmailChange(true)
    try {
      // Always by confirmation link to the new address, after re-entering the
      // current password. The immediate, unconfirmed path is gone.
      const result = await requestEmailChange({
        email: address,
        currentPassword: emailChangePassword || undefined,
      })
      if (!result.success) {
        toast.error(result.error || t('account.failedUpdateEmail'))
        return
      }
      closeEmailChange()
      toast.success(t('account.emailChangeSent'))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('account.failedUpdateEmail'))
    } finally {
      setSendingEmailChange(false)
    }
  }

  // "Forgot your current password?" for someone already signed in: the same
  // reset link the sign-in page sends, to the address on the account.
  const handleSendResetLink = async () => {
    const address = session?.user?.email
    if (!address) return
    setSendingReset(true)
    try {
      const result = await authClient.requestPasswordReset({
        email: address,
        redirectTo: '/auth/reset-password',
      })
      if (result.error) throw new Error(result.error.message)
      toast.success(t('account.resetLinkSent', { email: address }))
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('account.resetLinkFailed'))
    } finally {
      setSendingReset(false)
    }
  }

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      toast.error(t('account.passwordsNoMatch'))
      return
    }
    // Same rule the server enforces for every new password.
    const policyError = passwordPolicyError(newPassword)
    if (policyError) {
      toast.error(tc('errors.passwordComplexity'))
      return
    }
    setSavingPassword(true)
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
      })
      if (result.error) {
        toast.error(result.error.message || t('account.failedChangePassword'))
      } else {
        toast.success(t('account.passwordChanged'))
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('account.failedChangePassword'))
    }
    setSavingPassword(false)
  }

  // const initials = session?.user?.name
  //   ? session.user.name
  //       .split(' ')
  //       .map((n) => n[0])
  //       .join('')
  //       .toUpperCase()
  //       .slice(0, 2)
  //   : '?'

  return (
    <div className="space-y-6">
      {/* Profile Overview */}
      {/* <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              <AvatarFallback className="bg-brand/10 text-xl font-bold text-brand-text">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="text-lg font-semibold">{session?.user?.name}</p>
              <p className="text-sm text-muted-foreground">{session?.user?.email}</p>
            </div>
          </div>
        </CardContent>
      </Card> */}

      {/* Update Name & Profile */}
      <AppCard
        id="account-profile"
        icon={User}
        title={t('account.profileTitle')}
        contentClassName="space-y-4"
      >
        <p className="text-sm text-muted-foreground">{t('account.profileDescription')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="display-name">{t('account.name')}</Label>
            <Input
              id="display-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('account.namePlaceholder')}
              autoComplete="name"
              maxLength={100}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="profile-email">{t('account.emailLabel')}</Label>
            {/* Read-only: changing it is a separate, confirmed step below. */}
            <Input
              id="profile-email"
              type="email"
              value={session?.user?.email ?? ''}
              readOnly
              aria-readonly
              className="bg-muted/50"
            />
            <div className="flex flex-wrap items-center gap-2">
              {emailVerificationRequired &&
                (emailVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success dark:text-success">
                    <BadgeCheck className="h-3 w-3" />
                    {t('account.emailVerified')}
                  </span>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning dark:text-warning">
                      {t('account.emailNotVerified')}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={handleSendVerificationEmail}
                      disabled={sendingVerification || verificationCooldown > 0}
                    >
                      {sendingVerification ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <Mail className="mr-1 h-3 w-3" />
                      )}
                      {verificationCooldown > 0
                        ? t('account.resendCooldown', { seconds: verificationCooldown })
                        : t('account.sendVerificationEmail')}
                    </Button>
                  </>
                ))}
              {!changingEmail && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-7 px-1 text-xs"
                  onClick={() => setChangingEmail(true)}
                >
                  {t('account.changeEmail')}
                </Button>
              )}
            </div>
          </div>
        </div>
        {changingEmail && (
          <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="profile-new-email">{t('account.newEmailLabel')}</Label>
                <Input
                  id="profile-new-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={t('account.emailPlaceholder')}
                  autoComplete="off"
                  autoFocus
                />
              </div>
              {hasPassword && (
                <div className="space-y-2">
                  <Label htmlFor="profile-email-password">{t('account.emailChangePassword')}</Label>
                  <PasswordInput
                    id="profile-email-password"
                    autoComplete="current-password"
                    value={emailChangePassword}
                    onChange={(e) => setEmailChangePassword(e.target.value)}
                  />
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t('account.emailChangeHint')}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={handleRequestEmailChange}
                disabled={sendingEmailChange}
              >
                {sendingEmailChange ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="mr-2 h-4 w-4" />
                )}
                {t('account.sendEmailChangeLink')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={closeEmailChange}
                disabled={sendingEmailChange}
              >
                {tc('buttons.cancel')}
              </Button>
            </div>
          </div>
        )}
        <Separator />
        <div className="flex items-center gap-3">
          <Button onClick={handleUpdateProfile} disabled={savingProfile}>
            {savingProfile ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            {t('account.saveProfile')}
          </Button>
        </div>
      </AppCard>

      {/* Signature */}
      <AppCard id="account-signature" icon={PenLine} title="Signature" contentClassName="space-y-4">
        <p className="text-sm text-muted-foreground">
          Printed on the invoices, quotes and certificates you issue for this workshop. It appears
          where a design has the Signature section switched on.
        </p>

        <input
          ref={signatureFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleSignatureFileSelected}
          aria-label="Upload signature image"
        />

        {signatureData ? (
          <div className="space-y-3">
            <div className="flex items-center justify-center rounded-lg border bg-white p-4 dark:bg-zinc-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signatureData}
                alt="Authorized signature"
                className="max-h-24 w-auto object-contain"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={savingSignature || removingSignature}
                onClick={() => signatureFileInputRef.current?.click()}
              >
                {savingSignature ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" />
                )}
                Replace signature
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={savingSignature || removingSignature}
                onClick={handleRemoveSignature}
              >
                {removingSignature ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="mr-2 h-4 w-4" />
                )}
                Remove signature
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={savingSignature}
              onClick={() => signatureFileInputRef.current?.click()}
            >
              {savingSignature ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-2 h-4 w-4" />
              )}
              Upload signature
            </Button>
          </div>
        )}
      </AppCard>

      {/* Change Password */}
      <AppCard
        icon={KeyRound}
        title={t('account.changePasswordTitle')}
        contentClassName="space-y-4"
      >
        {!hasPassword ? (
          <>
            <p className="text-sm text-muted-foreground">{t('account.googleOnlyPassword')}</p>
            <Separator />
            <Button onClick={handleSendSetPasswordLink} disabled={sendingSetPassword}>
              {sendingSetPassword ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Mail className="mr-2 h-4 w-4" />
              )}
              {t('account.sendSetPasswordLink')}
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {t('account.changePasswordDescription')}
            </p>
            <div className="grid gap-4 sm:grid-cols-1 max-w-sm">
              <div className="space-y-2">
                <Label htmlFor="currentPassword">{t('account.currentPassword')}</Label>
                <PasswordInput
                  id="currentPassword"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">{t('account.newPassword')}</Label>
                <PasswordInput
                  id="newPassword"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">{t('account.confirmNewPassword')}</Label>
                <PasswordInput
                  id="confirmPassword"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>
            <Separator />
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={handleChangePassword} disabled={savingPassword}>
                {savingPassword ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="mr-2 h-4 w-4" />
                )}
                {t('account.changePassword')}
              </Button>
              <span className="text-sm text-muted-foreground">
                {t('account.forgotCurrentPassword')}{' '}
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 text-sm"
                  onClick={handleSendResetLink}
                  disabled={sendingReset}
                >
                  {sendingReset && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                  {t('account.sendResetLink')}
                </Button>
              </span>
            </div>
          </>
        )}
      </AppCard>
      {/* Two-Factor Authentication */}
      <AppCard icon={Shield} title={t('account.twoFactorTitle')} contentClassName="space-y-4">
        {twoFactorEnabled ? (
          <>
            <div className="flex items-center gap-2 rounded-lg bg-success/10 px-4 py-3">
              <Shield className="h-5 w-5 text-success" />
              <span className="text-sm font-medium text-success dark:text-success">
                {t('account.twoFactorEnabled')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">{t('account.twoFactorDisablePrompt')}</p>
            <div className="max-w-sm space-y-2">
              <Label htmlFor="2fa-disable-password">{t('account.password')}</Label>
              <PasswordInput
                id="2fa-disable-password"
                value={twoFactorPassword}
                onChange={(e) => setTwoFactorPassword(e.target.value)}
                placeholder={t('account.enterPassword')}
              />
            </div>
            <Separator />
            <Button variant="destructive" onClick={handleDisable2FA} disabled={disabling2FA}>
              {disabling2FA ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <ShieldOff className="mr-2 h-4 w-4" />
              )}
              {t('account.disable2FA')}
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {hasPassword
                ? t('account.twoFactorEnablePrompt')
                : t('account.twoFactorNeedsPassword')}
            </p>
            <Separator />
            <Button onClick={handleOpenSetupDialog} disabled={!hasPassword}>
              <Shield className="mr-2 h-4 w-4" />
              {t('account.enable2FA')}
            </Button>
          </>
        )}
      </AppCard>

      {/* 2FA Setup Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && setupStep !== 'backup' && setupStep !== 'verify') {
            setDialogOpen(false)
            setSetupStep('password')
            setTwoFactorPassword('')
            setVerifyCode('')
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          {setupStep === 'password' && (
            <>
              <DialogHeader>
                <DialogTitle>{t('account.setupDialogTitle')}</DialogTitle>
                <DialogDescription>{t('account.setupDialogDescription')}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2 py-2">
                <Label htmlFor="2fa-enable-password">{t('account.password')}</Label>
                <PasswordInput
                  id="2fa-enable-password"
                  value={twoFactorPassword}
                  onChange={(e) => setTwoFactorPassword(e.target.value)}
                  placeholder={t('account.enterPassword')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleEnable2FA()
                  }}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleEnable2FA} disabled={enabling2FA}>
                  {enabling2FA && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t('account.continue')}
                </Button>
              </DialogFooter>
            </>
          )}

          {setupStep === 'qr' && (
            <>
              <DialogHeader>
                <DialogTitle>{t('account.scanQRTitle')}</DialogTitle>
                <DialogDescription>{t('account.scanQRDescription')}</DialogDescription>
              </DialogHeader>
              <div className="flex justify-center rounded-lg bg-white p-6">
                <QRCodeSVG value={totpURI} size={200} />
              </div>
              <DialogFooter>
                <Button onClick={() => setSetupStep('verify')} className="w-full">
                  {t('account.continue')}
                </Button>
              </DialogFooter>
            </>
          )}

          {setupStep === 'verify' && (
            <>
              <DialogHeader>
                <DialogTitle>{t('account.verifyCodeTitle')}</DialogTitle>
                <DialogDescription>{t('account.verifyCodeDescription')}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2 py-2">
                <Label htmlFor="2fa-verify-code">{t('account.authCode')}</Label>
                <Input
                  id="2fa-verify-code"
                  type="text"
                  inputMode="numeric"
                  placeholder={t('account.authCodePlaceholder')}
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  autoFocus
                  autoComplete="one-time-code"
                  className="text-center text-lg tracking-widest"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleVerify2FA()
                  }}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSetupStep('qr')}>
                  {t('account.back')}
                </Button>
                <Button onClick={handleVerify2FA} disabled={verifying2FA}>
                  {verifying2FA && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t('account.verify')}
                </Button>
              </DialogFooter>
            </>
          )}

          {setupStep === 'backup' && (
            <>
              <DialogHeader>
                <DialogTitle>{t('account.backupCodesTitle')}</DialogTitle>
                <DialogDescription className="text-warning dark:text-warning">
                  {t('account.backupCodesDescription')}
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-lg border bg-muted/50 p-4">
                <div className="grid grid-cols-2 gap-2 font-mono text-sm">
                  {backupCodes.map((code, i) => (
                    <div key={i} className="rounded bg-background px-3 py-1.5 text-center">
                      {code}
                    </div>
                  ))}
                </div>
              </div>
              <DialogFooter className="flex-col gap-2 sm:flex-col">
                <Button variant="outline" onClick={handleCopyBackupCodes} className="w-full">
                  {copiedBackup ? (
                    <Check className="mr-2 h-4 w-4" />
                  ) : (
                    <Copy className="mr-2 h-4 w-4" />
                  )}
                  {copiedBackup ? t('account.copied') : t('account.copyCodes')}
                </Button>
                <Button onClick={handleFinishSetup} className="w-full">
                  {t('account.savedBackupCodes')}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Active Sessions / Signed-in Devices */}
      <AppCard
        id="account-devices"
        icon={Laptop}
        title="Signed-in Devices"
        contentClassName="space-y-4"
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Devices and browsers that have active sessions on your WRMS Pro account.
            </p>
            {sessions.filter((s) => !s.isCurrent).length > 0 && (
              <Button
                variant="outline"
                size="sm"
                disabled={revokingOthers}
                onClick={handleRevokeOtherSessions}
                className="text-xs shrink-0 text-destructive hover:text-destructive"
              >
                {revokingOthers ? (
                  <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                ) : (
                  <LogOut className="mr-1.5 size-3.5" />
                )}
                Revoke all other sessions
              </Button>
            )}
          </div>

          <div className="divide-y divide-border/40 rounded-xl border border-border/40 bg-card/40 overflow-hidden">
            {sessions.length === 0 ? (
              <div className="p-4 text-center text-sm text-muted-foreground">
                No active sessions found.
              </div>
            ) : (
              sessions.map((s) => {
                const DeviceIcon =
                  s.deviceType === 'mobile'
                    ? Smartphone
                    : s.deviceType === 'tablet'
                      ? Tablet
                      : Laptop
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between p-4 gap-4 transition-colors hover:bg-muted/30"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 rounded-lg bg-muted p-2 text-muted-foreground">
                        <DeviceIcon className="size-4" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-foreground">
                            {s.browser} on {s.os}
                          </span>
                          {s.isCurrent && (
                            <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              This device
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {s.ipAddress ? `IP: ${s.ipAddress}` : 'Unknown IP'} · Last Active:{' '}
                          {new Date(s.updatedAt).toLocaleString()} · Signed In:{' '}
                          {new Date(s.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {!s.isCurrent && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={revokingId === s.id}
                        onClick={() => handleRevokeSession(s.id)}
                        className="text-xs text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                      >
                        {revokingId === s.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          'Revoke'
                        )}
                      </Button>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </AppCard>

      {/* Passkeys */}
      <AppCard
        id="account-passkeys"
        icon={Fingerprint}
        title={t('account.passkey.title')}
        contentClassName="space-y-4"
      >
        <p className="text-sm text-muted-foreground">{t('account.passkey.description')}</p>

        {passkeys.length === 0 ? (
          <div className="rounded-xl border border-border/40 bg-card/40 p-4 text-sm text-muted-foreground">
            {t('account.passkey.noPasskeys')}
          </div>
        ) : (
          <div className="divide-y divide-border/40 rounded-xl border border-border/40 bg-card/40 overflow-hidden">
            {passkeys.map((pk) => (
              <div
                key={pk.id}
                className="flex items-center justify-between gap-4 p-4 hover:bg-muted/30"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-foreground">
                      {pk.name || t('account.passkey.unnamed')}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                      {pk.deviceType === 'multiDevice' || pk.backedUp
                        ? t('account.passkey.multiDevice')
                        : t('account.passkey.singleDevice')}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Added {new Date(pk.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={t('account.passkey.rename')}
                    onClick={() => {
                      setRenamingPasskeyId(pk.id)
                      setRenameValue(pk.name || '')
                    }}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={t('account.passkey.delete')}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                    disabled={deletingPasskeyId === pk.id}
                    onClick={() => handleDeletePasskey(pk.id)}
                  >
                    {deletingPasskeyId === pk.id ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="size-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div>
          <Button
            id="account-register-passkey"
            type="button"
            variant="outline"
            disabled={registeringPasskey}
            onClick={() => {
              setNewPasskeyLabel('')
              setPasskeyNameDialogOpen(true)
            }}
          >
            {registeringPasskey ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Fingerprint className="mr-2 h-4 w-4" />
            )}
            {registeringPasskey ? t('account.passkey.registering') : t('account.passkey.register')}
          </Button>
        </div>
      </AppCard>

      <Dialog open={passkeyNameDialogOpen} onOpenChange={setPasskeyNameDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('account.passkey.register')}</DialogTitle>
            <DialogDescription>{t('account.passkey.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="new-passkey-name">{t('account.passkey.nameLabel')}</Label>
            <Input
              id="new-passkey-name"
              placeholder={t('account.passkey.namePlaceholder')}
              value={newPasskeyLabel}
              onChange={(e) => setNewPasskeyLabel(e.target.value)}
              maxLength={80}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPasskeyNameDialogOpen(false)}
              disabled={registeringPasskey}
            >
              {t('account.passkey.cancel')}
            </Button>
            <Button type="button" onClick={handleRegisterPasskey} disabled={registeringPasskey}>
              {registeringPasskey ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="mr-2 h-4 w-4" />
              )}
              {t('account.passkey.register')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(renamingPasskeyId)}
        onOpenChange={(open) => {
          if (!open) setRenamingPasskeyId(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('account.passkey.rename')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="rename-passkey-input">{t('account.passkey.nameLabel')}</Label>
            <Input
              id="rename-passkey-input"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              maxLength={80}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRenamingPasskeyId(null)}>
              {t('account.passkey.cancel')}
            </Button>
            <Button type="button" onClick={handleRenamePasskey}>
              {t('account.passkey.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Account deletion moved to Settings -> Data, where all destructive
          data operations live together. */}
      <p className="text-sm text-muted-foreground">
        {t('account.deleteAccountMoved')}{' '}
        <Link href="/settings/data" className="underline underline-offset-2 hover:text-foreground">
          {t('account.deleteAccountMovedLink')}
        </Link>
      </p>
    </div>
  )
}

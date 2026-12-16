'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AppCard } from '@/components/app-card'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useGlassModal } from '@/components/glass-modal'
import { useConfirm } from '@/components/confirm-dialog'
import { createOrganization, removeMember } from '@/features/team/Actions/teamActions'
import { sendInvitation } from '@/features/team/Actions/sendInvitation'
import { resendInvitation } from '@/features/team/Actions/resendInvitation'
import { cancelInvitation } from '@/features/team/Actions/cancelInvitation'
import { assignRole } from '@/features/team/Actions/assignRole'
import {
  createBoardOnlyTechnician,
  deactivateBoardOnlyTechnician,
  giveBoardTechnicianAppAccess,
  type StandaloneTechnicianSummary,
} from '@/features/team/Actions/boardOnlyTechnician'
import type { MemberSeats } from '@/features/team/Lib/memberSeats'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

import {
  Copy,
  Crown,
  Loader2,
  Mail,
  Phone,
  Plus,
  RotateCw,
  Shield,
  Smartphone,
  Trash2,
  User,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import { useDateSettings } from '@/components/date-settings-context'
import { formatDate } from '@/lib/format'

interface Member {
  id: string
  role: string
  roleId: string | null
  customRoleName: string | null
  user: { id: string; name: string; email: string }
}

interface Organization {
  id: string
  name: string
  members: Member[]
}

interface PendingInvitation {
  id: string
  email: string
  role: string
  roleId: string | null
  token: string
  customRole: { name: string } | null
  createdAt: Date
  expiresAt: Date
}

interface RoleData {
  id: string
  name: string
  isAdmin: boolean
  permissions: { action: string; subject: string }[]
  memberCount: number
}

const roleIcons: Record<string, React.ReactNode> = {
  owner: <Crown className="h-3 w-3" />,
  admin: <Shield className="h-3 w-3" />,
  member: <User className="h-3 w-3" />,
}

const roleColors: Record<string, string> = {
  owner: 'bg-warning/10 text-warning border-warning/20',
  admin: 'bg-info/10 text-info border-info/20',
  member: 'bg-gray-500/10 text-gray-500 border-gray-500/20',
}

function CreateOrgCard() {
  const t = useTranslations('settings')
  const tErr = useTranslations('common.errors')
  const modal = useGlassModal()
  const [loading, setLoading] = useState(false)
  const [orgName, setOrgName] = useState('')

  const handleCreateOrg = async () => {
    if (!orgName.trim()) return
    setLoading(true)
    const result = await createOrganization({ name: orgName })
    if (result.success) {
      toast.success(t('team.orgCreated'))
    } else {
      modal.open('error', tErr('error'), result.error || t('team.failedCreateOrg'))
    }
    setLoading(false)
  }

  return (
    <AppCard icon={Users} title={t('team.createOrg')} contentClassName="space-y-4">
      <p className="text-sm text-muted-foreground">{t('team.createOrgDescription')}</p>
      <div className="flex items-end gap-3">
        <div className="flex-1 space-y-2">
          <Label>{t('team.orgName')}</Label>
          <Input
            placeholder={t('team.orgNamePlaceholder')}
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
          />
        </div>
        <Button onClick={handleCreateOrg} disabled={loading || !orgName.trim()}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t('team.create')}
        </Button>
      </div>
    </AppCard>
  )
}

function InviteMemberForm({ roles }: { roles: RoleData[] }) {
  const t = useTranslations('settings')
  const tErr = useTranslations('common.errors')
  const tA11y = useTranslations('common.a11y')
  const modal = useGlassModal()
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<string>('member')
  const [inviteRoleId, setInviteRoleId] = useState<string | null>(null)

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    const emailToInvite = inviteEmail.trim()
    if (!emailToInvite) return
    setLoading(true)
    // Always an invitation the person has to accept, whether or not they
    // already have an account. Existing users used to be added on the spot.
    const sendResult = await sendInvitation({
      email: emailToInvite,
      role: inviteRole,
      roleId: inviteRoleId || undefined,
    })
    if (sendResult.success) {
      setInviteEmail('')
      const data = sendResult.data as {
        emailSent?: boolean
        emailError?: string | null
        inviteUrl?: string
      }
      if (data?.emailSent === false && data.inviteUrl) {
        // The invitation exists but its email did not go. Say so, and hand
        // over the link; it is also in Pending Invitations with a copy button.
        navigator.clipboard?.writeText(data.inviteUrl).catch(() => {
          /* clipboard may be unavailable; the link is shown below */
        })
        modal.open(
          'warning',
          t('team.invitationNotEmailedTitle'),
          `${data.emailError ?? ''} ${t('team.invitationNotEmailedDescription', { email: emailToInvite })}\n\n${data.inviteUrl}`
        )
      } else {
        modal.open(
          'success',
          t('team.invitationSentTitle'),
          t('team.invitationSentDescription', { email: emailToInvite })
        )
      }
      router.refresh()
    } else {
      modal.open('error', tErr('error'), sendResult.error || t('team.failedSendInvitation'))
    }
    setLoading(false)
  }

  return (
    <form onSubmit={handleInvite} className="flex items-end gap-3 border-t pt-4">
      <div className="flex-1 space-y-2">
        <Label>{t('team.inviteByEmail')}</Label>
        <Input
          type="email"
          placeholder={t('team.inviteEmailPlaceholder')}
          value={inviteEmail}
          onChange={(e) => setInviteEmail(e.target.value)}
          required
        />
      </div>
      <Select
        value={inviteRoleId ? `custom:${inviteRoleId}` : inviteRole}
        onValueChange={(v) => {
          if (v.startsWith('custom:')) {
            const id = v.replace('custom:', '')
            setInviteRole('member')
            setInviteRoleId(id)
          } else {
            setInviteRole(v)
            setInviteRoleId(null)
          }
        }}
      >
        <SelectTrigger aria-label={tA11y('role')} className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="admin">{t('team.admin')}</SelectItem>
          <SelectItem value="member">{t('team.member')}</SelectItem>
          {roles.length > 0 && (
            <>
              <SelectSeparator />
              {roles.map((r) => (
                <SelectItem key={r.id} value={`custom:${r.id}`}>
                  {r.name}
                </SelectItem>
              ))}
            </>
          )}
        </SelectContent>
      </Select>
      <Button type="submit" disabled={loading || !inviteEmail.trim()}>
        {loading ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Plus className="mr-1 h-4 w-4" />
        )}
        {t('team.invite')}
      </Button>
    </form>
  )
}

export function TeamSettings({
  organization,
  currentRole,
  roles = [],
  pendingInvitations = [],
  seats = null,
  standaloneTechnicians = [],
}: {
  organization: Organization | null
  currentRole: string | null
  roles?: RoleData[]
  pendingInvitations?: PendingInvitation[]
  seats?: MemberSeats | null
  standaloneTechnicians?: StandaloneTechnicianSummary[]
}) {
  const { dateFormat, timezone } = useDateSettings()
  const router = useRouter()
  const t = useTranslations('settings')
  const tErr = useTranslations('common.errors')
  const tPerm = useTranslations('permissions')
  const tA11y = useTranslations('common.a11y')
  const modal = useGlassModal()
  const confirm = useConfirm()
  const [resendingId, setResendingId] = useState<string | null>(null)
  const [boardTechName, setBoardTechName] = useState('')
  const [boardTechPhone, setBoardTechPhone] = useState('')
  const [addingBoardTech, setAddingBoardTech] = useState(false)
  const [appDialogTech, setAppDialogTech] = useState<StandaloneTechnicianSummary | null>(null)
  const [appInviteEmail, setAppInviteEmail] = useState('')
  const [appInvitePhone, setAppInvitePhone] = useState('')
  const [appSendSms, setAppSendSms] = useState(true)
  const [sendingAppInvite, setSendingAppInvite] = useState(false)

  const isOwner = currentRole === 'owner'
  const isAdmin = currentRole === 'owner' || currentRole === 'admin'

  const handleAssignRole = async (memberId: string, value: string) => {
    let role: 'admin' | 'member'
    let roleId: string | null

    if (value === 'admin') {
      role = 'admin'
      roleId = null
    } else if (value === 'member') {
      role = 'member'
      roleId = null
    } else {
      // Custom role ID
      role = 'member'
      roleId = value
    }

    const result = await assignRole({ memberId, role, roleId })
    if (result.success) {
      toast.success(t('team.roleAssigned'))
    } else {
      modal.open('error', tErr('error'), result.error || t('team.failedAssignRole'))
    }
  }

  const handleResendInvitation = async (invitation: PendingInvitation) => {
    setResendingId(invitation.id)
    const result = await resendInvitation({ invitationId: invitation.id }).catch(() => null)
    setResendingId(null)
    if (result?.success && result.data) {
      if (!result.data.emailSent && result.data.inviteUrl) {
        navigator.clipboard?.writeText(result.data.inviteUrl).catch(() => {
          // Clipboard permission may be denied in headless or restricted contexts; fallback link is shown in modal.
        })
        modal.open(
          'warning',
          t('team.invitationNotEmailedTitle'),
          `${result.data.emailError ?? ''} ${t('team.invitationNotEmailedDescription', { email: invitation.email })}\n\n${result.data.inviteUrl}`
        )
      } else {
        toast.success(t('team.invitationResent', { email: invitation.email }))
      }
      router.refresh()
    } else {
      modal.open('error', tErr('error'), result?.error || t('team.failedResendInvitation'))
    }
  }

  const handleAddBoardTechnician = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!boardTechName.trim()) return
    setAddingBoardTech(true)
    const res = await createBoardOnlyTechnician({
      name: boardTechName.trim(),
      phone: boardTechPhone.trim(),
    }).catch(() => null)
    setAddingBoardTech(false)
    if (res?.success) {
      setBoardTechName('')
      setBoardTechPhone('')
      toast.success(t('team.boardOnlyAdded'))
      router.refresh()
    } else {
      modal.open('error', tErr('error'), res?.error || t('team.boardOnlyAddFailed'))
    }
  }

  const openGiveAppDialog = (tech: StandaloneTechnicianSummary) => {
    setAppDialogTech(tech)
    setAppInviteEmail('')
    setAppInvitePhone(tech.phone ?? '')
    setAppSendSms(Boolean(tech.phone))
  }

  const handleGiveAppAccess = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!appDialogTech || !appInviteEmail.trim()) return
    setSendingAppInvite(true)
    const res = await giveBoardTechnicianAppAccess({
      technicianId: appDialogTech.id,
      email: appInviteEmail.trim(),
      phone: appInvitePhone.trim() || undefined,
      sendSmsInvite: appSendSms,
    }).catch(() => null)
    setSendingAppInvite(false)
    if (res?.success && res.data) {
      const targetName = appDialogTech.name
      setAppDialogTech(null)
      if (!res.data.emailSent && res.data.inviteUrl) {
        navigator.clipboard?.writeText(res.data.inviteUrl).catch(() => {
          /* clipboard may be unavailable */
        })
        modal.open(
          'warning',
          t('team.invitationNotEmailedTitle'),
          `${res.data.emailError ?? ''} ${t('team.invitationNotEmailedDescription', { email: res.data.email })}\n\n${res.data.inviteUrl}`
        )
      } else {
        toast.success(t('team.giveAppSent', { name: targetName }))
      }
      router.refresh()
    } else {
      modal.open('error', tErr('error'), res?.error || t('team.giveAppFailed'))
    }
  }

  const handleRemoveBoardTech = async (tech: StandaloneTechnicianSummary) => {
    const ok = await confirm({
      title: t('team.boardOnlyRemoveTitle'),
      description: t('team.boardOnlyRemoveDescription', { name: tech.name }),
      confirmLabel: t('team.removeButton'),
      destructive: true,
    })
    if (!ok) return
    const res = await deactivateBoardOnlyTechnician({ technicianId: tech.id }).catch(() => null)
    if (res?.success) {
      toast.success(t('team.boardOnlyRemoved'))
      router.refresh()
    } else {
      modal.open('error', tErr('error'), res?.error || t('team.boardOnlyRemoveFailed'))
    }
  }

  const handleCancelInvitation = async (invitation: PendingInvitation) => {
    const ok = await confirm({
      title: t('team.cancelInvitation'),
      description: t('team.cancelInvitationDescription', { email: invitation.email }),
      confirmLabel: t('team.cancelInvitation'),
      destructive: true,
    })
    if (!ok) return
    const result = await cancelInvitation({ invitationId: invitation.id })
    if (result.success) {
      toast.success(t('team.invitationCancelled'))
    } else {
      modal.open('error', tErr('error'), result.error || t('team.failedCancelInvitation'))
    }
  }

  const handleRemove = async (member: Member) => {
    const ok = await confirm({
      title: t('team.removeMemberTitle'),
      description: t('team.removeMemberDescription', { name: member.user.name }),
      confirmLabel: t('team.removeButton'),
      destructive: true,
    })
    if (!ok) return
    const result = await removeMember(member.id)
    if (result.success) {
      toast.success(t('team.memberRemoved'))
    } else {
      modal.open('error', tErr('error'), result.error || t('team.failedRemoveMember'))
    }
  }

  if (!organization) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-lg font-semibold">{t('team.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('team.noOrgDescription')}</p>
        </div>

        <CreateOrgCard />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">{t('team.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('team.orgDescription')}</p>
      </div>

      {/* Members Card */}
      <AppCard
        icon={Users}
        title={
          <>
            {organization.name}{' '}
            <Badge variant="outline" className="ml-2 text-xs">
              {' '}
              {organization.members.length !== 1
                ? t('team.memberCountPlural', { count: organization.members.length })
                : t('team.memberCount', { count: organization.members.length })}{' '}
            </Badge>
            {seats && (
              <Badge variant="secondary" className="ml-1.5 text-xs">
                {t('team.seatUsage', { used: seats.used, limit: seats.limit })}
              </Badge>
            )}
          </>
        }
        contentClassName="space-y-4"
      >
        <div className="space-y-2">
          {organization.members.map((member) => (
            <div key={member.id} className="flex items-center gap-3 rounded-lg border p-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-sm font-medium">
                {member.user.name?.charAt(0)?.toUpperCase() || '?'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-sm">{member.user.name}</p>
                <p className="truncate text-xs text-muted-foreground">{member.user.email}</p>
              </div>
              <div className="flex items-center gap-2">
                {isOwner && member.role !== 'owner' ? (
                  <Select
                    value={member.roleId || member.role}
                    onValueChange={(v) => handleAssignRole(member.id, v)}
                  >
                    <SelectTrigger aria-label={tA11y('role')} className="h-8 w-36 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">{t('team.admin')}</SelectItem>
                      <SelectItem value="member">{t('team.member')}</SelectItem>
                      {roles.length > 0 && (
                        <>
                          <SelectSeparator />
                          {roles.map((r) => (
                            <SelectItem key={r.id} value={r.id}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </>
                      )}
                    </SelectContent>
                  </Select>
                ) : (
                  <Badge variant="outline" className={`text-xs ${roleColors[member.role] || ''}`}>
                    {roleIcons[member.role]}
                    <span className="ml-1 capitalize">{member.customRoleName || member.role}</span>
                  </Badge>
                )}
                {isAdmin && member.role !== 'owner' && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive-text"
                    onClick={() => handleRemove(member)}
                    aria-label={t('team.removeMember')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>

        {isAdmin && <InviteMemberForm roles={roles} />}

        {/* On the board only (no login account) */}
        <div className="mt-5 border-t pt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium flex items-center gap-1.5">
                <Wrench className="h-4 w-4 text-muted-foreground" />
                {t('team.boardOnlyTitle')}
              </h3>
              <p className="text-xs text-muted-foreground">{t('team.boardOnlyDescription')}</p>
            </div>
            <Badge variant="outline" className="text-xs">
              {t('team.noAccountBadge')}
            </Badge>
          </div>

          {standaloneTechnicians.length > 0 && (
            <div className="space-y-2">
              {standaloneTechnicians.map((tech) => (
                <div
                  key={tech.id}
                  className="flex flex-wrap items-center gap-3 rounded-lg border p-3"
                >
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white"
                    style={{ backgroundColor: tech.color || '#3b82f6' }}
                  >
                    {tech.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium text-sm">{tech.name}</p>
                      <Badge variant="secondary" className="text-[11px]">
                        {t('team.noAccountBadge')}
                      </Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                      <Phone className="h-3 w-3 shrink-0" />
                      {tech.phone ? tech.phone : t('team.boardOnlyNoPhone')}
                      {tech.pendingInviteEmail && (
                        <span>
                          {' '}
                          &middot; {t('team.pending')} ({tech.pendingInviteEmail})
                        </span>
                      )}
                    </p>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      {!tech.pendingInviteEmail && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openGiveAppDialog(tech)}
                        >
                          <Smartphone className="mr-1.5 h-3.5 w-3.5" />
                          {t('team.giveAppButton')}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive-text"
                        aria-label={t('team.boardOnlyRemoveTitle')}
                        onClick={() => handleRemoveBoardTech(tech)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {isAdmin && (
            <form
              onSubmit={handleAddBoardTechnician}
              className="flex flex-wrap items-end gap-3 pt-1"
            >
              <div className="min-w-[180px] flex-1 space-y-1.5">
                <Label htmlFor="board-tech-name">{t('team.boardOnlyNameLabel')}</Label>
                <Input
                  id="board-tech-name"
                  placeholder={t('team.boardOnlyNamePlaceholder')}
                  value={boardTechName}
                  onChange={(e) => setBoardTechName(e.target.value)}
                  required
                />
              </div>
              <div className="min-w-[160px] flex-1 space-y-1.5">
                <Label htmlFor="board-tech-phone">{t('team.boardOnlyPhoneLabel')}</Label>
                <Input
                  id="board-tech-phone"
                  type="tel"
                  placeholder={t('team.boardOnlyPhonePlaceholder')}
                  value={boardTechPhone}
                  onChange={(e) => setBoardTechPhone(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="outline"
                disabled={addingBoardTech || !boardTechName.trim()}
              >
                {addingBoardTech ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="mr-1 h-4 w-4" />
                )}
                {t('team.boardOnlyAddButton')}
              </Button>
            </form>
          )}
        </div>
      </AppCard>

      <Dialog
        open={Boolean(appDialogTech)}
        onOpenChange={(open) => !open && setAppDialogTech(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('team.giveAppDialogTitle')}</DialogTitle>
            <DialogDescription>
              {appDialogTech
                ? t('team.giveAppDialogDescription', { name: appDialogTech.name })
                : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGiveAppAccess} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="give-app-email">{t('team.inviteByEmail')}</Label>
              <Input
                id="give-app-email"
                type="email"
                placeholder={t('team.inviteEmailPlaceholder')}
                value={appInviteEmail}
                onChange={(e) => setAppInviteEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="give-app-phone">{t('team.boardOnlyPhoneLabel')}</Label>
              <Input
                id="give-app-phone"
                type="tel"
                placeholder={t('team.boardOnlyPhonePlaceholder')}
                value={appInvitePhone}
                onChange={(e) => setAppInvitePhone(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={appSendSms}
                onCheckedChange={(checked) => setAppSendSms(Boolean(checked))}
                disabled={!appInvitePhone.trim()}
              />
              <span>{t('team.giveAppSmsLabel')}</span>
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAppDialogTech(null)}>
                {t('team.cancelInvite')}
              </Button>
              <Button type="submit" disabled={sendingAppInvite || !appInviteEmail.trim()}>
                {sendingAppInvite && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('team.sendInvitation')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Pending Invitations Card */}
      {isAdmin && pendingInvitations.length > 0 && (
        <AppCard
          icon={Mail}
          title={
            <>
              {t('team.pendingInvitations')}{' '}
              <Badge variant="outline" className="ml-2 text-xs">
                {' '}
                {pendingInvitations.length}{' '}
              </Badge>
            </>
          }
        >
          <div className="space-y-2">
            {pendingInvitations.map((invitation) => (
              <div key={invitation.id} className="flex items-center gap-3 rounded-lg border p-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-sm">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-sm">{invitation.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('team.invitedAs', { role: invitation.customRole?.name || invitation.role })}{' '}
                    &middot;{' '}
                    {t('team.expires', {
                      date: formatDate(invitation.expiresAt, dateFormat, timezone),
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className="text-xs bg-warning/10 text-warning border-warning/20"
                  >
                    {t('team.pending')}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground"
                    title={t('team.resendInvitation')}
                    aria-label={t('team.resendInvitation')}
                    disabled={resendingId === invitation.id}
                    onClick={() => handleResendInvitation(invitation)}
                  >
                    {resendingId === invitation.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCw className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground"
                    title={t('team.copyInviteLink')}
                    aria-label={t('team.copyInviteLink')}
                    onClick={() => {
                      const url = `${window.location.origin}/auth/sign-up?invite=${invitation.token}`
                      navigator.clipboard.writeText(url)
                      toast.success(t('team.inviteLinkCopied'))
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive-text"
                    onClick={() => handleCancelInvitation(invitation)}
                    aria-label={t('team.cancelInvite')}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </AppCard>
      )}
    </div>
  )
}

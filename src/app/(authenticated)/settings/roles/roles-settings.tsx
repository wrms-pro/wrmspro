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
import { Checkbox } from '@/components/ui/checkbox'
import { useGlassModal } from '@/components/glass-modal'
import { useConfirm } from '@/components/confirm-dialog'
import { createRole } from '@/features/team/Actions/createRole'
import { createStandardRoles } from '@/features/team/Actions/createStandardRoles'
import { updateRole } from '@/features/team/Actions/updateRole'
import { deleteRole } from '@/features/team/Actions/deleteRole'
import {
  STANDARD_ROLE_PRESETS,
  detectModuleMode,
  permissionsForModuleMode,
  type ModuleMode,
} from '@/features/team/Lib/standardRoles'
import { permissionGroups, PermissionAction } from '@/lib/permissions'
import { Crown, Loader2, Pencil, Plus, Shield, ShieldCheck, Trash2, User } from 'lucide-react'

const ACTION_LABEL_OVERRIDES: Record<string, string> = {
  'tire_hotel:manage': 'manage_storage',
}

function labelKey(subject: string, action: string): string {
  return ACTION_LABEL_OVERRIDES[`${subject}:${action}`] ?? action
}

interface RoleData {
  id: string
  name: string
  isAdmin: boolean
  permissions: { action: string; subject: string }[]
  memberCount: number
}

const roleColors: Record<string, string> = {
  owner: 'bg-warning/10 text-warning border-warning/20',
  admin: 'bg-info/10 text-info border-info/20',
  member: 'bg-gray-500/10 text-gray-500 border-gray-500/20',
}

export function RolesSettings({
  currentRole,
  roles = [],
}: {
  currentRole: string | null
  roles?: RoleData[]
}) {
  const router = useRouter()
  const t = useTranslations('settings')
  const tErr = useTranslations('common.errors')
  const tPerm = useTranslations('permissions')
  const modal = useGlassModal()
  const confirm = useConfirm()
  const [loading, setLoading] = useState(false)

  const [showRoleForm, setShowRoleForm] = useState(false)
  const [editingRole, setEditingRole] = useState<RoleData | null>(null)
  const [roleName, setRoleName] = useState('')
  const [roleIsAdmin, setRoleIsAdmin] = useState(false)
  const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(new Set())

  const isAdmin = currentRole === 'owner' || currentRole === 'admin'
  const missingStandardRoles = STANDARD_ROLE_PRESETS.some(
    (preset) => !roles.some((r) => r.name.toLowerCase() === preset.name.toLowerCase())
  )

  const handleSeedStandardRoles = async () => {
    setLoading(true)
    const result = await createStandardRoles()
    if (result.success) {
      toast.success(t('team.standardRolesCreated'))
      router.refresh()
    } else {
      modal.open('error', tErr('error'), result.error || t('team.failedSaveRole'))
    }
    setLoading(false)
  }

  const setModuleMode = (subject: string, mode: ModuleMode) => {
    setSelectedPermissions((prev) => {
      const next = new Set(prev)
      for (const key of Array.from(next)) {
        if (key.endsWith(`:${subject}`)) {
          next.delete(key)
        }
      }
      for (const key of permissionsForModuleMode(subject, mode)) {
        next.add(key)
      }
      return next
    })
  }

  const togglePermission = (action: string, subject: string) => {
    const key = `${action}:${subject}`
    setSelectedPermissions((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const openRoleForm = (role?: RoleData) => {
    if (role) {
      setEditingRole(role)
      setRoleName(role.name)
      setRoleIsAdmin(role.isAdmin)
      setSelectedPermissions(new Set(role.permissions.map((p) => `${p.action}:${p.subject}`)))
    } else {
      setEditingRole(null)
      setRoleName('')
      setRoleIsAdmin(false)
      setSelectedPermissions(new Set())
    }
    setShowRoleForm(true)
  }

  const closeRoleForm = () => {
    setShowRoleForm(false)
    setEditingRole(null)
    setRoleName('')
    setRoleIsAdmin(false)
    setSelectedPermissions(new Set())
  }

  const handleSaveRole = async () => {
    if (!roleName.trim()) return
    setLoading(true)

    const permissions = Array.from(selectedPermissions).map((key) => {
      const [action, subject] = key.split(':')
      return { action, subject }
    })

    let result
    if (editingRole) {
      result = await updateRole({
        roleId: editingRole.id,
        name: roleName,
        isAdmin: roleIsAdmin,
        permissions,
      })
    } else {
      result = await createRole({ name: roleName, isAdmin: roleIsAdmin, permissions })
    }

    if (result.success) {
      toast.success(editingRole ? t('team.roleUpdated') : t('team.roleCreated'))
      closeRoleForm()
      router.refresh()
    } else {
      modal.open('error', tErr('error'), result.error || t('team.failedSaveRole'))
    }
    setLoading(false)
  }

  const handleDeleteRole = async (role: RoleData) => {
    const ok = await confirm({
      title: t('team.deleteRole'),
      description: t('team.deleteRoleDescription', { name: role.name }),
      confirmLabel: t('team.deleteRole'),
      destructive: true,
    })
    if (!ok) return
    const result = await deleteRole(role.id)
    if (result.success) {
      toast.success(t('team.roleDeleted'))
      router.refresh()
    } else {
      modal.open('error', tErr('error'), result.error || t('team.failedDeleteRole'))
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Roles & Permissions</h2>
        <p className="text-sm text-muted-foreground">
          Manage organizational access roles and granular permissions
        </p>
      </div>

      {isAdmin && (
        <AppCard
          icon={ShieldCheck}
          title={t('team.customRoles')}
          action={
            !showRoleForm && (
              <div className="flex flex-wrap items-center gap-2">
                {missingStandardRoles && (
                  <Button
                    id="roles-create-standard"
                    size="sm"
                    variant="outline"
                    disabled={loading}
                    onClick={handleSeedStandardRoles}
                  >
                    {loading ? (
                      <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="mr-1 h-4 w-4" />
                    )}
                    {t('team.createStandardRoles')}
                  </Button>
                )}
                <Button size="sm" variant="default" onClick={() => openRoleForm()}>
                  <Plus className="mr-1 h-4 w-4" />
                  {t('team.newRole')}
                </Button>
              </div>
            )
          }
          contentClassName="space-y-4"
        >
          {showRoleForm && (
            <div className="space-y-4 rounded-lg border border-brand/20 bg-card p-4 shadow-sm animate-in fade-in zoom-in-95">
              <div className="space-y-2">
                <Label>{t('team.roleName')}</Label>
                <Input
                  placeholder={t('team.roleNamePlaceholder')}
                  value={roleName}
                  onChange={(e) => setRoleName(e.target.value)}
                  className="max-w-md"
                />
              </div>
              <div className="flex items-center gap-2 rounded-md bg-muted/50 p-3">
                <Checkbox
                  id="role-admin"
                  checked={roleIsAdmin}
                  onCheckedChange={(v) => setRoleIsAdmin(v === true)}
                />
                <Label htmlFor="role-admin" className="text-sm font-semibold cursor-pointer">
                  {t('team.fullAdminAccess')}
                </Label>
              </div>
              {!roleIsAdmin && (
                <div className="space-y-3 pt-2">
                  <div className="flex flex-col gap-2">
                    <Label className="text-sm font-medium">{t('team.permissions')}</Label>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const all = new Set<string>()
                          for (const g of permissionGroups) {
                            for (const p of g.permissions) {
                              all.add(`${p.action}:${g.subject}`)
                            }
                          }
                          setSelectedPermissions(all)
                        }}
                      >
                        {t('team.presetAll')}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const keys = new Set<string>()
                          for (const g of permissionGroups) {
                            for (const p of g.permissions) {
                              if (p.action === PermissionAction.READ) {
                                keys.add(`${p.action}:${g.subject}`)
                              }
                            }
                          }
                          setSelectedPermissions(keys)
                        }}
                      >
                        {t('team.presetViewOnly')}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const keys = new Set<string>()
                          for (const g of permissionGroups) {
                            for (const p of g.permissions) {
                              if (
                                p.action === PermissionAction.READ ||
                                p.action === PermissionAction.CREATE ||
                                p.action === PermissionAction.UPDATE
                              ) {
                                keys.add(`${p.action}:${g.subject}`)
                              }
                            }
                          }
                          setSelectedPermissions(keys)
                        }}
                      >
                        {t('team.presetWriteAll')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedPermissions(new Set())}
                      >
                        {t('team.presetNone')}
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {permissionGroups.map((group) => {
                      const moduleMode = detectModuleMode(group.subject, selectedPermissions)
                      return (
                        <div
                          key={group.subject}
                          className="space-y-2 rounded-md border bg-card p-3 shadow-sm hover:border-brand/30 transition-colors"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b pb-1.5">
                            <p className="text-sm font-semibold capitalize text-brand">
                              {tPerm(`subjects.${group.subject}`)}
                            </p>
                            <div
                              className="flex items-center gap-0.5"
                              role="group"
                              aria-label={`${tPerm(`subjects.${group.subject}`)} quick access`}
                            >
                              {(['all', 'view', 'write', 'none'] as const).map((mode) => {
                                const labelKeyMap = {
                                  all: t('team.moduleModeAll'),
                                  view: t('team.moduleModeView'),
                                  write: t('team.moduleModeWrite'),
                                  none: t('team.moduleModeNone'),
                                }
                                const active = moduleMode === mode
                                return (
                                  <button
                                    key={mode}
                                    type="button"
                                    onClick={() => setModuleMode(group.subject, mode)}
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                                      active
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground'
                                    }`}
                                  >
                                    {labelKeyMap[mode]}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                          <div className="space-y-2">
                            {group.permissions.map((perm) => {
                              const key = `${perm.action}:${group.subject}`
                              return (
                                <div key={key} className="flex items-center gap-2">
                                  <Checkbox
                                    id={key}
                                    checked={selectedPermissions.has(key)}
                                    onCheckedChange={() =>
                                      togglePermission(perm.action, group.subject)
                                    }
                                  />
                                  <Label htmlFor={key} className="text-xs cursor-pointer">
                                    {tPerm(`actions.${labelKey(group.subject, perm.action)}`)}
                                  </Label>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
              <div className="flex gap-2 pt-4 border-t">
                <Button
                  onClick={handleSaveRole}
                  disabled={loading || !roleName.trim()}
                  size="sm"
                  className="min-w-24"
                >
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {editingRole ? t('team.updateRole') : t('team.createRole')}
                </Button>
                <Button variant="outline" size="sm" onClick={closeRoleForm}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {roles.length === 0 && !showRoleForm && (
            <div className="flex flex-col items-center justify-center p-8 border rounded-lg border-dashed text-center space-y-3">
              <ShieldCheck className="h-10 w-10 text-muted-foreground/30" />
              <div className="space-y-1">
                <p className="text-sm font-medium">{t('team.noCustomRoles')}</p>
                <p className="text-xs text-muted-foreground">
                  Create a role like "Technician" or "Service Writer" to restrict access.
                </p>
              </div>
            </div>
          )}

          {roles.length > 0 && (
            <div className="grid gap-3 grid-cols-1 md:grid-cols-2">
              {roles.map((role) => (
                <div
                  key={role.id}
                  className="flex flex-col gap-3 rounded-lg border p-4 shadow-sm hover:border-brand/40 transition-colors"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold">{role.name}</p>
                        {role.isAdmin && (
                          <Badge
                            variant="outline"
                            className="text-[10px] uppercase tracking-wider bg-info/10 text-info border-info/20"
                          >
                            {t('team.admin')}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {role.isAdmin
                          ? t('team.fullAccess')
                          : role.permissions.length !== 1
                            ? t('team.permissionCountPlural', { count: role.permissions.length })
                            : t('team.permissionCount', { count: role.permissions.length })}
                        {' · '}
                        {role.memberCount !== 1
                          ? t('team.memberCountPlural', { count: role.memberCount })
                          : t('team.memberCount', { count: role.memberCount })}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 -mr-2 -mt-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        onClick={() => openRoleForm(role)}
                        aria-label={t('team.editRole')}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive-text"
                        onClick={() => handleDeleteRole(role)}
                        aria-label={t('team.deleteRole')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </AppCard>
      )}

      <AppCard title={t('team.builtInRoles')} description="Standard roles provided out of the box.">
        <div className="space-y-4 text-sm">
          <div className="flex items-center gap-4 border-b pb-4 last:border-0 last:pb-0">
            <Badge variant="outline" className={`w-24 justify-center ${roleColors.owner}`}>
              <Crown className="mr-1.5 h-3.5 w-3.5" /> {t('team.ownerLabel')}
            </Badge>
            <span className="text-muted-foreground leading-snug">{t('team.ownerDescription')}</span>
          </div>
          <div className="flex items-center gap-4 border-b pb-4 last:border-0 last:pb-0">
            <Badge variant="outline" className={`w-24 justify-center ${roleColors.admin}`}>
              <Shield className="mr-1.5 h-3.5 w-3.5" /> {t('team.adminLabel')}
            </Badge>
            <span className="text-muted-foreground leading-snug">{t('team.adminDescription')}</span>
          </div>
          <div className="flex items-center gap-4 border-b pb-4 last:border-0 last:pb-0">
            <Badge variant="outline" className={`w-24 justify-center ${roleColors.member}`}>
              <User className="mr-1.5 h-3.5 w-3.5" /> {t('team.noRole')}
            </Badge>
            <span className="text-muted-foreground leading-snug">
              {t('team.noRoleDescription')}
            </span>
          </div>
        </div>
      </AppCard>
    </div>
  )
}

'use client'

import { useTableKeyboardNav } from '@/hooks/use-table-keyboard-nav'
import { TableActionsHead } from '@/components/table-actions-head'
import { interactiveRow } from '@/lib/interactive-row'
import { useDebouncedSearch } from '@/hooks/use-debounced-search'

import { useState, useCallback, useTransition } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useConfirm } from '@/components/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { DataTablePagination } from '@/components/data-table-pagination'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BadgeCheck,
  Loader2,
  MoreHorizontal,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from 'lucide-react'
import { useFormatDate } from '@/lib/use-format-date'
import { toggleSuperAdmin } from '../Actions/toggleSuperAdmin'
import { deleteUser } from '../Actions/deleteUser'
import { assignRoleByEmail } from '../Actions/assignRoleByEmail'

type UserRow = {
  id: string
  name: string
  email: string
  isSuperAdmin: boolean
  emailVerified: boolean
  createdAt: string
  lastSeen: string | null
  organizationCount: number
}

function OnlineDot({ lastSeen }: { lastSeen: string | null }) {
  if (!lastSeen) return null
  const isOnline = Date.now() - new Date(lastSeen).getTime() < 5 * 60 * 1000
  if (!isOnline) return null
  return (
    <span className="relative flex h-2 w-2" title="Online">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
    </span>
  )
}

type PaginatedData = {
  users: UserRow[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export function AdminUsers({
  data,
  search,
  sortBy,
  sortOrder,
}: {
  data: PaginatedData
  search: string
  sortBy: string
  sortOrder: 'asc' | 'desc'
}) {
  const t = useTranslations('admin')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const confirm = useConfirm()
  const { formatDate, formatDateTime } = useFormatDate()
  const [isPending, startTransition] = useTransition()
  const tableNav = useTableKeyboardNav()
  const [assignDialogOpen, setAssignDialogOpen] = useState(false)
  const [assignEmail, setAssignEmail] = useState('')
  const [assignRoleChoice, setAssignRoleChoice] = useState<'super_admin' | 'admin' | 'blogger'>(
    'admin'
  )
  const [assigning, setAssigning] = useState(false)

  const handleAssignRoleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!assignEmail.trim()) return
    setAssigning(true)
    const res = await assignRoleByEmail({
      email: assignEmail.trim(),
      role: assignRoleChoice,
    })
    setAssigning(false)
    if (res.success) {
      toast.success(res.message || 'Role assigned successfully')
      setAssignDialogOpen(false)
      setAssignEmail('')
      router.refresh()
    } else {
      toast.error(res.error || 'Failed to assign role')
    }
  }

  const navigate = useCallback(
    (params: Record<string, string | number | undefined>) => {
      const newParams = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === '') {
          newParams.delete(key)
        } else {
          newParams.set(key, String(value))
        }
      }
      if (!('page' in params) && 'search' in params) {
        newParams.delete('page')
      }
      startTransition(() => {
        router.push(`${pathname}?${newParams.toString()}`)
      })
    },
    [router, pathname, searchParams]
  )

  // Live search: filters as you type, no Enter required. Submitting the
  // form (Enter) commits immediately, bypassing the debounce.
  const {
    value: searchInput,
    setValue: setSearchInput,
    commitNow: handleSearch,
  } = useDebouncedSearch(search, (term) => navigate({ search: term }))

  const handleSort = useCallback(
    (column: string) => {
      const newOrder = sortBy === column && sortOrder === 'asc' ? 'desc' : 'asc'
      navigate({ sortBy: column, sortOrder: newOrder, page: undefined })
    },
    [navigate, sortBy, sortOrder]
  )

  const SortIcon = ({ column }: { column: string }) => {
    if (sortBy !== column) return <ArrowUpDown className="ml-1 h-3 w-3 opacity-50" />
    return sortOrder === 'asc' ? (
      <ArrowUp className="ml-1 h-3 w-3" />
    ) : (
      <ArrowDown className="ml-1 h-3 w-3" />
    )
  }

  const handleToggleSuperAdmin = async (user: UserRow) => {
    const action = user.isSuperAdmin ? 'demote' : 'promote'
    const confirmed = await confirm({
      title: action === 'promote' ? t('users.promoteTitle') : t('users.demoteTitle'),
      description:
        action === 'promote'
          ? t('users.promoteConfirm', { name: user.name })
          : t('users.demoteConfirm', { name: user.name }),
      confirmLabel: action === 'promote' ? t('users.promote') : t('users.demote'),
      destructive: action === 'demote',
    })

    if (!confirmed) return

    startTransition(async () => {
      const result = await toggleSuperAdmin({
        userId: user.id,
        isSuperAdmin: !user.isSuperAdmin,
      })

      if (result.success) {
        toast.success(action === 'promote' ? t('users.promotedSuccess') : t('users.demotedSuccess'))
        router.refresh()
      } else {
        toast.error(result.error ?? t('users.failedUpdate'))
      }
    })
  }

  const handleDeleteUser = async (user: UserRow) => {
    const confirmed = await confirm({
      title: t('users.deleteTitle'),
      description: t('users.deleteConfirm', { name: user.name, email: user.email }),
      confirmLabel: t('users.delete'),
      destructive: true,
    })

    if (!confirmed) return

    startTransition(async () => {
      const result = await deleteUser({ userId: user.id })
      if (result.success) {
        toast.success(t('users.deletedSuccess'))
        router.refresh()
      } else {
        toast.error(result.error ?? t('users.failedDelete'))
      }
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-1">
          <form onSubmit={handleSearch} className="relative flex-1 sm:max-w-sm">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t('users.searchPlaceholder')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-9 pl-9"
              {...tableNav.searchInputProps}
            />
          </form>
          {isPending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>

        <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline" className="gap-1.5 shrink-0">
              <ShieldCheck className="h-4 w-4" />
              Invite / Assign Role
            </Button>
          </DialogTrigger>
          <DialogContent>
            <form onSubmit={handleAssignRoleSubmit} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Invite User / Assign Role</DialogTitle>
                <DialogDescription>
                  Invite a user or assign permissions by email. Choose Super Admin, Admin, or
                  Blogger.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="assign-email">User Email</Label>
                  <Input
                    id="assign-email"
                    type="email"
                    placeholder="user@example.com"
                    value={assignEmail}
                    onChange={(e) => setAssignEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="assign-role">Role</Label>
                  <Select
                    value={assignRoleChoice}
                    onValueChange={(v) =>
                      setAssignRoleChoice(v as 'super_admin' | 'admin' | 'blogger')
                    }
                  >
                    <SelectTrigger id="assign-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="super_admin">
                        Super Admin — Full access (Billing, Settings, Team, Blog, Workshop Ops)
                      </SelectItem>
                      <SelectItem value="admin">
                        Admin — Workshop Ops &amp; Blog Management
                      </SelectItem>
                      <SelectItem value="blogger">
                        Blogger — Strictly Blog access only (403 on other routes)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setAssignDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={assigning || !assignEmail.trim()}>
                  {assigning && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  Assign Role
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Card list (phones + small tablets) */}
      <div className="space-y-2 md:hidden">
        {data.users.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            {search ? t('users.noResults') : t('users.noUsers')}
          </div>
        ) : (
          data.users.map((user) => (
            <div key={user.id} className="flex items-start gap-2 rounded-lg border bg-card p-3">
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => router.push(`/admin/users/${user.id}`)}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 flex-1 truncate font-medium">{user.name}</span>
                  {user.isSuperAdmin ? (
                    <Badge variant="default" className="shrink-0 gap-1">
                      <ShieldCheck className="h-3 w-3" />
                      {t('users.superAdmin')}
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="shrink-0">
                      {t('users.user')}
                    </Badge>
                  )}
                </div>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="truncate">{user.email}</span>
                  {user.emailVerified && (
                    <span title={t('users.emailVerified')}>
                      <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-info" />
                    </span>
                  )}
                </span>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {t('users.orgs')}: {user.organizationCount}
                  </span>
                  <span>{formatDate(user.createdAt)}</span>
                  {user.lastSeen &&
                  Date.now() - new Date(user.lastSeen).getTime() < 5 * 60 * 1000 ? (
                    <span className="flex items-center gap-1.5">
                      <OnlineDot lastSeen={user.lastSeen} />
                      <span className="text-success dark:text-success">{t('users.online')}</span>
                    </span>
                  ) : (
                    user.lastSeen && <span>{formatDateTime(user.lastSeen)}</span>
                  )}
                </div>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="-mr-1 h-9 w-9 shrink-0"
                    disabled={isPending}
                    aria-label={t('common.openMenu')}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => handleToggleSuperAdmin(user)}>
                    {user.isSuperAdmin ? (
                      <>
                        <ShieldOff className="mr-2 h-4 w-4" />
                        {t('users.demoteFromSuperAdmin')}
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="mr-2 h-4 w-4" />
                        {t('users.promoteToSuperAdmin')}
                      </>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handleDeleteUser(user)}
                    className="text-destructive-text focus:text-destructive-text"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    {t('users.deleteUser')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))
        )}
      </div>

      {/* Table (md and up) */}
      <div className="hidden rounded-lg border md:block" {...tableNav.containerProps}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort('name')}
                >
                  {t('users.name')}
                  <SortIcon column="name" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort('email')}
                >
                  {t('users.email')}
                  <SortIcon column="email" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort('isSuperAdmin')}
                >
                  {t('users.role')}
                  <SortIcon column="isSuperAdmin" />
                </button>
              </TableHead>
              <TableHead className="text-center">{t('users.orgs')}</TableHead>
              <TableHead>
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort('createdAt')}
                >
                  {t('users.created')}
                  <SortIcon column="createdAt" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort('lastSeen')}
                >
                  {t('users.lastSeen')}
                  <SortIcon column="lastSeen" />
                </button>
              </TableHead>
              <TableActionsHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                  {search ? t('users.noResults') : t('users.noUsers')}
                </TableCell>
              </TableRow>
            ) : (
              data.users.map((user) => (
                <TableRow
                  key={user.id}
                  className="cursor-pointer"
                  {...interactiveRow(() => router.push(`/admin/users/${user.id}`))}
                >
                  <TableCell className="font-medium">{user.name}</TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5">
                      {user.email}
                      {user.emailVerified && (
                        <span title={t('users.emailVerified')}>
                          <BadgeCheck className="h-4 w-4 text-info" />
                        </span>
                      )}
                    </span>
                  </TableCell>
                  <TableCell>
                    {user.isSuperAdmin ? (
                      <Badge variant="default" className="gap-1">
                        <ShieldCheck className="h-3 w-3" />
                        {t('users.superAdmin')}
                      </Badge>
                    ) : (
                      <Badge variant="secondary">{t('users.user')}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-center">{user.organizationCount}</TableCell>
                  <TableCell>{formatDate(user.createdAt)}</TableCell>
                  <TableCell>
                    {user.lastSeen &&
                    Date.now() - new Date(user.lastSeen).getTime() < 5 * 60 * 1000 ? (
                      <span className="flex items-center gap-1.5">
                        <OnlineDot lastSeen={user.lastSeen} />
                        <span className="text-sm text-success dark:text-success">
                          {t('users.online')}
                        </span>
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        {user.lastSeen ? formatDateTime(user.lastSeen) : '—'}
                      </span>
                    )}
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          disabled={isPending}
                          aria-label={t('common.openMenu')}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleToggleSuperAdmin(user)}>
                          {user.isSuperAdmin ? (
                            <>
                              <ShieldOff className="mr-2 h-4 w-4" />
                              {t('users.demoteFromSuperAdmin')}
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="mr-2 h-4 w-4" />
                              {t('users.promoteToSuperAdmin')}
                            </>
                          )}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleDeleteUser(user)}
                          className="text-destructive-text focus:text-destructive-text"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          {t('users.deleteUser')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <DataTablePagination
        total={data.total}
        page={data.page}
        pageSize={data.pageSize}
        totalPages={data.totalPages}
        onNavigate={navigate}
      />
    </div>
  )
}

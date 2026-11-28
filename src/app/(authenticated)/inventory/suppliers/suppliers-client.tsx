'use client'

import { useCallback, useState, useTransition } from 'react'
import { TableActionsHead } from '@/components/table-actions-head'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Archive, ArchiveRestore, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { DataTablePagination } from '@/components/data-table-pagination'
import { useConfirm } from '@/components/confirm-dialog'
import { useDebouncedSearch } from '@/hooks/use-debounced-search'
import {
  archiveSupplier,
  createSupplier,
  deleteSupplier,
  updateSupplier,
} from '@/features/inventory/Actions/supplierActions'

export type SupplierRow = {
  id: string
  name: string
  contactName: string | null
  phone: string | null
  email: string | null
  website: string | null
  address: string | null
  notes: string | null
  isArchived: boolean
  partCount: number
  orderCount: number
}

type FormState = {
  id?: string
  name: string
  contactName: string
  phone: string
  email: string
  website: string
  address: string
  notes: string
}

const EMPTY: FormState = {
  name: '',
  contactName: '',
  phone: '',
  email: '',
  website: '',
  address: '',
  notes: '',
}

function toForm(row: SupplierRow): FormState {
  return {
    id: row.id,
    name: row.name,
    contactName: row.contactName ?? '',
    phone: row.phone ?? '',
    email: row.email ?? '',
    website: row.website ?? '',
    address: row.address ?? '',
    notes: row.notes ?? '',
  }
}

export function SuppliersClient({
  suppliers,
  total,
  page,
  pageSize,
  search,
  includeArchived,
}: {
  suppliers: SupplierRow[]
  total: number
  page: number
  pageSize: number
  search: string
  includeArchived: boolean
}) {
  const t = useTranslations('inventory.suppliers')
  const tButtons = useTranslations('common.buttons')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const confirm = useConfirm()
  const [pending, startTransition] = useTransition()

  const [form, setForm] = useState<FormState | null>(null)
  const [saving, setSaving] = useState(false)

  const navigate = useCallback(
    (next: Record<string, string | number | undefined>) => {
      const params = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(next)) {
        if (value === undefined || value === '') params.delete(key)
        else params.set(key, String(value))
      }
      startTransition(() => router.push(`${pathname}?${params.toString()}`))
    },
    [pathname, router, searchParams]
  )

  const { value: searchValue, setValue: setSearchValue } = useDebouncedSearch(search, (term) =>
    navigate({ search: term, page: undefined })
  )

  async function save() {
    if (!form) return
    setSaving(true)
    try {
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        name: form.name.trim(),
        contactName: form.contactName.trim() || undefined,
        phone: form.phone.trim() || undefined,
        email: form.email.trim(),
        website: form.website.trim(),
        address: form.address.trim() || undefined,
        notes: form.notes.trim() || undefined,
      }
      const result = form.id ? await updateSupplier(payload) : await createSupplier(payload)
      if (!result.success) {
        toast.error(result.error || t('saveFailed'))
        return
      }
      toast.success(form.id ? t('updated') : t('created'))
      setForm(null)
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  async function onArchive(row: SupplierRow) {
    const result = await archiveSupplier(row.id)
    if (!result.success) {
      toast.error(result.error || t('saveFailed'))
      return
    }
    toast.success(row.isArchived ? t('restored') : t('archived'))
    router.refresh()
  }

  async function onDelete(row: SupplierRow) {
    // Deleting is refused server-side while parts or orders still reference the
    // supplier, so say that here rather than letting the refusal look like a bug.
    const ok = await confirm({
      title: t('deleteTitle'),
      description: t('deleteBody', { name: row.name }),
      confirmLabel: tButtons('delete'),
      destructive: true,
    })
    if (!ok) return
    const result = await deleteSupplier(row.id)
    if (!result.success) {
      toast.error(result.error || t('deleteFailed'))
      return
    }
    toast.success(t('deleted'))
    router.refresh()
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          placeholder={t('searchPlaceholder')}
          className="max-w-sm"
        />
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox
            checked={includeArchived}
            onCheckedChange={(checked) =>
              navigate({ archived: checked ? '1' : undefined, page: undefined })
            }
          />
          {t('showArchived')}
        </label>
        <Button className="ml-auto" onClick={() => setForm({ ...EMPTY })}>
          <Plus className="mr-2 h-4 w-4" />
          {t('add')}
        </Button>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('contact')}</TableHead>
              <TableHead>{t('phone')}</TableHead>
              <TableHead>{t('email')}</TableHead>
              <TableHead className="text-right">{t('parts')}</TableHead>
              <TableHead className="text-right">{t('orders')}</TableHead>
              <TableActionsHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {suppliers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                  {search ? t('noMatches') : t('empty')}
                </TableCell>
              </TableRow>
            ) : (
              suppliers.map((row) => (
                <TableRow key={row.id} data-archived={row.isArchived || undefined}>
                  <TableCell className="font-medium">
                    <span className={row.isArchived ? 'text-muted-foreground' : undefined}>
                      {row.name}
                    </span>
                    {row.isArchived && (
                      <Badge variant="outline" className="ml-2">
                        {t('archivedBadge')}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{row.contactName || '—'}</TableCell>
                  <TableCell>{row.phone || '—'}</TableCell>
                  <TableCell>{row.email || '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.partCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.orderCount}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={t('rowActions')}>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setForm(toForm(row))}>
                          <Pencil className="mr-2 h-4 w-4" />
                          {tButtons('edit')}
                        </DropdownMenuItem>
                        {/* Stock under this supplier: opens the part form on
                            the inventory page with the supplier chosen. */}
                        <DropdownMenuItem
                          onSelect={() =>
                            router.push(
                              `/inventory?create=true&supplier=${encodeURIComponent(row.id)}`
                            )
                          }
                        >
                          <Plus className="mr-2 h-4 w-4" />
                          {t('addPart')}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onArchive(row)}>
                          {row.isArchived ? (
                            <ArchiveRestore className="mr-2 h-4 w-4" />
                          ) : (
                            <Archive className="mr-2 h-4 w-4" />
                          )}
                          {row.isArchived ? t('restore') : t('archive')}
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onSelect={() => onDelete(row)}>
                          <Trash2 className="mr-2 h-4 w-4" />
                          {tButtons('delete')}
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
        total={total}
        page={page}
        pageSize={pageSize}
        totalPages={totalPages}
        onNavigate={navigate}
      />

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.id ? t('editTitle') : t('addTitle')}</DialogTitle>
            <DialogDescription>{t('formHint')}</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="supplier-name">{t('name')}</Label>
                <Input
                  id="supplier-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  autoFocus
                />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="supplier-contact">{t('contact')}</Label>
                  <Input
                    id="supplier-contact"
                    value={form.contactName}
                    onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="supplier-phone">{t('phone')}</Label>
                  <Input
                    id="supplier-phone"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="supplier-email">{t('email')}</Label>
                  <Input
                    id="supplier-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="supplier-website">{t('website')}</Label>
                  <Input
                    id="supplier-website"
                    value={form.website}
                    onChange={(e) => setForm({ ...form, website: e.target.value })}
                    placeholder="www.example.com"
                    inputMode="url"
                  />
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="supplier-address">{t('address')}</Label>
                <Textarea
                  id="supplier-address"
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="supplier-notes">{t('notes')}</Label>
                <Textarea
                  id="supplier-notes"
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>
              {tButtons('cancel')}
            </Button>
            <Button onClick={save} disabled={saving || !form?.name.trim()}>
              {saving ? t('saving') : tButtons('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {pending && <span className="sr-only">{t('loading')}</span>}
    </>
  )
}

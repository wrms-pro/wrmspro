'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { toDateInputValue } from '@/lib/format'
import {
  Plus,
  Search,
  AlertTriangle,
  MoreVertical,
  Pencil,
  Trash2,
  Loader2,
  ShieldAlert,
} from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { createEquipment, updateEquipment, deleteEquipment } from '../Actions/equipmentActions'
import type { EquipmentStatus } from '../Schema/equipmentSchema'

export interface EquipmentItem {
  id: string
  name: string
  serialNumber: string | null
  modelNumber: string | null
  manufacturer: string | null
  status: string
  serviceDueAt: Date | string | null
  lastServicedAt: Date | string | null
  notes: string | null
  createdAt: Date | string
  updatedAt: Date | string
}

export function EquipmentList({ initialEquipment }: { initialEquipment: EquipmentItem[] }) {
  const router = useRouter()
  const [equipment, setEquipment] = useState<EquipmentItem[]>(initialEquipment)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [isPending, startTransition] = useTransition()

  // Modal state
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<EquipmentItem | null>(null)
  const [formData, setFormData] = useState({
    name: '',
    serialNumber: '',
    modelNumber: '',
    manufacturer: '',
    status: 'active' as EquipmentStatus,
    serviceDueAt: '',
    lastServicedAt: '',
    notes: '',
  })
  const [saving, setSaving] = useState(false)

  const openCreateDialog = () => {
    setEditingItem(null)
    setFormData({
      name: '',
      serialNumber: '',
      modelNumber: '',
      manufacturer: '',
      status: 'active',
      serviceDueAt: '',
      lastServicedAt: '',
      notes: '',
    })
    setDialogOpen(true)
  }

  const openEditDialog = (item: EquipmentItem) => {
    setEditingItem(item)
    setFormData({
      name: item.name,
      serialNumber: item.serialNumber || '',
      modelNumber: item.modelNumber || '',
      manufacturer: item.manufacturer || '',
      status: item.status as EquipmentStatus,
      serviceDueAt: item.serviceDueAt ? toDateInputValue(item.serviceDueAt) : '',
      lastServicedAt: item.lastServicedAt ? toDateInputValue(item.lastServicedAt) : '',
      notes: item.notes || '',
    })
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.name.trim()) {
      toast.error('Equipment name is required')
      return
    }

    setSaving(true)
    try {
      if (editingItem) {
        await updateEquipment({
          id: editingItem.id,
          name: formData.name,
          serialNumber: formData.serialNumber || null,
          modelNumber: formData.modelNumber || null,
          manufacturer: formData.manufacturer || null,
          status: formData.status,
          serviceDueAt: formData.serviceDueAt
            ? new Date(formData.serviceDueAt).toISOString()
            : null,
          lastServicedAt: formData.lastServicedAt
            ? new Date(formData.lastServicedAt).toISOString()
            : null,
          notes: formData.notes || null,
        })
        toast.success('Equipment updated')
      } else {
        await createEquipment({
          name: formData.name,
          serialNumber: formData.serialNumber || null,
          modelNumber: formData.modelNumber || null,
          manufacturer: formData.manufacturer || null,
          status: formData.status,
          serviceDueAt: formData.serviceDueAt
            ? new Date(formData.serviceDueAt).toISOString()
            : null,
          lastServicedAt: formData.lastServicedAt
            ? new Date(formData.lastServicedAt).toISOString()
            : null,
          notes: formData.notes || null,
        })
        toast.success('Equipment registered')
      }

      setDialogOpen(false)
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save equipment')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (item: EquipmentItem) => {
    if (!confirm(`Are you sure you want to remove "${item.name}" from the equipment register?`)) {
      return
    }

    try {
      await deleteEquipment(item.id)
      toast.success('Equipment removed')
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete equipment')
    }
  }

  const now = new Date()
  const isOverdue = (date: Date | string | null) => {
    if (!date) return false
    return new Date(date) < now
  }

  const filtered = equipment.filter((item) => {
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter
    const q = search.toLowerCase().trim()
    const matchesSearch =
      !q ||
      item.name.toLowerCase().includes(q) ||
      (item.serialNumber && item.serialNumber.toLowerCase().includes(q)) ||
      (item.manufacturer && item.manufacturer.toLowerCase().includes(q))
    return matchesStatus && matchesSearch
  })

  const overdueCount = equipment.filter(
    (e) => e.status !== 'retired' && isOverdue(e.serviceDueAt)
  ).length

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Equipment Register</h1>
          <p className="text-muted-foreground">
            Manage workshop machinery, hoists, diagnostic tools, and calibration schedules.
          </p>
        </div>
        <Button onClick={openCreateDialog} className="gap-2">
          <Plus className="h-4 w-4" /> Add Equipment
        </Button>
      </div>

      {overdueCount > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 p-4 rounded-lg flex items-center gap-3 text-amber-700 dark:text-amber-400">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <div className="text-sm">
            <span className="font-semibold">
              {overdueCount} piece{overdueCount > 1 ? 's' : ''} of equipment
            </span>{' '}
            are overdue for routine maintenance or calibration inspection.
          </div>
        </div>
      )}

      {/* Filters and search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search equipment or serial number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[160px]" aria-label="Filter by status">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="maintenance">Maintenance</SelectItem>
              <SelectItem value="retired">Retired</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name / Model</TableHead>
              <TableHead>Serial Number</TableHead>
              <TableHead>Manufacturer</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Service / Calibration Due</TableHead>
              <TableHead>Last Serviced</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                  No workshop equipment registered yet.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((item) => {
                const overdue = item.status !== 'retired' && isOverdue(item.serviceDueAt)

                return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">
                      <div>{item.name}</div>
                      {item.modelNumber && (
                        <div className="text-xs text-muted-foreground font-mono">
                          {item.modelNumber}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{item.serialNumber || '—'}</TableCell>
                    <TableCell>{item.manufacturer || '—'}</TableCell>
                    <TableCell>
                      {item.status === 'active' && (
                        <Badge className="bg-emerald-600 text-white">Active</Badge>
                      )}
                      {item.status === 'maintenance' && (
                        <Badge className="bg-amber-600 text-white">In Maintenance</Badge>
                      )}
                      {item.status === 'retired' && <Badge variant="secondary">Retired</Badge>}
                    </TableCell>
                    <TableCell>
                      {item.serviceDueAt ? (
                        <div
                          className={`flex items-center gap-1.5 text-xs font-medium ${overdue ? 'text-red-600 dark:text-red-400 font-bold' : ''}`}
                        >
                          {overdue && <AlertTriangle className="h-3.5 w-3.5" />}
                          {new Date(item.serviceDueAt).toLocaleDateString('en-AU')}
                          {overdue && ' (Overdue)'}
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {item.lastServicedAt
                        ? new Date(item.lastServicedAt).toLocaleDateString('en-AU')
                        : '—'}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            aria-label="Equipment actions"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEditDialog(item)} className="gap-2">
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleDelete(item)}
                            className="gap-2 text-destructive focus:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <form onSubmit={handleSave}>
            <DialogHeader>
              <DialogTitle>{editingItem ? 'Edit Equipment' : 'Add Workshop Equipment'}</DialogTitle>
              <DialogDescription>
                Record equipment specifications, serial numbers, and scheduled inspection dates.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
              <div className="space-y-1.5">
                <Label htmlFor="eq-name">Equipment Name *</Label>
                <Input
                  id="eq-name"
                  placeholder="e.g. 2-Post Vehicle Hoist 4T"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eq-serial">Serial Number</Label>
                  <Input
                    id="eq-serial"
                    placeholder="e.g. SN-89234"
                    value={formData.serialNumber}
                    onChange={(e) => setFormData({ ...formData, serialNumber: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-model">Model Number</Label>
                  <Input
                    id="eq-model"
                    placeholder="e.g. SPOA10"
                    value={formData.modelNumber}
                    onChange={(e) => setFormData({ ...formData, modelNumber: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eq-manuf">Manufacturer</Label>
                  <Input
                    id="eq-manuf"
                    placeholder="e.g. Rotary Lift"
                    value={formData.manufacturer}
                    onChange={(e) => setFormData({ ...formData, manufacturer: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-status">Operational Status</Label>
                  <Select
                    value={formData.status}
                    onValueChange={(val: EquipmentStatus) =>
                      setFormData({ ...formData, status: val })
                    }
                  >
                    <SelectTrigger id="eq-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="maintenance">Maintenance</SelectItem>
                      <SelectItem value="retired">Retired</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eq-due">Calibration / Service Due</Label>
                  <Input
                    id="eq-due"
                    type="date"
                    value={formData.serviceDueAt}
                    onChange={(e) => setFormData({ ...formData, serviceDueAt: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-last">Last Serviced Date</Label>
                  <Input
                    id="eq-last"
                    type="date"
                    value={formData.lastServicedAt}
                    onChange={(e) => setFormData({ ...formData, lastServicedAt: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="eq-notes">Notes / Maintenance Log</Label>
                <Textarea
                  id="eq-notes"
                  placeholder="Service history, supplier contact, calibration certificate number..."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  rows={3}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editingItem ? 'Save Changes' : 'Register Equipment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

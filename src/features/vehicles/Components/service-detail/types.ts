import type { TireSetBannerData } from '@/features/tire-hotel/Components/TireSetBanner'

export const statusColors: Record<string, string> = {
  pending: 'bg-warning/10 text-warning border-warning/20',
  'in-progress': 'bg-info/10 text-info border-info/20',
  completed: 'bg-success/10 text-success border-success/20',
}

export const paymentStatusColors: Record<string, string> = {
  paid: 'bg-success/10 text-success border-success/20',
  partial: 'bg-warning/10 text-warning border-warning/20',
  unpaid: 'bg-gray-500/10 text-gray-500 border-gray-500/20',
}

export const paymentStatusLabels: Record<string, string> = {
  paid: 'Paid',
  partial: 'Partial',
  unpaid: 'Unpaid',
}

export interface ServiceDetail {
  id: string
  /** Set when the job came out of the tire hotel, so the job sheet can say
   *  which tires and which shelf. */
  tireSet?: TireSetBannerData | null
  title: string
  description: string | null
  type: string
  status: string
  cost: number
  mileage: number | null
  serviceDate: Date
  startDateTime: Date | null
  shopName: string | null
  techName: string | null
  technicianId: string | null
  workBayId: string | null
  parts: string | null
  laborHours: number | null
  diagnosticNotes: string | null
  invoiceNotes: string | null
  subtotal: number
  taxRate: number
  taxAmount: number
  totalAmount: number
  invoiceNumber: string | null
  discountType: string | null
  discountValue: number
  discountAmount: number
  manuallyPaid: boolean
  lockedAt?: Date | string | null
  editUnlockedAt?: Date | string | null
  publicToken: string | null
  sharedAt: Date | null
  viewCount: number
  lastViewedAt: Date | null
  partItems: PartItem[]
  laborItems: LaborItem[]
  attachments: Attachment[]
  payments: Payment[]
  // Counter sales (parts-only) have no vehicle and link a customer directly.
  vehicle: Vehicle | null
  customer: Vehicle['customer']
}

export interface PartItem {
  id: string
  partNumber: string | null
  name: string
  quantity: number
  unit: string | null
  unitPrice: number
  total: number
}

export interface LaborItem {
  id: string
  description: string
  hours: number
  rate: number
  total: number
}

export interface Attachment {
  id: string
  fileName: string
  fileUrl: string
  fileType: string
  fileSize: number
  category: string
  description: string | null
  createdAt: Date
}

export interface Payment {
  id: string
  amount: number
  date: Date
  method: string
  note: string | null
  createdAt: Date
}

export interface Vehicle {
  id: string
  make: string
  model: string
  year: number
  vin: string | null
  licensePlate: string | null
  mileage: number
  customer: {
    id: string
    name: string
    email: string | null
    phone: string | null
    address: string | null
    company: string | null
    telegramChatId: string | null
  } | null
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Work order default title template helper.
 *
 * Ported from TorqVoice (Elastic License 2.0, Copyright Origo One / TorqVoice contributors)
 * and adapted with Australian sample vehicles/plates for WRMS Pro.
 * See docs/legal/third-party-software.md.
 */

export const WORK_ORDER_TITLE_TOKENS = [
  'order_number',
  'license_plate',
  'customer_name',
  'vehicle',
  'make',
  'model',
  'year',
  'vin',
  'technician',
  'date',
] as const

export type WorkOrderTitleToken = (typeof WORK_ORDER_TITLE_TOKENS)[number]

const TOKEN_ALIASES: Record<string, WorkOrderTitleToken> = {
  order_id: 'order_number',
  invoice_number: 'order_number',
  job_number: 'order_number',
  plate: 'license_plate',
  rego: 'license_plate',
  registration: 'license_plate',
  customer: 'customer_name',
  client_name: 'customer_name',
  client: 'customer_name',
  tech: 'technician',
}

export const DEFAULT_WORK_ORDER_TITLE_TEMPLATE = '{order_number} - {license_plate}'
export const FALLBACK_WORK_ORDER_TITLE = 'New Service Record'
export const MAX_WORK_ORDER_TITLE_LENGTH = 100
export const MAX_WORK_ORDER_TITLE_TEMPLATE_LENGTH = 200

export type WorkOrderTitleValues = Partial<Record<WorkOrderTitleToken, string | number | null>>

/** Australian sample values rendered in Workshop Settings preview. */
export const SAMPLE_WORK_ORDER_TITLE_VALUES: WorkOrderTitleValues = {
  order_number: '2026-1042',
  license_plate: 'NSW123',
  customer_name: 'Sam Taylor',
  vehicle: '2022 Toyota Hilux',
  make: 'Toyota',
  model: 'Hilux',
  year: 2022,
  vin: 'JTEBU14R100000001',
  technician: 'Liam Patel',
  date: '2026-12-16',
}

const TAG = /\{\s*([A-Za-z0-9_]+)\s*\}/g
const SEPARATOR = '[-–—·•|/:,;#]'

function tokenFor(tag: string): WorkOrderTitleToken | null {
  if ((WORK_ORDER_TITLE_TOKENS as readonly string[]).includes(tag)) {
    return tag as WorkOrderTitleToken
  }
  return TOKEN_ALIASES[tag] ?? null
}

export function tokensIn(template: string): { tag: string; token: WorkOrderTitleToken | null }[] {
  const found: { tag: string; token: WorkOrderTitleToken | null }[] = []
  for (const match of template.matchAll(TAG)) {
    const tag = match[1].toLowerCase()
    found.push({ tag: match[1], token: tokenFor(tag) })
  }
  return found
}

export function unknownTokensIn(template: string): string[] {
  return [
    ...new Set(
      tokensIn(template)
        .filter((t) => !t.token)
        .map((t) => `{${t.tag}}`)
    ),
  ]
}

const GAP = '\u0000'

function closeGaps(filled: string): string {
  let title = filled
  title = title.replace(new RegExp(`\\s*${SEPARATOR}\\s*${GAP}`, 'g'), '')
  title = title.replace(new RegExp(`${GAP}\\s*${SEPARATOR}\\s*`, 'g'), '')
  title = title.replaceAll(GAP, '')
  title = title.replace(/[([]\s*[)\]]/g, '')
  return title.replace(/\s+/g, ' ').trim()
}

export function resolveWorkOrderTitle(
  template: string | null | undefined,
  values: WorkOrderTitleValues,
  fallback = FALLBACK_WORK_ORDER_TITLE
): string {
  if (!template || !template.trim()) return fallback
  const filled = template.replace(TAG, (_whole, tag: string) => {
    const token = tokenFor(tag.toLowerCase())
    if (!token) return GAP
    const value = values[token]
    if (value === null || value === undefined) return GAP
    const text = String(value).trim()
    return text || GAP
  })
  const title = closeGaps(filled).slice(0, MAX_WORK_ORDER_TITLE_LENGTH).trim()
  return title || fallback
}

export interface WorkOrderTitleSubject {
  orderNumber?: string | null
  vehicle?: {
    licensePlate?: string | null
    make?: string | null
    model?: string | null
    year?: number | null
    vin?: string | null
  } | null
  customerName?: string | null
  technicianName?: string | null
  date?: string | null
}

export function workOrderTitleValues(subject: WorkOrderTitleSubject): WorkOrderTitleValues {
  const vehicle = subject.vehicle
  const year = vehicle?.year && vehicle.year > 0 ? vehicle.year : null
  const vehicleName = [year, vehicle?.make, vehicle?.model]
    .filter((part) => part !== null && part !== undefined && String(part).trim() !== '')
    .join(' ')
  return {
    order_number: subject.orderNumber ?? null,
    license_plate: vehicle?.licensePlate ?? null,
    customer_name: subject.customerName ?? null,
    vehicle: vehicleName || null,
    make: vehicle?.make ?? null,
    model: vehicle?.model ?? null,
    year,
    vin: vehicle?.vin ?? null,
    technician: subject.technicianName ?? null,
    date: subject.date ?? null,
  }
}

export function workOrderTitleTemplateFrom(
  settings: Record<string, string | undefined>,
  key: string
): string {
  const stored = settings[key]
  if (stored === undefined) return DEFAULT_WORK_ORDER_TITLE_TEMPLATE
  return stored.slice(0, MAX_WORK_ORDER_TITLE_TEMPLATE_LENGTH)
}

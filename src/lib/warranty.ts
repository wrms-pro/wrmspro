import { addZonedMonths, safeTimeZone } from '@/lib/timezone'

/**
 * Mandatory Australian Consumer Law (ACL) Statutory Warranty Text (Competition and Consumer Act 2010).
 * Statutory consumer guarantees cannot be excluded, restricted or modified by any contract or commercial warranty.
 */
export const ACL_STATUTORY_WARRANTY_TEXT =
  'Our goods and services come with guarantees that cannot be excluded under the Australian Consumer Law. ' +
  'For major failures with the service, you are entitled to cancel your service contract with us and to a refund for the unused portion, ' +
  'or to compensation for its reduced value. You are also entitled to choose a refund or replacement for major failures with goods. ' +
  'If a failure with the goods or a service does not amount to a major failure, you are entitled to have the failure rectified in a reasonable time. ' +
  'If this is not done you are entitled to a refund for the goods and to cancel the contract for the service and obtain a refund of any unused portion. ' +
  'You are also entitled to be compensated for any other reasonably foreseeable loss or damage from a failure in the goods or service.'

export const ACL_STATUTORY_WARRANTY_NOTICE_SHORT =
  'Under the Australian Consumer Law (ACL), our goods and services come with guarantees that cannot be excluded. ' +
  'Your rights under these statutory guarantees apply in addition to any workshop warranty.'

export type WarrantyStatus = 'active' | 'expiring' | 'expired' | 'none'

export function getWarrantyStatus(
  warrantyExpiresAt: Date | string | null | undefined,
  warrantyMileage: number | null | undefined,
  serviceMileage: number | null | undefined,
  currentVehicleMileage: number | null | undefined
): WarrantyStatus {
  if (!warrantyExpiresAt) return 'none'

  const now = new Date()
  const expires = new Date(warrantyExpiresAt)
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

  // Check if date-expired
  if (expires < now) return 'expired'

  // Check if mileage-expired
  if (warrantyMileage && serviceMileage != null && currentVehicleMileage != null) {
    if (currentVehicleMileage > serviceMileage + warrantyMileage) return 'expired'
  }

  // Check if expiring soon (within 30 days)
  if (expires < thirtyDaysFromNow) return 'expiring'

  return 'active'
}

/**
 * What a document tells the customer about the workshop's own warranty.
 *
 * Three answers: `included`, `not_included`, or null when the document does not mention it.
 * This is the workshop's commercial warranty only. Statutory consumer guarantees (ACL)
 * apply regardless of whether commercial warranty is offered.
 */
export const WARRANTY_STATEMENTS = ['included', 'not_included'] as const
export type WarrantyStatement = (typeof WARRANTY_STATEMENTS)[number]

/** How an editor or setting spells "says nothing", since a select needs a value. */
export const WARRANTY_NONE = 'none'
export type WarrantyChoice = WarrantyStatement | typeof WARRANTY_NONE

export interface WarrantyFields {
  warrantyStatus: WarrantyStatement | null
  warrantyMonths: number | null
  warrantyMileage: number | null
  warrantyNotes: string | null
  warrantyExpiresAt?: Date | null
}

export const EMPTY_WARRANTY: WarrantyFields = {
  warrantyStatus: null,
  warrantyMonths: null,
  warrantyMileage: null,
  warrantyNotes: null,
  warrantyExpiresAt: null,
}

export function isWarrantyStatement(value: unknown): value is WarrantyStatement {
  return value === 'included' || value === 'not_included'
}

function positiveInt(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null
  const whole = Math.trunc(value)
  return whole > 0 ? whole : null
}

function filledText(value: string | null | undefined): string | null {
  const text = value?.trim()
  return text ? text : null
}

/**
 * Normalizes warranty input into mutually consistent fields.
 * Every write path passes through here so a row can never contradict itself:
 * "not_included" with twelve months beside it, or months without an included status.
 */
export function normalizeWarranty(input: {
  warrantyStatus?: string | null
  warrantyMonths?: number | null
  warrantyMileage?: number | null
  warrantyNotes?: string | null
  warrantyExpiresAt?: Date | string | null
}): WarrantyFields {
  const months = positiveInt(input.warrantyMonths)
  const mileage = positiveInt(input.warrantyMileage)
  const notes = filledText(input.warrantyNotes)
  const expiresAt = input.warrantyExpiresAt ? new Date(input.warrantyExpiresAt) : null

  if (input.warrantyStatus === 'not_included') {
    return {
      warrantyStatus: 'not_included',
      warrantyMonths: null,
      warrantyMileage: null,
      warrantyNotes: notes,
      warrantyExpiresAt: null,
    }
  }

  if (input.warrantyStatus === 'included') {
    return {
      warrantyStatus: 'included',
      warrantyMonths: months,
      warrantyMileage: mileage,
      warrantyNotes: notes,
      warrantyExpiresAt: expiresAt,
    }
  }

  // An explicit "none" clears all warranty fields
  if (input.warrantyStatus === WARRANTY_NONE) return EMPTY_WARRANTY

  // If status is omitted but fields are present, infer included
  if (months || mileage || notes) {
    return {
      warrantyStatus: 'included',
      warrantyMonths: months,
      warrantyMileage: mileage,
      warrantyNotes: notes,
      warrantyExpiresAt: expiresAt,
    }
  }

  return EMPTY_WARRANTY
}

/**
 * Extracts warranty from an untyped object (e.g. backup or external import).
 */
export function warrantyFromUntyped(row: Record<string, unknown>): WarrantyFields {
  return normalizeWarranty({
    warrantyStatus: typeof row.warrantyStatus === 'string' ? row.warrantyStatus : null,
    warrantyMonths: typeof row.warrantyMonths === 'number' ? row.warrantyMonths : null,
    warrantyMileage: typeof row.warrantyMileage === 'number' ? row.warrantyMileage : null,
    warrantyNotes: typeof row.warrantyNotes === 'string' ? row.warrantyNotes : null,
    warrantyExpiresAt:
      row.warrantyExpiresAt instanceof Date || typeof row.warrantyExpiresAt === 'string'
        ? (row.warrantyExpiresAt as Date | string)
        : null,
  })
}

/** Workshop stock texts for warranty editor defaults. */
export interface WarrantyTexts {
  includedTerms: string
  notIncludedText: string
  defaultMonths: number | null
  defaultMileage: number | null
}

/**
 * Updates editor fields when a user switches the warranty statement.
 * Stock notes follow the statement, but custom notes typed for this customer remain intact.
 */
export function switchWarrantyStatement(
  current: WarrantyFields,
  next: WarrantyStatement | null,
  texts: WarrantyTexts
): WarrantyFields {
  if (next === null) return EMPTY_WARRANTY

  const notes = current.warrantyNotes?.trim() ?? ''
  const stock = [texts.includedTerms.trim(), texts.notIncludedText.trim()]
  const notesAreStock = notes === '' || stock.includes(notes)

  if (next === 'not_included') {
    return {
      warrantyStatus: 'not_included',
      warrantyMonths: null,
      warrantyMileage: null,
      warrantyNotes: notesAreStock ? filledText(texts.notIncludedText) : notes,
      warrantyExpiresAt: null,
    }
  }

  const untouched = current.warrantyMonths == null && current.warrantyMileage == null
  return {
    warrantyStatus: 'included',
    warrantyMonths: untouched ? texts.defaultMonths : current.warrantyMonths,
    warrantyMileage: untouched ? texts.defaultMileage : current.warrantyMileage,
    warrantyNotes: notesAreStock ? filledText(texts.includedTerms) : notes,
    warrantyExpiresAt: current.warrantyExpiresAt,
  }
}

/**
 * Calculates warranty expiration date in the workshop's local timezone.
 * Uses calendar month arithmetic settling cleanly across month end and DST boundaries.
 */
export function computeWarrantyExpiration(
  serviceDate: Date | string,
  months: number | null | undefined,
  timeZone = 'Australia/Sydney'
): Date | null {
  const m = positiveInt(months)
  if (!m) return null
  const d = typeof serviceDate === 'string' ? new Date(serviceDate) : serviceDate
  if (isNaN(d.getTime())) return null
  return addZonedMonths(d, m, safeTimeZone(timeZone))
}

/**
 * Formats warranty terms into a readable summary string.
 */
export function formatWarrantyTerms(
  status: string | null | undefined,
  months: number | null | undefined,
  mileage: number | null | undefined,
  notes: string | null | undefined,
  unit = 'km'
): string {
  if (status === 'not_included') {
    return notes || 'No workshop warranty included. Statutory ACL rights apply.'
  }
  if (status !== 'included') return ''

  const parts: string[] = []
  if (months && months > 0) {
    parts.push(`${months} ${months === 1 ? 'month' : 'months'}`)
  }
  if (mileage && mileage > 0) {
    parts.push(`${mileage.toLocaleString()} ${unit}`)
  }
  const summary = parts.join(' / ')
  if (summary && notes) {
    return `${summary} — ${notes}`
  }
  return summary || notes || 'Warranty included'
}

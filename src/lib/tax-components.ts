/**
 * More than one tax on a document -- GST and PST, state and county -- without
 * a second tax system.
 *
 * Every invoice, quote and work order already stores one `taxRate` and every
 * total is computed from it (lib/tax, ADR-010). That does not change. A
 * workshop instead names the components that rate is made of, each with an
 * optional registration number, and the combined rate becomes the default rate
 * new documents take. Documents then describe their tax line by its
 * components, e.g. "GST 5% (Reg 123) + PST 7% (12%)".
 *
 * A document whose stored rate is not the current combined rate -- issued
 * before the components changed -- keeps the plain label: describing an old 10%
 * invoice as "GST 5% + PST 7%" would be false.
 */

export type TaxComponent = { name: string; rate: number; registrationNumber?: string }

export const MAX_TAX_COMPONENTS = 5
const NAME_MAX = 40
const REGISTRATION_MAX = 60

/** Rates in ten-thousandths, so adding them is exact. */
const SCALE = 10_000

/** A rate as a whole number of ten-thousandths of a percent. */
function units(rate: number): number {
  return Math.round(rate * SCALE)
}

export function combinedRate(components: TaxComponent[]): number {
  let total = 0
  for (const { rate } of components) total += units(rate)
  return total / SCALE
}

/** Why a set of components cannot be saved, or null. */
export function validateTaxComponents(components: TaxComponent[]): string | null {
  if (components.length > MAX_TAX_COMPONENTS) return `Use ${MAX_TAX_COMPONENTS} taxes or fewer.`
  const names = new Set<string>()
  for (const c of components) {
    const name = c.name.trim()
    if (!name) return 'Every tax needs a name.'
    if (name.length > NAME_MAX) return `Keep tax names under ${NAME_MAX} characters.`
    if (names.has(name.toLowerCase())) return `"${name}" is listed twice.`
    names.add(name.toLowerCase())
    if (!Number.isFinite(c.rate) || c.rate < 0 || c.rate > 100)
      return `${name}: the rate must be between 0 and 100.`
    if ((c.registrationNumber ?? '').length > REGISTRATION_MAX) {
      return `${name}: keep the registration number under ${REGISTRATION_MAX} characters.`
    }
  }
  if (combinedRate(components) > 100) return 'The combined rate cannot be over 100%.'
  return null
}

/** The stored setting, tolerating anything malformed as "no components". */
export function parseTaxComponents(raw: string | null | undefined): TaxComponent[] {
  if (!raw) return []
  try {
    const value = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    const components = value
      .filter((c) => c && typeof c.name === 'string' && typeof c.rate === 'number')
      .map((c) => ({
        name: String(c.name).trim(),
        rate: Number(c.rate),
        ...(typeof c.registrationNumber === 'string' && c.registrationNumber.trim()
          ? { registrationNumber: c.registrationNumber.trim() }
          : {}),
      }))
    return validateTaxComponents(components) === null ? components : []
  } catch {
    return []
  }
}

export function serialiseTaxComponents(components: TaxComponent[]): string {
  return JSON.stringify(
    components.map((c) => ({
      name: c.name.trim(),
      rate: c.rate,
      ...(c.registrationNumber?.trim() ? { registrationNumber: c.registrationNumber.trim() } : {}),
    }))
  )
}

/**
 * How a tax's registration number reads on a document. Australian GST is
 * registered under the business's ABN, and a tax invoice has to show it as an
 * ABN, so a GST line reads "GST (ABN 51 824 753 556)". Any other tax keeps
 * the generic "Reg". A number typed with its own "ABN" prefix is not doubled.
 */
function registrationText(c: TaxComponent): string {
  const number = c.registrationNumber ?? ''
  if (/^gst$/i.test(c.name.trim())) return `ABN ${number.replace(/^abn[:\s]*/i, '')}`
  return `Reg ${number}`
}

function formatRate(rate: number): string {
  return String(units(rate) / SCALE)
}

/**
 * What a document's tax line is called, without the rate in brackets that
 * every renderer already appends. Undefined means "use the renderer's default
 * label", exactly as before components existed.
 */
export function taxLineName(
  settings: { taxLabel?: string | null; taxComponents?: string | null },
  documentRate: number | string | null | undefined
): string | undefined {
  const label = settings.taxLabel?.trim() || undefined
  const components = parseTaxComponents(settings.taxComponents)
  const rate = Number(documentRate)
  if (components.length === 0 || !Number.isFinite(rate)) return label
  if (units(rate) !== units(combinedRate(components))) return label

  const part = (c: TaxComponent) =>
    `${c.name}${components.length > 1 ? ` ${formatRate(c.rate)}%` : ''}${
      c.registrationNumber ? ` (${registrationText(c)})` : ''
    }`
  return components.map(part).join(' + ')
}

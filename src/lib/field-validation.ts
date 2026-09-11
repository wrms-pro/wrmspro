import { z } from 'zod'

/**
 * Shared field rules for anything a human types into a form.
 *
 * These live in one place because the same field means the same thing on a
 * customer, a team member and an import row, and because the rules are a
 * judgement call worth stating once rather than re-deciding per form.
 *
 * The guiding rule: reject what is certainly wrong, not what is merely
 * unusual. A validator that refuses a real customer's real details is a worse
 * bug than one that lets an odd-looking value through -- the operator is
 * standing at a counter and cannot argue with a regex.
 */

/** Strip the separators people type inside a phone number. */
const PHONE_SEPARATORS = /[\s()\-‐-―]/g

/**
 * Digits, optionally led by `+`. 7 is the shortest real national number and
 * E.164 caps the total at 15.
 *
 * Deliberately rejects letters and dots. A dot is never a phone separator in
 * any locale this app ships, and it is the tell-tale of a number that arrived
 * from a spreadsheet as a float ("61412345678" round-tripped as "6.14e10", or
 * a stray "1.5").
 */
const PHONE_SHAPE = /^\+?\d{7,15}$/

/** At least one letter, in any script -- so "12345" fails but "3M" passes. */
const HAS_LETTER = /\p{L}/u

/**
 * Customer numbers are not necessarily numeric: `nextCustomerNumber` only
 * auto-assigns a digit run, and its SQL explicitly skips rows that do not
 * start with a digit, so hand-assigned codes like `ACME-001` are a supported
 * workflow. Constrain the character set instead of the type -- the point is
 * that the value stays safe to type, search and print on an invoice.
 */
const CUSTOMER_NUMBER_SHAPE = /^[A-Za-z0-9][A-Za-z0-9\-_/]*$/

/**
 * A person or business name.
 *
 * Requires one letter and otherwise stays out of the way: apostrophes,
 * hyphens, accents and digits are all legitimate ("O'Brien", "Ford F-150
 * Restorations", "3M"). Only an entry with no letter at all -- "12345",
 * "..." -- is refused.
 */
export function nameField(message = 'Enter a name that includes at least one letter') {
  return z
    .string()
    .trim()
    .min(1, 'Name is required')
    .max(120, 'Name must be 120 characters or fewer')
    .refine((v) => HAS_LETTER.test(v), message)
}

/** Same rule as {@link nameField}, but the field may be left empty. */
export function optionalNameField(message = 'Enter a name that includes at least one letter') {
  return z
    .string()
    .trim()
    .max(120, 'Must be 120 characters or fewer')
    .refine((v) => v === '' || HAS_LETTER.test(v), message)
    .optional()
    .or(z.literal(''))
}

/**
 * An email address, or nothing.
 *
 * Zod 4's `.email()` already refuses a bare host ("someone@localhost"), which
 * the browser's own `type="email"` check happily accepts -- the HTML spec does
 * not require a dot in the domain. That gap is why an obviously broken address
 * could pass the form and only fail server-side.
 */
export function optionalEmailField(message = 'Enter a valid email address') {
  return z.string().trim().toLowerCase().email(message).optional().or(z.literal(''))
}

/**
 * A phone number, or nothing. Stored as typed; only validated on shape, so
 * the operator's preferred spacing survives to the invoice.
 */
export function optionalPhoneField(
  message = 'Enter a valid phone number (digits, optionally starting with +)'
) {
  return z
    .string()
    .trim()
    .max(32, 'Phone number is too long')
    .refine((v) => v === '' || PHONE_SHAPE.test(v.replace(PHONE_SEPARATORS, '')), message)
    .optional()
    .or(z.literal(''))
}

export function optionalCustomerNumberField(
  message = 'Use letters, numbers, hyphens or underscores only'
) {
  return z
    .string()
    .trim()
    .max(20, 'Customer number must be 20 characters or fewer')
    .refine((v) => v === '' || CUSTOMER_NUMBER_SHAPE.test(v), message)
    .optional()
    .or(z.literal(''))
}

/**
 * Normalised form of a phone number, for comparing two of them.
 *
 * "+61 412 345 678", "0412 345 678" and "(04) 1234 5678" are the same number
 * to a human and three different strings to a database. Duplicate detection
 * compares this, never the raw text.
 */
export function normalisePhone(value: string | null | undefined): string {
  if (!value) return ''
  return value.replace(PHONE_SEPARATORS, '').replace(/^\+/, '')
}

/** Client-side mirror of {@link optionalPhoneField}, for instant feedback. */
export function isValidPhone(value: string): boolean {
  return value.trim() === '' || PHONE_SHAPE.test(value.replace(PHONE_SEPARATORS, ''))
}

/** Client-side mirror of {@link optionalEmailField}. */
export function isValidEmail(value: string): boolean {
  return value.trim() === '' || z.string().email().safeParse(value.trim()).success
}

/** Client-side mirror of the "must contain a letter" rule. */
export function hasLetter(value: string): boolean {
  return HAS_LETTER.test(value)
}

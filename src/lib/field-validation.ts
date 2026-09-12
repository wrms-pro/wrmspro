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
 */
const PHONE_SHAPE = /^\+?\d{7,15}$/

/**
 * Strict alphabetic regex for names to prevent numbers and special characters.
 * Allows letters, spaces, hyphens, and apostrophes.
 */
const STRICT_NAME = /^[\p{L}\s\-']+$/u

/**
 * Customer numbers are requested to be numeric only.
 */
const CUSTOMER_NUMBER_SHAPE = /^\d+$/

/**
 * Strict email regex to enforce a TLD.
 */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * A person or business name.
 */
export function nameField(message = 'Enter a valid name (letters only)') {
  return z
    .string()
    .trim()
    .min(1, 'Name is required')
    .max(120, 'Name must be 120 characters or fewer')
    .refine((v) => STRICT_NAME.test(v), message)
}

/** Same rule as {@link nameField}, but the field may be left empty. */
export function optionalNameField(message = 'Enter a valid name (letters only)') {
  return z
    .string()
    .trim()
    .max(120, 'Must be 120 characters or fewer')
    .refine((v) => v === '' || STRICT_NAME.test(v), message)
    .optional()
    .or(z.literal(''))
}

/**
 * An email address, or nothing.
 * Enforces a TLD (rejects bare hosts like "user@localhost").
 */
export function optionalEmailField(message = 'Enter a valid email address') {
  return z
    .string()
    .trim()
    .refine(
      (v) => v === '' || EMAIL_SHAPE.test(v.toLowerCase()),
      message
    )
    .optional()
    .or(z.literal(''))
}

/**
 * A phone number, or nothing.
 */
export function optionalPhoneField(
  message = 'Enter a valid phone number (digits only, optionally starting with +)'
) {
  return z
    .string()
    .trim()
    .max(32, 'Phone number is too long')
    .refine((v) => {
      if (v === '') return true
      const cleaned = v.replace(PHONE_SEPARATORS, '')
      // Check if it contains invalid characters like text or decimals before stripping
      if (/[a-zA-Z.]/.test(v)) return false
      return PHONE_SHAPE.test(cleaned)
    }, message)
    .optional()
    .or(z.literal(''))
}

export function optionalCustomerNumberField(
  message = 'Customer number must contain digits only'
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
  return value.trim() === '' || EMAIL_SHAPE.test(value.trim().toLowerCase())
}

/** Client-side mirror of the "must contain a letter" rule. */
export function hasLetter(value: string): boolean {
  return STRICT_NAME.test(value)
}

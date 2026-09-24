/**
 * The password rule, in one place for the forms and the server.
 *
 * The sign-up form checked upper case, lower case, a digit and a symbol, but
 * only in the browser; the API accepted anything of 8+ characters on sign-up,
 * reset and change, so the rule was a suggestion. The reset page checked
 * length alone. Better Auth's `before` hook in lib/auth.ts now applies this to
 * every path that sets a password. Existing passwords keep working: only a
 * new one is checked.
 */
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

export const PASSWORD_POLICY_MESSAGE =
  'Password must be at least 8 characters and include uppercase, lowercase, numbers, and special characters.'

/** Null when acceptable, otherwise the message to show. */
export function passwordPolicyError(password: string): string | null {
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    password.length > PASSWORD_MAX_LENGTH ||
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/[0-9]/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return PASSWORD_POLICY_MESSAGE
  }
  return null
}

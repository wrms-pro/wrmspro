/**
 * Scrub secrets out of free text before it is logged.
 *
 * The logger redacts by key, but some libraries put the data into the message
 * itself. Prisma's validation errors print every argument of the failed call;
 * when better-auth's two-factor insert failed, the log line carried the
 * user's (encrypted) TOTP secret and backup codes, readable by anyone with log
 * access and decryptable with BETTER_AUTH_SECRET.
 */
const PRISMA_ARGS =
  /(invocation:)\s*\n[\s\S]*?\n(?=\s*\n\s*(?:Unknown|Argument|Invalid|Missing|Unique|Foreign|Null|Value|Inconsistent)|$)/g
const LONG_HEX = /\b[0-9a-f]{32,}\b/gi
const LONG_TOKEN = /\b[A-Za-z0-9_-]{40,}\b/g
const KEY_VALUE =
  /\b(secret|backupCodes|password|token|otp|apiKey|api_key)(["']?\s*[:=]\s*)(["'])?[^"'\s,}]+\3?/gi

export function redactLogText(text: string): string {
  return text
    .replace(PRISMA_ARGS, '$1 [arguments redacted]\n')
    .replace(KEY_VALUE, '$1$2[redacted]')
    .replace(LONG_HEX, '[redacted]')
    .replace(LONG_TOKEN, '[redacted]')
}

/** Apply redactLogText to strings and to Error messages/stacks. */
export function redactLogValue(value: unknown): unknown {
  if (typeof value === 'string') return redactLogText(value)
  if (value instanceof Error) {
    const copy = new Error(redactLogText(value.message))
    copy.name = value.name
    copy.stack = value.stack ? redactLogText(value.stack) : undefined
    return copy
  }
  return value
}

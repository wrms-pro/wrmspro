/**
 * Structured logging.
 *
 * The application had 138 bare `console.error` / `console.warn` calls and
 * nothing else: no levels, no request correlation, no structure. In CloudWatch
 * that is a wall of prose. None of the questions an operator actually asks --
 * why did this Xero sync fail, which tenant is generating this load, what else
 * happened in the request that produced error TQ-K7M4PX -- can be answered by
 * grepping it.
 *
 * Every server-side call site now routes through here. The only `console` left
 * in application code is in a browser hook, where the devtools console is the
 * right sink and a JSON line would be worse than a sentence. Two tests hold
 * that line: one sweeps `lib/cron` and `app/api`, the other is biome's
 * `noConsole`, which this module suppresses because it is the sink.
 *
 * Deliberately dependency-free rather than pino. Three reasons, in order:
 *
 *   1. This has to be importable from route handlers, server actions, cron
 *      workers and the middleware. pino pulls transports and worker threads
 *      that do not survive Next.js bundling cleanly in all of those.
 *   2. The output shape here is pino's ({ level, time, msg, ...context }), so
 *      swapping in pino later is a change to this file and nothing else.
 *   3. It is roughly a hundred lines, and adding a dependency is not free.
 *
 * The one thing this must never do is log a secret. Redaction is therefore
 * applied to every payload rather than left to each call site to remember.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

/**
 * Keys whose values are never printed, matched case-insensitively anywhere in
 * the key. Deliberately broad: a redacted field that did not need redacting
 * costs nothing, and the reverse ends up in a log aggregator forever.
 */
const SECRET_KEY_PATTERN =
  /pass|secret|token|auth|cookie|session|apikey|api_key|credential|signature|private|webhook|bearer|otp|pin\b|cvv|card|iban|ssn/i

const REDACTED = '[redacted]'

/** Guard against a cyclic or pathological object taking the process down. */
const MAX_DEPTH = 6
const MAX_ARRAY = 50
const MAX_STRING = 2000

function currentLevel(): LogLevel {
  const configured = process.env.LOG_LEVEL?.toLowerCase()
  if (configured && configured in LEVEL_ORDER) return configured as LogLevel
  return process.env.NODE_ENV === 'production' ? 'info' : 'debug'
}

/** Human-readable in development, one JSON object per line everywhere else. */
function usePrettyOutput(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.LOG_FORMAT !== 'json'
}

/**
 * Recursively copy a value, dropping anything secret and anything unbounded.
 *
 * Errors are handled explicitly: their useful fields are non-enumerable, so a
 * plain spread of an Error yields `{}` -- which is how a stack trace silently
 * goes missing from a log.
 */
function sanitize(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}...[truncated]` : value
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'function') return undefined
  if (value instanceof Date) return value.toISOString()

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
      // Prisma and friends hang a code off the error; it is the single most
      // useful field for triage.
      ...(typeof (value as unknown as { code?: unknown }).code === 'string'
        ? { code: (value as unknown as { code: string }).code }
        : {}),
      ...(value.cause !== undefined ? { cause: sanitize(value.cause, depth + 1, seen) } : {}),
    }
  }

  if (depth >= MAX_DEPTH) return '[depth limit]'

  if (typeof value === 'object') {
    if (seen.has(value as object)) return '[circular]'
    seen.add(value as object)

    if (Array.isArray(value)) {
      const items = value.slice(0, MAX_ARRAY).map((item) => sanitize(item, depth + 1, seen))
      return value.length > MAX_ARRAY ? [...items, `...${value.length - MAX_ARRAY} more`] : items
    }

    const output: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      output[key] = SECRET_KEY_PATTERN.test(key) ? REDACTED : sanitize(item, depth + 1, seen)
    }
    return output
  }

  return String(value)
}

export type LogContext = Record<string, unknown>

export type Logger = {
  debug(message: string, context?: LogContext): void
  info(message: string, context?: LogContext): void
  warn(message: string, context?: LogContext): void
  error(message: string, context?: LogContext): void
  /** A logger that carries this context on every line it writes. */
  child(context: LogContext): Logger
}

function write(level: LogLevel, message: string, bound: LogContext, context?: LogContext): void {
  if (LEVEL_ORDER[level] < LEVEL_ORDER[currentLevel()]) return

  const payload = sanitize({ ...bound, ...context }) as Record<string, unknown>

  if (usePrettyOutput()) {
    const extras = Object.keys(payload).length > 0 ? ` ${JSON.stringify(payload)}` : ''
    // biome-ignore lint/suspicious/noConsole: this module IS the logging sink
    console[level === 'debug' ? 'warn' : level](`[${level}] ${message}${extras}`)
    return
  }

  // biome-ignore lint/suspicious/noConsole: this module IS the logging sink
  console[level === 'debug' || level === 'info' ? 'warn' : level](
    JSON.stringify({ level, time: new Date().toISOString(), msg: message, ...payload })
  )
}

function build(bound: LogContext): Logger {
  return {
    debug: (message, context) => write('debug', message, bound, context),
    info: (message, context) => write('info', message, bound, context),
    warn: (message, context) => write('warn', message, bound, context),
    error: (message, context) => write('error', message, bound, context),
    child: (context) => build({ ...bound, ...context }),
  }
}

export const logger = build({})

/** Exposed for tests; the rules matter enough to assert directly. */
export const __internals = { sanitize, SECRET_KEY_PATTERN }

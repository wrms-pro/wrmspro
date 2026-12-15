/**
 * Typed client + server error taxonomy for WRMS Pro.
 *
 * Guarantees every user-facing failure falls into an explicit, honest class
 * (`READ_FAILED` never says "saving", `AUTH_EXPIRED` triggers re-auth rather
 * than an opaque failure page, `OFFLINE` signals pending local queue state).
 */

export type ErrorClass =
  | 'READ_FAILED'
  | 'SAVE_FAILED'
  | 'AUTH_EXPIRED'
  | 'OFFLINE'
  | 'SERVER_ERROR'
  | 'NOT_FOUND'

export type ErrorOperation = 'read' | 'write'

export type TaxonomyResult = {
  errorClass: ErrorClass
  code: string
  message: string
  reference?: string
  retryable: boolean
}

function quoteSuffix(reference?: string): string {
  return reference ? ` Quote ${reference} if you contact support.` : ''
}

export function formatErrorMessageForClass(
  errorClass: ErrorClass,
  options: { operation?: ErrorOperation; reference?: string } = {}
): string {
  const quote = quoteSuffix(options.reference)
  switch (errorClass) {
    case 'READ_FAILED':
      return `Something went wrong loading that.${quote}`
    case 'SAVE_FAILED':
      return `Something went wrong saving that.${quote}`
    case 'AUTH_EXPIRED':
      return 'Your session has expired. Redirecting to sign in...'
    case 'OFFLINE':
      return options.operation === 'write'
        ? 'You are offline. Changes are queued locally with pending sync.'
        : 'You are offline. Reconnect to load this page.'
    case 'NOT_FOUND':
      return 'We could not find what you requested.'
    case 'SERVER_ERROR':
      if (options.operation === 'read') {
        return `Server error while loading data.${quote}`
      }
      if (options.operation === 'write') {
        return `Server error while saving changes.${quote}`
      }
      return `A server error occurred.${quote}`
  }
}

export function mapStatusOrCodeToErrorClass(input: {
  status?: number
  code?: string
  errorClass?: ErrorClass
  operation?: ErrorOperation
  online?: boolean
  reference?: string
}): TaxonomyResult {
  const operation = input.operation ?? 'read'
  const online = input.online ?? true

  if (input.errorClass) {
    return {
      errorClass: input.errorClass,
      code: input.code ?? input.errorClass,
      message: formatErrorMessageForClass(input.errorClass, {
        operation,
        reference: input.reference,
      }),
      reference: input.reference,
      retryable:
        input.errorClass === 'READ_FAILED' ||
        input.errorClass === 'OFFLINE' ||
        input.errorClass === 'SERVER_ERROR',
    }
  }

  if (!online || input.code === 'OFFLINE' || input.code === 'NETWORK_ERROR') {
    return {
      errorClass: 'OFFLINE',
      code: 'OFFLINE',
      message: formatErrorMessageForClass('OFFLINE', { operation, reference: input.reference }),
      reference: input.reference,
      retryable: true,
    }
  }

  if (
    input.status === 401 ||
    input.code === 'AUTH_EXPIRED' ||
    input.code === 'AUTHENTICATION_ERROR' ||
    input.code === 'UNAUTHORIZED'
  ) {
    return {
      errorClass: 'AUTH_EXPIRED',
      code: 'AUTH_EXPIRED',
      message: formatErrorMessageForClass('AUTH_EXPIRED', { operation }),
      reference: input.reference,
      retryable: false,
    }
  }

  if (input.status === 404 || input.code === 'NOT_FOUND') {
    return {
      errorClass: 'NOT_FOUND',
      code: 'NOT_FOUND',
      message: formatErrorMessageForClass('NOT_FOUND', { operation }),
      reference: input.reference,
      retryable: false,
    }
  }

  if (input.status && input.status >= 500) {
    const errorClass: ErrorClass = operation === 'read' ? 'READ_FAILED' : 'SERVER_ERROR'
    return {
      errorClass,
      code: input.code ?? errorClass,
      message: formatErrorMessageForClass(errorClass, {
        operation,
        reference: input.reference,
      }),
      reference: input.reference,
      retryable: true,
    }
  }

  const fallbackClass: ErrorClass = operation === 'read' ? 'READ_FAILED' : 'SAVE_FAILED'
  return {
    errorClass: fallbackClass,
    code: input.code ?? fallbackClass,
    message: formatErrorMessageForClass(fallbackClass, {
      operation,
      reference: input.reference,
    }),
    reference: input.reference,
    retryable: operation === 'read',
  }
}

/** Extract top application stack frame (`file:line`) for structured log correlation. */
export function extractStackRef(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined
  const lines = error.stack
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
  const appLine = lines.find((l) => !l.includes('node_modules')) ?? lines[0]
  return appLine ? appLine.slice(0, 180) : undefined
}

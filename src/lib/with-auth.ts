import { ZodError } from 'zod'
import { headers } from 'next/headers'
import { unstable_rethrow } from 'next/navigation'
import { getCachedSession, getCachedMembership } from './cached-session'
import { getCachedUserFlags } from './cached-user'
import { CLIENT_IP_HEADER } from './client-ip'
import type { PermissionInput } from './permissions'
import { resolveAuthorization } from './permissions'
import { type ErrorCode, normalizeError } from './errors'
import { requestLogger } from './request-context'
import { logAuditAfterResponse } from '@/lib/audit'
import type { AuditEvent } from '@/lib/audit'

export type ActionResult<T = unknown> = {
  success: boolean
  data?: T
  error?: string
  /** Category of failure, so a caller can branch without matching on the message. */
  code?: ErrorCode
  /** Set when the real cause was withheld; the same code appears in the log. */
  reference?: string
}

export type AuthContext = {
  userId: string
  organizationId: string
  role: string
  isSuperAdmin: boolean
  isAdmin: boolean
}

type AuditBuilder<T> = (args: { ctx: AuthContext; result: T }) => AuditEvent | null | undefined

type WithAuthOptions<T = unknown> = {
  requiredPermissions?: PermissionInput[]
  /**
   * Whether an active subscription or valid 14-day free trial is required.
   * In cloud mode, defaults to true (fail-closed) so all operational mutations
   * are blocked if the trial has expired.
   * Set skipSubscriptionCheck: true (or requireSubscription: false) for billing,
   * plan selection, or account management actions that must remain accessible.
   */
  requireSubscription?: boolean
  skipSubscriptionCheck?: boolean
  /** Explicitly mark an action as read-only to permit execution on the live demo. */
  readOnly?: boolean
  /** Explicit action name for demo read-only evaluation. */
  actionName?: string
  // Optional audit config. If provided, runs after successful action.
  audit?: AuditEvent | AuditBuilder<T>
}

/** Resolves the calling action's function name from the stack if not explicitly provided. */
function getCallerActionName(stack?: string): string {
  try {
    const s = stack || new Error().stack
    if (!s) return ''
    const lines = s.split('\n')
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim()
      const match = line.match(/^at\s+(?:async\s+)?([^\s(]+)/)
      if (match && match[1]) {
        const name = match[1].split('.').pop()
        if (
          name &&
          !['withAuth', 'getCallerActionName', 'Promise', 'eval', 'anonymous'].includes(name)
        ) {
          return name
        }
      }
    }
    return ''
  } catch {
    return ''
  }
}

/** Shared with withSuperAdmin, which logs the same way. */
export async function getRequestMeta() {
  try {
    const h = await headers()
    // Resolved by the proxy; the raw fallbacks are for a request it did not see.
    const forwarded = h.get('x-forwarded-for')
    const ip =
      h.get(CLIENT_IP_HEADER) || forwarded?.split(',')[0]?.trim() || h.get('x-real-ip') || null
    const userAgent = h.get('user-agent') || null
    return { ip, userAgent }
  } catch {
    return { ip: null, userAgent: null }
  }
}

export async function withAuth<T>(
  action: (ctx: AuthContext) => Promise<T>,
  options: WithAuthOptions<T> = {}
): Promise<ActionResult<T>> {
  const callerStack = new Error().stack
  const resolvedActionName = options.actionName || action.name || getCallerActionName(callerStack)
  const isReadAction =
    options.readOnly === true || /^(get|list|fetch|search)/i.test(resolvedActionName)
  try {
    const session = await getCachedSession()

    if (!session?.user?.id) {
      return { success: false, error: 'Unauthorized', code: 'AUTHORIZATION_ERROR' }
    }

    // Independent reads, and both memoised for the request: an action that
    // follows another in the same render pays for neither.
    const [user, membership] = await Promise.all([
      getCachedUserFlags(session.user.id),
      getCachedMembership(session.user.id),
    ])

    const isSuperAdmin = user?.isSuperAdmin ?? false

    if (!membership?.organizationId) {
      return {
        success: false,
        error: 'No organization found',
        code: 'AUTHORIZATION_ERROR',
      }
    }

    const isOwnerOrAdmin = membership?.role === 'owner' || membership?.role === 'admin'
    const roleIsAdmin = membership?.customRole?.isAdmin === true

    const ctx: AuthContext = {
      userId: session.user.id,
      organizationId: membership.organizationId,
      role: isSuperAdmin ? 'super_admin' : (membership?.role ?? 'member'),
      isSuperAdmin,
      isAdmin: isSuperAdmin || isOwnerOrAdmin || roleIsAdmin,
    }

    if (membership?.organizationId === 'cmmh0vczm0000oiyan37vuyqf') {
      const actionName = options.actionName || action.name || getCallerActionName(callerStack)
      const lower = actionName.toLowerCase()
      // Allow read operations (get*, list*, fetch*, search*) or explicit readOnly option
      const isReadOperation =
        options.readOnly === true ||
        lower.startsWith('get') ||
        lower.startsWith('list') ||
        lower.startsWith('fetch') ||
        lower.startsWith('search')

      if (!isReadOperation) {
        return {
          success: false,
          error:
            'The live demo is read-only. Start your 14-day free trial on wrmspro.com.au to create and edit data.',
          code: 'DEMO_READ_ONLY',
        }
      }
    }

    // The decision itself lives in resolveAuthorization, where it can be read
    // and tested. It used to be a chain of negated booleans here, and the
    // branch that skipped every check was the easiest of them to miss.
    if (options.requiredPermissions && options.requiredPermissions.length > 0) {
      const decision = resolveAuthorization(membership, options.requiredPermissions, {
        isSuperAdmin,
      })

      if (!decision.allowed) {
        const meta = await getRequestMeta()
        logAuditAfterResponse(ctx, {
          action: 'auth.permissionDenied',
          message: `Permission denied: ${options.requiredPermissions.map((p) => `${p.action}:${p.subject}`).join(', ')}`,
          metadata: { requiredPermissions: options.requiredPermissions, reason: decision.reason },
          ip: meta.ip,
          userAgent: meta.userAgent,
        })
        return {
          success: false,
          error: 'Insufficient permissions',
          code: 'AUTHORIZATION_ERROR',
        }
      }
    }

    const shouldCheckSub =
      options.skipSubscriptionCheck !== true &&
      options.requireSubscription !== false &&
      !isSuperAdmin &&
      process.env.WRMS_MODE === 'cloud'

    if (shouldCheckSub || (options.requireSubscription === true && !isSuperAdmin)) {
      const { requireActiveSubscription } = await import('@/lib/features')
      await requireActiveSubscription(membership.organizationId)
    }

    const data = await action(ctx)

    // Post-success audit logging (fire-and-forget, logAudit handles its own errors)
    if (options.audit) {
      getRequestMeta()
        .then((meta) => {
          const event =
            typeof options.audit === 'function'
              ? (options.audit as AuditBuilder<T>)({ ctx, result: data })
              : options.audit
          if (event && event.action) {
            logAuditAfterResponse(ctx, {
              ...event,
              ip: event.ip ?? meta.ip,
              userAgent: event.userAgent ?? meta.userAgent,
            })
          }
        })
        .catch(() => {
          // This catch is getRequestMeta's, not the audit write's: failing to
          // read the IP and user agent must not fail the action. The audit
          // write itself handles its own errors and is now scheduled with
          // after(), so it is no longer racing the response.
        })
    }

    return { success: true, data }
  } catch (error) {
    // redirect(), notFound() and "this route is dynamic" are Next's control
    // flow, thrown through here on purpose. Turning them into a failed result
    // would swallow a redirect and, at build time, log the prerender bail-out
    // of every page as an application error.
    unstable_rethrow(error)
    if (error instanceof ZodError) {
      const messages = error.issues.map((e) => {
        const field = e.path.join('.')
        return field ? `${field}: ${e.message}` : e.message
      })
      const message = messages.join('. ')
      ;(await requestLogger()).warn('action rejected input', {
        code: 'VALIDATION_ERROR',
        issues: error.issues.map((e) => ({ path: e.path.join('.'), message: e.message })),
      })
      return { success: false, error: message, code: 'VALIDATION_ERROR' }
    }

    // normalizeError decides what may be shown. Author-written messages pass
    // through; anything the infrastructure raised is redacted to a reference,
    // and the real cause is logged under that same reference.
    const normalized = normalizeError(error, {
      operation: isReadAction ? 'read' : 'write',
    })
    // The reference the user was shown is logged beside the real cause and the
    // request id, so a support report names a line rather than a time window.
    ;(await requestLogger()).error('action failed', {
      code: normalized.code,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
      err: normalized.logDetail,
    })
    return {
      success: false,
      error: normalized.message,
      code: normalized.code,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
    }
  }
}

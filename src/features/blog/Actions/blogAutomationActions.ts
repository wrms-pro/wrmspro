'use server'

import { revalidatePath } from 'next/cache'
import { withTenant } from '@/lib/tenant-db'
import { demoGuard, isDemoOrgOrMode } from '@/lib/demo'
import { SECRET_MASK } from '@/lib/secret-settings'
import { encryptSecret } from '@/lib/secret-crypto'
import { normalizeError } from '@/lib/errors'
import { logAuditAfterResponse } from '@/lib/audit'
import {
  ALL_BLOG_AI_KEYS,
  BLOG_AI_KEYS,
  DEFAULT_BLOG_AI_BASE_URL,
  DEFAULT_BLOG_AI_MODEL,
  blogAutomationSettingsSchema,
  type BlogAiProvider,
  type BlogAutomationSettingsInput,
} from '../Schema/blogAutomationSchema'
import {
  BlogAutomationError,
  type BlogExecutionLogEntry,
  type DailyBlogTopic,
  WRMS_PRO_ERR_429_INTERNAL,
  WRMS_PRO_ERR_429_OPENAI,
  generateAndPublishOrgBlogPost,
  getOrgBlogExecutionHistory,
  previewOrgAiBlogPost,
} from '../Lib/dailyBlogQueue'
import { requirePlatformBlogAutomationAdmin } from '../Lib/blogAdminAuth'
import type { ActionResult } from '@/lib/with-auth'

export type BlogAutomationSettingsView = {
  provider: BlogAiProvider
  baseUrl: string
  apiKey: string
  hasApiKey: boolean
  model: string
  autoPublish: boolean
  keywords: string
  history: BlogExecutionLogEntry[]
}

export async function getBlogAutomationSettings(): Promise<
  ActionResult<BlogAutomationSettingsView>
> {
  try {
    const authz = await requirePlatformBlogAutomationAdmin()
    if (!authz.ok || (!authz.ctx.isSuperAdmin && authz.ctx.role !== 'admin')) {
      return {
        success: false,
        error: authz.ok ? 'Forbidden' : authz.error,
        code: 'AUTHORIZATION_ERROR',
      }
    }

    const { organizationId } = authz.ctx
    const [rows, history] = await Promise.all([
      withTenant(organizationId, (tx) =>
        tx.appSetting.findMany({
          where: { organizationId, key: { in: [...ALL_BLOG_AI_KEYS] } },
          select: { key: true, value: true },
        })
      ),
      getOrgBlogExecutionHistory(organizationId),
    ])

    const map = new Map(rows.map((r) => [r.key, r.value]))
    const rawProvider = map.get(BLOG_AI_KEYS.PROVIDER)
    const provider: BlogAiProvider =
      rawProvider === 'openai-compatible' ? 'openai-compatible' : 'openai'
    const hasApiKey = Boolean(map.get(BLOG_AI_KEYS.API_KEY))

    return {
      success: true,
      data: {
        provider,
        baseUrl: map.get(BLOG_AI_KEYS.BASE_URL) || DEFAULT_BLOG_AI_BASE_URL,
        // Never expose stored encrypted or plaintext API key to the browser.
        apiKey: hasApiKey ? SECRET_MASK : '',
        hasApiKey,
        model: map.get(BLOG_AI_KEYS.MODEL) || DEFAULT_BLOG_AI_MODEL,
        autoPublish: map.get(BLOG_AI_KEYS.AUTO_PUBLISH) === 'true',
        keywords: map.get(BLOG_AI_KEYS.KEYWORDS) || '',
        history,
      },
    }
  } catch (err) {
    const normalized = normalizeError(err, { operation: 'read' })
    return {
      success: false,
      error: normalized.message,
      code: normalized.code,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
    }
  }
}

export async function saveBlogAutomationSettings(
  input: BlogAutomationSettingsInput
): Promise<ActionResult<{ saved: boolean }>> {
  try {
    const authz = await requirePlatformBlogAutomationAdmin()
    if (!authz.ok || (!authz.ctx.isSuperAdmin && authz.ctx.role !== 'admin')) {
      return {
        success: false,
        error: authz.ok ? 'Forbidden' : authz.error,
        code: 'AUTHORIZATION_ERROR',
      }
    }
    demoGuard()

    const { userId, organizationId } = authz.ctx
    const parsed = blogAutomationSettingsSchema.parse(input)
    const cleanBaseUrl = parsed.baseUrl.replace(/\/+$/, '')

    const entries: Array<[string, string]> = [
      [BLOG_AI_KEYS.PROVIDER, parsed.provider],
      [BLOG_AI_KEYS.BASE_URL, cleanBaseUrl],
      [BLOG_AI_KEYS.MODEL, parsed.model],
      [BLOG_AI_KEYS.AUTO_PUBLISH, parsed.autoPublish ? 'true' : 'false'],
      [BLOG_AI_KEYS.KEYWORDS, parsed.keywords || ''],
    ]

    await withTenant(organizationId, async (tx) => {
      for (const [key, value] of entries) {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key } },
          update: { value },
          create: { userId, organizationId, key, value },
        })
      }

      if (parsed.clearApiKey) {
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: BLOG_AI_KEYS.API_KEY } },
          update: { value: '' },
          create: { userId, organizationId, key: BLOG_AI_KEYS.API_KEY, value: '' },
        })
      } else if (
        parsed.apiKey &&
        parsed.apiKey.trim().length > 0 &&
        !parsed.apiKey.includes(SECRET_MASK)
      ) {
        const encryptedKey = encryptSecret(parsed.apiKey)
        await tx.appSetting.upsert({
          where: { organizationId_key: { organizationId, key: BLOG_AI_KEYS.API_KEY } },
          update: { value: encryptedKey },
          create: { userId, organizationId, key: BLOG_AI_KEYS.API_KEY, value: encryptedKey },
        })
      }
    })

    logAuditAfterResponse(
      { userId, organizationId },
      {
        action: 'settings.blogAutomation.updated',
        entity: 'AppSetting',
        message: 'Updated AI blog automation settings',
      }
    )

    revalidatePath('/admin/blog')
    revalidatePath('/admin/blog/automation')
    return { success: true, data: { saved: true } }
  } catch (err) {
    const normalized = normalizeError(err, { operation: 'write' })
    return {
      success: false,
      error: normalized.message,
      code: normalized.code,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
    }
  }
}

export async function clearBlogAutomationApiKey(): Promise<ActionResult<{ cleared: boolean }>> {
  try {
    const authz = await requirePlatformBlogAutomationAdmin()
    if (!authz.ok || (!authz.ctx.isSuperAdmin && authz.ctx.role !== 'admin')) {
      return {
        success: false,
        error: authz.ok ? 'Forbidden' : authz.error,
        code: 'AUTHORIZATION_ERROR',
      }
    }
    demoGuard()

    const { userId, organizationId } = authz.ctx
    await withTenant(organizationId, (tx) =>
      tx.appSetting.upsert({
        where: { organizationId_key: { organizationId, key: BLOG_AI_KEYS.API_KEY } },
        update: { value: '' },
        create: { userId, organizationId, key: BLOG_AI_KEYS.API_KEY, value: '' },
      })
    )

    logAuditAfterResponse(
      { userId, organizationId },
      {
        action: 'settings.blogAutomation.updated',
        entity: 'AppSetting',
        message: 'Cleared AI blog automation API key',
      }
    )

    revalidatePath('/admin/blog/automation')
    return { success: true, data: { cleared: true } }
  } catch (err) {
    const normalized = normalizeError(err, { operation: 'write' })
    return {
      success: false,
      error: normalized.message,
      code: normalized.code,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
    }
  }
}

export type BlogAutomationActionResult<T> = ActionResult<T> & {
  errorCode?: string
}

export async function previewAiBlogPost(): Promise<BlogAutomationActionResult<DailyBlogTopic>> {
  try {
    const authz = await requirePlatformBlogAutomationAdmin()
    if (!authz.ok || (!authz.ctx.isSuperAdmin && authz.ctx.role !== 'admin')) {
      return {
        success: false,
        error: authz.ok ? 'Forbidden' : authz.error,
        code: 'AUTHORIZATION_ERROR',
      }
    }
    demoGuard()

    const { organizationId } = authz.ctx
    if (isDemoOrgOrMode(organizationId)) {
      return {
        success: false,
        error:
          'Blog AI generation is disabled in demo environments to prevent external API charges.',
        code: 'DEMO_READ_ONLY',
      }
    }

    const org = await withTenant(organizationId, (tx) =>
      tx.organization.findUnique({
        where: { id: organizationId },
        select: { name: true },
      })
    )

    const preview = await previewOrgAiBlogPost(organizationId, {
      workshopName: org?.name,
    })

    return { success: true, data: preview }
  } catch (err) {
    if (err instanceof BlogAutomationError) {
      return {
        success: false,
        error: err.message,
        code:
          err.errorCode === WRMS_PRO_ERR_429_OPENAI || err.errorCode === WRMS_PRO_ERR_429_INTERNAL
            ? 'RATE_LIMITED'
            : 'INTEGRATION_ERROR',
        errorCode: err.errorCode,
      }
    }
    const normalized = normalizeError(err, { operation: 'read', trustErrorMessages: false })
    return {
      success: false,
      error: err instanceof Error ? err.message : normalized.message,
      code: normalized.code,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
    }
  }
}

export async function generateAndPublishBlogPostNow(
  trigger: 'manual' | 'retry' = 'manual'
): Promise<BlogAutomationActionResult<{ slug: string; title?: string }>> {
  try {
    const authz = await requirePlatformBlogAutomationAdmin()
    if (!authz.ok || (!authz.ctx.isSuperAdmin && authz.ctx.role !== 'admin')) {
      return {
        success: false,
        error: authz.ok ? 'Forbidden' : authz.error,
        code: 'AUTHORIZATION_ERROR',
      }
    }
    demoGuard()

    const { userId, organizationId } = authz.ctx
    if (isDemoOrgOrMode(organizationId)) {
      return {
        success: false,
        error:
          'Blog AI generation is disabled in demo environments to prevent external API charges.',
        code: 'DEMO_READ_ONLY',
      }
    }

    const org = await withTenant(organizationId, (tx) =>
      tx.organization.findUnique({
        where: { id: organizationId },
        select: { name: true },
      })
    )

    const result = await generateAndPublishOrgBlogPost(organizationId, {
      force: true,
      requireAutoPublishEnabled: false,
      workshopName: org?.name,
      trigger,
    })

    if (!result.published || !result.slug) {
      const isRateLimit =
        result.errorCode === WRMS_PRO_ERR_429_INTERNAL ||
        result.errorCode === WRMS_PRO_ERR_429_OPENAI
      return {
        success: false,
        error:
          result.skippedReason ||
          'Could not generate an article. Verify your API key, Base URL, and Model name.',
        code: isRateLimit ? 'RATE_LIMITED' : 'INTEGRATION_ERROR',
        ...(result.errorCode ? { errorCode: result.errorCode } : {}),
      }
    }

    logAuditAfterResponse(
      { userId, organizationId },
      {
        action: 'blog.ai.publishedNow',
        entity: 'BlogPost',
        entityId: result.slug,
        message: `Generated and published blog article: ${result.title ?? result.slug}`,
      }
    )

    revalidatePath('/blog')
    revalidatePath(`/blog/${result.slug}`)
    revalidatePath('/admin/blog')
    revalidatePath('/admin/blog/automation')

    return { success: true, data: { slug: result.slug, title: result.title } }
  } catch (err) {
    if (err instanceof BlogAutomationError) {
      return {
        success: false,
        error: err.message,
        code:
          err.errorCode === WRMS_PRO_ERR_429_OPENAI || err.errorCode === WRMS_PRO_ERR_429_INTERNAL
            ? 'RATE_LIMITED'
            : 'INTEGRATION_ERROR',
        errorCode: err.errorCode,
      }
    }
    const normalized = normalizeError(err, { operation: 'write' })
    return {
      success: false,
      error: normalized.message,
      code: normalized.code,
      ...(normalized.reference ? { reference: normalized.reference } : {}),
    }
  }
}

export async function retryFailedBlogAutomationJob() {
  return generateAndPublishBlogPostNow('retry')
}

'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { demoGuard, isDemoOrgOrMode } from '@/lib/demo'
import { SECRET_MASK } from '@/lib/secret-settings'
import { encryptSecret } from '@/lib/secret-crypto'
import {
  ALL_BLOG_AI_KEYS,
  BLOG_AI_KEYS,
  DEFAULT_BLOG_AI_BASE_URL,
  DEFAULT_BLOG_AI_MODEL,
  blogAutomationSettingsSchema,
  type BlogAiProvider,
  type BlogAutomationSettingsInput,
} from '../Schema/blogAutomationSchema'
import { generateAndPublishOrgBlogPost } from '../Lib/dailyBlogQueue'

export type BlogAutomationSettingsView = {
  provider: BlogAiProvider
  baseUrl: string
  apiKey: string
  hasApiKey: boolean
  model: string
  autoPublish: boolean
  keywords: string
}

export async function getBlogAutomationSettings() {
  return withAuth<BlogAutomationSettingsView>(
    async ({ organizationId }) => {
      const rows = await withTenant(organizationId, (tx) =>
        tx.appSetting.findMany({
          where: { organizationId, key: { in: ALL_BLOG_AI_KEYS } },
          select: { key: true, value: true },
        })
      )
      const map = new Map(rows.map((r) => [r.key, r.value]))
      const rawProvider = map.get(BLOG_AI_KEYS.PROVIDER)
      const provider: BlogAiProvider =
        rawProvider === 'openai-compatible' ? 'openai-compatible' : 'openai'
      const hasApiKey = Boolean(map.get(BLOG_AI_KEYS.API_KEY))

      return {
        provider,
        baseUrl: map.get(BLOG_AI_KEYS.BASE_URL) || DEFAULT_BLOG_AI_BASE_URL,
        // Never expose stored encrypted or plaintext API key to the browser.
        apiKey: hasApiKey ? SECRET_MASK : '',
        hasApiKey,
        model: map.get(BLOG_AI_KEYS.MODEL) || DEFAULT_BLOG_AI_MODEL,
        autoPublish: map.get(BLOG_AI_KEYS.AUTO_PUBLISH) === 'true',
        keywords: map.get(BLOG_AI_KEYS.KEYWORDS) || '',
      }
    },
    {
      readOnly: true,
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function saveBlogAutomationSettings(input: BlogAutomationSettingsInput) {
  return withAuth(
    async ({ userId, organizationId }) => {
      demoGuard()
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

      revalidatePath('/settings/blog')
      revalidatePath('/admin/blog')
      return { saved: true }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: {
        action: 'settings.blogAutomation.updated',
        entity: 'AppSetting',
        message: 'Updated AI blog automation settings',
      },
    }
  )
}

export async function generateAndPublishBlogPostNow() {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      if (isDemoOrgOrMode(organizationId)) {
        throw new Error(
          'Blog AI generation is disabled in demo environments to prevent external API charges.'
        )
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
      })

      if (!result.published || !result.slug) {
        throw new Error(
          result.skippedReason ||
            'Could not generate an article. Verify your API key, Base URL, and Model name.'
        )
      }

      revalidatePath('/blog')
      revalidatePath(`/blog/${result.slug}`)
      revalidatePath('/admin/blog')

      return { slug: result.slug, title: result.title }
    },
    {
      requiredPermissions: [{ action: PermissionAction.UPDATE, subject: PermissionSubject.BLOG }],
      audit: ({ result }) => ({
        action: 'blog.ai.publishedNow',
        entity: 'BlogPost',
        entityId: result.slug ?? undefined,
        message: `Generated and published blog article: ${result.title ?? result.slug}`,
      }),
    }
  )
}

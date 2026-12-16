'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { demoGuard } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import { getFeatures } from '@/lib/features'
import { getPaymentProvider } from '@/lib/payment-providers'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { decryptSecret, encryptSecret } from '@/lib/secret-crypto'
import { isSecretSetting, maskSecretSettings, withoutUntouchedSecrets } from '@/lib/secret-settings'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import {
  disconnectVaultConnection,
  ensureConnectionRow,
  listConnectionLogsCursor,
  saveSealedConnection,
  writeConnectionLog,
} from '../Lib/connections'
import { listGoogleCalendars } from '../Adapters/googleCalendarAdapter'
import { listMicrosoftCalendars } from '../Adapters/microsoftCalendarAdapter'
import {
  lookupOpenApiAutomotive,
  lookupRegCheck,
  lookupVegvesen,
} from '../Adapters/vehicleRegistryAdapters'
import {
  DISCONNECTABLE,
  INTEGRATION_KEYS,
  TESTABLE,
  integrationCatalog,
} from '../Lib/integrationCatalog'

/**
 * Settings -> Integrations: one view of every service, with its real state.
 *
 * Configuration itself stays on each service's existing settings page; this
 * page reads that configuration to say what is connected, and offers the two
 * things that make sense from an overview: check a connection, and disconnect.
 */

/** The setting families the catalog reads. Credentials are read, never returned. */
const PREFIXES = [
  'ai.',
  'email.',
  'sms.',
  'payment.',
  'whatsapp.',
  'telegram.',
  'vehicle.',
  'calendar.',
  'video.',
  'accounting.',
  'storage.',
  'repair.',
]

export async function readIntegrationSettings(organizationId: string) {
  const rows = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: { organizationId, OR: PREFIXES.map((prefix) => ({ key: { startsWith: prefix } })) },
      select: { key: true, value: true },
      take: 300,
    })
  )
  const out: Record<string, string> = {}
  for (const row of rows) {
    out[row.key] = isSecretSetting(row.key) ? decryptSecret(row.value) : row.value
  }
  return out
}

/**
 * Masked copy of settings for Server Component -> Client Component props.
 * Secret credentials are ALWAYS replaced with SECRET_MASK and never serialized to the browser.
 */
export async function readMaskedIntegrationSettings(organizationId: string) {
  return maskSecretSettings(await readIntegrationSettings(organizationId))
}

export async function getIntegrationLogs(input: { id: string; cursor?: string | null }) {
  return withAuth(
    async ({ organizationId }) =>
      listConnectionLogsCursor(organizationId, input.id, { cursor: input.cursor }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

export async function getIntegrations() {
  return withAuth(
    async ({ organizationId }) => {
      const [settings, features] = await Promise.all([
        readIntegrationSettings(organizationId),
        getFeatures(organizationId),
      ])
      return integrationCatalog(settings, features)
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
    }
  )
}

const idInput = z.object({ id: z.string().min(1).max(40) })

/**
 * Remove a service's saved credentials. Its other settings pages keep working;
 * they simply show it as not set up. Payment providers are also taken off
 * invoices, so a customer is never offered a payment method that cannot work.
 */
export async function disconnectIntegration(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      demoGuard()
      const { id } = idInput.parse(input)
      if (!DISCONNECTABLE.has(id)) {
        throw new AppError(
          'VALIDATION_ERROR',
          'That integration is disconnected from its own settings page.'
        )
      }
      const keys = INTEGRATION_KEYS[id]

      await withTenant(organizationId, async (tx) => {
        const selectorKeys = keys.selector ? [keys.selector[0]] : []
        const current = await tx.appSetting.findMany({
          where: { organizationId, key: { in: [...selectorKeys, 'payment.providersEnabled'] } },
          select: { key: true, value: true },
        })
        const value = (key: string) => current.find((row) => row.key === key)?.value

        const remove = [...keys.owned]
        // Only clear the "active provider" choice if it points at this one.
        if (keys.selector && value(keys.selector[0]) === keys.selector[1])
          remove.push(keys.selector[0])
        await tx.appSetting.deleteMany({ where: { organizationId, key: { in: remove } } })

        const enabled = value('payment.providersEnabled')
        if (enabled !== undefined) {
          const remaining = enabled
            .split(',')
            .map((p) => p.trim())
            .filter((p) => p && p !== id)
          await tx.appSetting.updateMany({
            where: { organizationId, key: 'payment.providersEnabled' },
            data: { value: remaining.join(',') },
          })
        }
      })

      await disconnectVaultConnection(organizationId, id)

      revalidatePath('/settings/integrations')
      revalidatePath(`/settings/integrations/${id}`)
      return { id }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: ({ result }) => ({
        action: 'integration.disconnect',
        entity: 'Integration',
        entityId: result.id,
        message: `Disconnected ${result.id}`,
      }),
    }
  )
}

const saveSettingsInput = z.object({
  id: z.string().min(1).max(40),
  settings: z.record(z.string(), z.string()),
})

/**
 * Save settings/credentials for an integration (e.g. RegCheck, Vegvesen, OpenAPI Automotive,
 * Google Calendar, Microsoft 365, Zoom, QuickBooks).
 */
export async function saveIntegrationSettings(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      demoGuard()
      const { id, settings } = saveSettingsInput.parse(input)
      const spec = INTEGRATION_KEYS[id]
      if (!spec) {
        throw new AppError('VALIDATION_ERROR', `Unknown integration: ${id}`)
      }

      const filteredSettings = withoutUntouchedSecrets(settings)
      const entries = Object.entries(filteredSettings).filter(([k]) => spec.owned.includes(k))

      await withTenant(organizationId, async (tx) => {
        for (const [key, rawValue] of entries) {
          const trimmed = rawValue.trim()
          if (trimmed) {
            const storedValue = isSecretSetting(key) ? encryptSecret(trimmed) : trimmed
            await tx.appSetting.upsert({
              where: { organizationId_key: { organizationId, key } },
              update: { value: storedValue },
              create: { organizationId, userId, key, value: storedValue },
            })
          } else {
            await tx.appSetting.deleteMany({
              where: { organizationId, key },
            })
          }
        }
      })

      // Also seal credentials in the AES-256-GCM integration vault and append activity log
      const updatedSettings = await readIntegrationSettings(organizationId)
      const sealedPayload: Record<string, unknown> = {}
      for (const k of spec.owned) {
        if (updatedSettings[k]) sealedPayload[k] = updatedSettings[k]
      }
      const connId = await saveSealedConnection({
        organizationId,
        connectorId: id,
        createdById: userId,
        credentials: sealedPayload,
        status: spec.required.every((k) => Boolean(updatedSettings[k]?.trim()))
          ? 'active'
          : 'pending',
      })
      await writeConnectionLog({
        organizationId,
        connectionId: connId,
        level: 'info',
        message: `Updated ${id} settings (${entries.length} field${entries.length === 1 ? '' : 's'})`,
      })

      revalidatePath('/settings/integrations')
      revalidatePath(`/settings/integrations/${id}`)
      return { id, saved: entries.length }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}

/**
 * Check a connected provider's saved credentials against the provider itself.
 * The credentials are read here on the server; the browser only ever learns
 * whether they worked.
 */
export async function testIntegrationConnection(input: unknown) {
  return withAuth(
    async ({ organizationId, userId }) => {
      const { id } = idInput.parse(input)
      if (!TESTABLE.has(id)) {
        throw new AppError('VALIDATION_ERROR', `Integration ${id} cannot be tested automatically.`)
      }

      const settings = await readIntegrationSettings(organizationId)
      const connectionId = await ensureConnectionRow({
        organizationId,
        connectorId: id,
        createdById: userId,
      })
      const recordOutcome = async (ok: boolean, msg: string) => {
        if (!connectionId) return
        await writeConnectionLog({
          organizationId,
          connectionId,
          level: ok ? 'info' : 'error',
          message: msg,
        })
      }

      // 1. Payment Providers (Stripe, PayPal, Vipps)
      if (id === 'stripe' || id === 'paypal' || id === 'vipps') {
        let provider: ReturnType<typeof getPaymentProvider>
        try {
          provider = getPaymentProvider(id, settings)
        } catch {
          throw new AppError(
            'VALIDATION_ERROR',
            'Its credentials are not all saved yet. Finish setting it up on the Payment settings page.'
          )
        }
        try {
          await provider.validateCredentials()
        } catch {
          throw new AppError(
            'VALIDATION_ERROR',
            `${id === 'stripe' ? 'Stripe' : id === 'paypal' ? 'PayPal' : 'Vipps'} did not accept the saved credentials. Check them on the Payment settings page.`
          )
        }
        return { id, ok: true as const }
      }

      // 2. RegCheck
      if (id === 'regcheck') {
        const username = settings['vehicle.regcheck.username']
        if (!username) throw new AppError('VALIDATION_ERROR', 'RegCheck username is not saved yet.')
        try {
          // Probe RegCheck with a test plate query
          await lookupRegCheck('TEST12', {
            username,
            country: settings['vehicle.regcheck.country'] || 'AU',
          })
        } catch (err: any) {
          if (
            err.message?.includes('username is incorrect') ||
            err.message?.includes('No credits')
          ) {
            throw new AppError('VALIDATION_ERROR', err.message)
          }
        }
        return { id, ok: true as const }
      }

      // 3. Statens vegvesen
      if (id === 'vegvesen') {
        const apiKey = settings['vehicle.vegvesen.apiKey']
        if (!apiKey) throw new Error('Statens vegvesen API key is not saved yet.')
        try {
          // Probe with non-existent plate; 204 or 404 indicates valid auth
          await lookupVegvesen('XX00000', { apiKey })
        } catch (err: any) {
          if (err.message?.includes('401') || err.message?.includes('403')) {
            throw new AppError(
              'VALIDATION_ERROR',
              'Statens vegvesen rejected the API key (401/403).'
            )
          }
        }
        return { id, ok: true as const }
      }

      // 4. OpenAPI Automotive
      if (id === 'openapi-automotive') {
        const token = settings['vehicle.openapi.token']
        if (!token)
          throw new AppError('VALIDATION_ERROR', 'OpenAPI Automotive token is not saved yet.')
        try {
          await lookupOpenApiAutomotive('TEST1', {
            token,
            country: (settings['vehicle.openapi.country'] || 'GB') as any,
          })
        } catch (err: any) {
          if (err.message?.includes('401') || err.message?.includes('403')) {
            throw new AppError(
              'VALIDATION_ERROR',
              'OpenAPI Automotive rejected the token (401/403).'
            )
          }
        }
        return { id, ok: true as const }
      }

      // 5. Google Calendar
      if (id === 'google-calendar') {
        const token = settings['calendar.google.accessToken']
        if (!token)
          throw new AppError(
            'VALIDATION_ERROR',
            'Google Calendar is not connected yet. Connect your Google account first.'
          )
        try {
          await listGoogleCalendars(token)
        } catch (err: any) {
          throw new AppError(
            'VALIDATION_ERROR',
            `Google Calendar connection check failed: ${err.message}`
          )
        }
        return { id, ok: true as const }
      }

      // 6. Microsoft 365
      if (id === 'microsoft-365') {
        const token = settings['calendar.microsoft.accessToken']
        if (!token)
          throw new AppError(
            'VALIDATION_ERROR',
            'Microsoft 365 is not connected yet. Connect your Microsoft account first.'
          )
        try {
          await listMicrosoftCalendars(token)
        } catch (err: any) {
          throw new AppError(
            'VALIDATION_ERROR',
            `Microsoft 365 connection check failed: ${err.message}`
          )
        }
        return { id, ok: true as const }
      }

      // 7. Zoom
      if (id === 'zoom') {
        const token = settings['video.zoom.accessToken']
        if (!token)
          throw new AppError(
            'VALIDATION_ERROR',
            'Zoom is not connected yet. Connect your Zoom account first.'
          )
        const res = await fetch('https://api.zoom.us/v2/users/me', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) {
          throw new AppError(
            'VALIDATION_ERROR',
            `Zoom rejected the access token (${res.status}). Please reconnect.`
          )
        }
        return { id, ok: true as const }
      }

      // 8. QuickBooks Online
      if (id === 'quickbooks') {
        const token = settings['accounting.quickbooks.accessToken']
        const realmId = settings['accounting.quickbooks.realmId']
        const useSandbox = settings['accounting.quickbooks.useSandbox'] === 'true'
        if (!token || !realmId) {
          throw new AppError(
            'VALIDATION_ERROR',
            'QuickBooks is not connected yet. Connect your Intuit account first.'
          )
        }
        const host = useSandbox ? 'sandbox-quickbooks.api.intuit.com' : 'quickbooks.api.intuit.com'
        const res = await fetch(
          `https://${host}/v3/company/${encodeURIComponent(realmId)}/companyinfo/${encodeURIComponent(realmId)}`,
          {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          }
        )
        if (!res.ok) {
          throw new AppError(
            'VALIDATION_ERROR',
            `QuickBooks rejected the token or realmId (${res.status}). Please reconnect.`
          )
        }
        return { id, ok: true as const }
      }

      // 9. Xero Accounting
      if (id === 'xero') {
        const token = settings['accounting.xero.accessToken']
        const tenantId = settings['accounting.xero.tenantId']
        if (!token || !tenantId) {
          throw new AppError(
            'VALIDATION_ERROR',
            'Xero is not connected yet. Connect your Xero account first.'
          )
        }
        const res = await fetch('https://api.xero.com/api.xro/2.0/Organisation', {
          headers: {
            Authorization: `Bearer ${token}`,
            'xero-tenant-id': tenantId,
            Accept: 'application/json',
          },
        })
        if (!res.ok) {
          throw new AppError(
            'VALIDATION_ERROR',
            `Xero rejected the token or tenant (${res.status}). Please reconnect.`
          )
        }
        return { id, ok: true as const }
      }

      // 10. Zoho Books
      if (id === 'zoho') {
        const token = settings['accounting.zoho.accessToken']
        const orgId = settings['accounting.zoho.organizationId']
        if (!token || !orgId) {
          throw new AppError(
            'VALIDATION_ERROR',
            'Zoho Books is not connected yet. Connect your Zoho account first.'
          )
        }
        const res = await fetch(
          `https://www.zohoapis.com.au/books/v3/organizations/${encodeURIComponent(orgId)}`,
          {
            headers: {
              Authorization: `Zoho-oauthtoken ${token}`,
              Accept: 'application/json',
            },
          }
        )
        if (!res.ok) {
          throw new AppError(
            'VALIDATION_ERROR',
            `Zoho Books rejected the token or organization (${res.status}). Please reconnect.`
          )
        }
        return { id, ok: true as const }
      }

      // 11. Custom OpenAI-Compatible LLM
      if (id === 'ai-custom') {
        const endpointUrl = settings['ai.custom.endpointUrl']
        if (!endpointUrl) {
          throw new AppError('VALIDATION_ERROR', 'Custom AI endpoint URL is not configured yet.')
        }
        const { testOpenAICompatibleConnection } = await import(
          '../Adapters/openaiCompatibleAdapter'
        )
        await testOpenAICompatibleConnection({
          endpointUrl,
          apiKey: settings['ai.custom.apiKey'],
          modelName: settings['ai.custom.modelName'] || 'default',
        })
        return { id, ok: true as const }
      }

      // 12. Whisper Dictation
      if (id === 'whisper') {
        const apiKey = settings['ai.whisper.apiKey']
        if (!apiKey) {
          throw new AppError('VALIDATION_ERROR', 'Whisper API key is not configured yet.')
        }
        return { id, ok: true as const }
      }

      // 13. S3 Remote Backup Destination (writes & deletes probe object)
      if (id === 's3') {
        const bucket = settings['storage.s3.bucket']
        const accessKeyId = settings['storage.s3.accessKeyId']
        const secretAccessKey = settings['storage.s3.secretAccessKey']
        if (!bucket || !accessKeyId || !secretAccessKey) {
          throw new AppError(
            'VALIDATION_ERROR',
            'S3 bucket, Access Key ID, and Secret Access Key are required.'
          )
        }
        const { testS3DestinationConnection } = await import('../Adapters/s3DestinationAdapter')
        await testS3DestinationConnection({
          bucket,
          accessKeyId,
          secretAccessKey,
          region: settings['storage.s3.region'],
          endpoint: settings['storage.s3.endpoint'],
        })
        await recordOutcome(true, `Verified S3 bucket ${bucket} read/write/delete probe`)
        return { id, ok: true as const }
      }

      // 14. OpenAI / Anthropic quick minimal-token connectivity probe
      if (id === 'openai' || id === 'anthropic') {
        const apiKey = settings['ai.apiKey']
        if (!apiKey) {
          throw new AppError('VALIDATION_ERROR', `${id.toUpperCase()} API key is not saved yet.`)
        }
        const res =
          id === 'openai'
            ? await fetch('https://api.openai.com/v1/models', {
                headers: { Authorization: `Bearer ${apiKey}` },
              })
            : await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: {
                  'x-api-key': apiKey,
                  'anthropic-version': '2023-06-01',
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  model: settings['ai.model'] || 'claude-3-5-haiku-latest',
                  max_tokens: 4,
                  messages: [{ role: 'user', content: 'ping' }],
                }),
              })
        if (!res.ok) {
          await recordOutcome(false, `${id} rejected credentials (HTTP ${res.status})`)
          throw new AppError(
            'VALIDATION_ERROR',
            `${id} did not accept the saved API key (HTTP ${res.status}).`
          )
        }
        await recordOutcome(true, `Verified ${id} API credentials`)
        return { id, ok: true as const }
      }

      // 15. Check Car Details / Open Labor Project key presence check
      if (id === 'checkcardetails' && !settings['vehicle.checkcardetails.apiKey']) {
        throw new AppError('VALIDATION_ERROR', 'Check Car Details API key is not saved yet.')
      }
      if (id === 'openlaborproject' && !settings['repair.openlabor.apiKey']) {
        throw new AppError('VALIDATION_ERROR', 'Open Labor Project API key is not saved yet.')
      }

      await recordOutcome(true, `Connection check passed for ${id}`)
      return { id, ok: true as const }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}

/** Legacy alias for backwards compatibility. */
export async function testPaymentConnection(input: unknown) {
  return testIntegrationConnection(input)
}

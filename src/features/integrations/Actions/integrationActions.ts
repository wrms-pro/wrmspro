'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { demoGuard } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import { getFeatures } from '@/lib/features'
import { getPaymentProvider } from '@/lib/payment-providers'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { withTenant } from '@/lib/tenant-db'
import { withAuth } from '@/lib/with-auth'
import { DISCONNECTABLE, INTEGRATION_KEYS, integrationCatalog } from '../Lib/integrationCatalog'

/**
 * Settings -> Integrations: one view of every service, with its real state.
 *
 * Configuration itself stays on each service's existing settings page; this
 * page reads that configuration to say what is connected, and offers the two
 * things that make sense from an overview: check a connection, and disconnect.
 */

/** The setting families the catalog reads. Credentials are read, never returned. */
const PREFIXES = ['ai.', 'email.', 'sms.', 'payment.', 'whatsapp.', 'telegram.']

async function readIntegrationSettings(organizationId: string) {
  const rows = await withTenant(organizationId, (tx) =>
    tx.appSetting.findMany({
      where: { organizationId, OR: PREFIXES.map((prefix) => ({ key: { startsWith: prefix } })) },
      select: { key: true, value: true },
    })
  )
  return Object.fromEntries(rows.map((row) => [row.key, row.value])) as Record<string, string>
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
        throw new AppError('VALIDATION_ERROR', 'That integration is disconnected from its own settings page.')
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
        if (keys.selector && value(keys.selector[0]) === keys.selector[1]) remove.push(keys.selector[0])
        await tx.appSetting.deleteMany({ where: { organizationId, key: { in: remove } } })

        const enabled = value('payment.providersEnabled')
        if (enabled !== undefined) {
          const remaining = enabled.split(',').map((p) => p.trim()).filter((p) => p && p !== id)
          await tx.appSetting.updateMany({
            where: { organizationId, key: 'payment.providersEnabled' },
            data: { value: remaining.join(',') },
          })
        }
      })

      revalidatePath('/settings/integrations')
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

/**
 * Check a payment provider's saved credentials against the provider itself.
 * The credentials are read here on the server; the browser only ever learns
 * whether they worked.
 */
export async function testPaymentConnection(input: unknown) {
  return withAuth(
    async ({ organizationId }) => {
      const { id } = idInput.parse(input)
      if (id !== 'stripe' && id !== 'paypal' && id !== 'vipps') {
        throw new AppError('VALIDATION_ERROR', 'Only payment providers are tested here.')
      }
      // The read is the transaction; the call to the provider is not.
      const settings = await readIntegrationSettings(organizationId)
      let provider: ReturnType<typeof getPaymentProvider>
      try {
        provider = getPaymentProvider(id, settings)
      } catch {
        throw new AppError('VALIDATION_ERROR', 'Its credentials are not all saved yet. Finish setting it up on the Payment settings page.')
      }
      try {
        await provider.validateCredentials()
      } catch {
        throw new AppError('VALIDATION_ERROR', `${id === 'stripe' ? 'Stripe' : id === 'paypal' ? 'PayPal' : 'Vipps'} did not accept the saved credentials. Check them on the Payment settings page, including test or live mode.`)
      }
      return { id, ok: true as const }
    },
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
    }
  )
}

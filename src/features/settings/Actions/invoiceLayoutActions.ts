'use server'

import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { revalidatePath } from 'next/cache'
import { SETTING_KEYS } from '@/features/settings/Schema/settingsSchema'
import { readLayoutConfig } from '../Lib/readLayoutConfig'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import {
  type InvoiceLayoutConfig,
  invoiceLayoutConfigSchema,
  mergeWithDefaults,
  getDefaultInvoiceLayout,
} from '@/features/settings/Schema/invoiceLayoutSchema'

export async function getInvoiceLayoutConfig() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const setting = await tx.appSetting.findUnique({
          where: {
            organizationId_key: {
              organizationId,
              key: SETTING_KEYS.INVOICE_LAYOUT_CONFIG,
            },
          },
        })

        if (!setting?.value) {
          return getDefaultInvoiceLayout()
        }

        return mergeWithDefaults(readLayoutConfig(setting.value, 'invoice.layoutConfig'))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
      skipSubscriptionCheck: true,
    }
  )
}

export async function saveInvoiceLayoutConfig(config: InvoiceLayoutConfig) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const validated = invoiceLayoutConfigSchema.parse(config)
        const value = JSON.stringify(validated)

        await tx.appSetting.upsert({
          where: {
            organizationId_key: {
              organizationId,
              key: SETTING_KEYS.INVOICE_LAYOUT_CONFIG,
            },
          },
          update: { value },
          create: {
            userId,
            organizationId,
            key: SETTING_KEYS.INVOICE_LAYOUT_CONFIG,
            value,
          },
        })

        revalidatePath('/settings/templates')
        revalidatePath('/settings/invoice')
        return validated
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: () => ({
        action: 'settings.updateInvoiceLayout',
        entity: 'AppSetting',
        details: { key: 'settings_updateInvoiceLayout' },
      }),
    }
  )
}

export async function getQuoteLayoutConfig() {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const setting = await tx.appSetting.findUnique({
          where: {
            organizationId_key: {
              organizationId,
              key: SETTING_KEYS.QUOTE_LAYOUT_CONFIG,
            },
          },
        })

        if (!setting?.value) {
          return getDefaultInvoiceLayout()
        }

        return mergeWithDefaults(readLayoutConfig(setting.value, 'quote.layoutConfig'))
      }),
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.SETTINGS }],
      skipSubscriptionCheck: true,
    }
  )
}

export async function saveQuoteLayoutConfig(config: InvoiceLayoutConfig) {
  return withAuth(
    async ({ userId, organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const validated = invoiceLayoutConfigSchema.parse(config)
        const value = JSON.stringify(validated)

        await tx.appSetting.upsert({
          where: {
            organizationId_key: {
              organizationId,
              key: SETTING_KEYS.QUOTE_LAYOUT_CONFIG,
            },
          },
          update: { value },
          create: {
            userId,
            organizationId,
            key: SETTING_KEYS.QUOTE_LAYOUT_CONFIG,
            value,
          },
        })

        revalidatePath('/settings/templates')
        return validated
      }),
    {
      requiredPermissions: [
        { action: PermissionAction.UPDATE, subject: PermissionSubject.SETTINGS },
      ],
      audit: () => ({
        action: 'settings.updateQuoteLayout',
        entity: 'AppSetting',
        details: { key: 'settings_updateQuoteLayout' },
      }),
    }
  )
}

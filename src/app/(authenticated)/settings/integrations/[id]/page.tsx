import { notFound } from 'next/navigation'
import {
  getIntegrations,
  readIntegrationSettings,
} from '@/features/integrations/Actions/integrationActions'
import { INTEGRATION_KEYS } from '@/features/integrations/Lib/integrationCatalog'
import { getAuthContext } from '@/lib/get-auth-context'
import { IntegrationDetailClient } from './integration-detail-client'

export default async function IntegrationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const auth = await getAuthContext()
  if (!auth) notFound()

  const { id } = await params
  const res = await getIntegrations()
  if (!res.success || !res.data) notFound()

  const integration = res.data.find((i) => i.id === id)
  if (!integration) notFound()

  const allSettings = await readIntegrationSettings(auth.organizationId)
  const spec = INTEGRATION_KEYS[id]
  const ownedKeys = spec ? spec.owned : []

  const initialSettings: Record<string, string> = {}
  for (const k of ownedKeys) {
    initialSettings[k] = allSettings[k] || ''
  }

  return (
    <IntegrationDetailClient
      integration={integration}
      initialSettings={initialSettings}
      ownedKeys={ownedKeys}
    />
  )
}

import { notFound } from 'next/navigation'
import {
  getIntegrations,
  readMaskedIntegrationSettings,
} from '@/features/integrations/Actions/integrationActions'
import { listConnectionLogsCursor } from '@/features/integrations/Lib/connections'
import { INTEGRATION_KEYS } from '@/features/integrations/Lib/integrationCatalog'
import { getOAuthSpec } from '@/features/integrations/Lib/oauthPlatform'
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
  const [res, maskedAll, logsPage] = await Promise.all([
    getIntegrations(),
    readMaskedIntegrationSettings(auth.organizationId),
    listConnectionLogsCursor(auth.organizationId, id, { limit: 20 }),
  ])
  if (!res.success || !res.data) notFound()

  const integration = res.data.find((i) => i.id === id)
  if (!integration) notFound()

  const spec = INTEGRATION_KEYS[id]
  const ownedKeys = spec ? spec.owned : []

  const initialSettings: Record<string, string> = {}
  for (const k of ownedKeys) {
    initialSettings[k] = maskedAll[k] || ''
  }

  return (
    <IntegrationDetailClient
      integration={integration}
      initialSettings={initialSettings}
      ownedKeys={ownedKeys}
      hasOAuth={Boolean(getOAuthSpec(id))}
      initialLogs={logsPage.items}
      initialLogsCursor={logsPage.nextCursor}
    />
  )
}

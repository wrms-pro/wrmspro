import { notFound, redirect } from 'next/navigation'
import {
  getIntegrations,
  readIntegrationSettings,
} from '@/features/integrations/Actions/integrationActions'
import { getLayoutData } from '@/lib/get-layout-data'
import { IntegrationConfigForm } from './integration-config-form'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function IntegrationConfigPage({ params }: PageProps) {
  const { id } = await params
  const data = await getLayoutData()

  if (data.status === 'unauthenticated') redirect('/auth/sign-in')
  if (data.status === 'no-organization') redirect('/onboarding')

  const integrationsResult = await getIntegrations()
  if (!integrationsResult.success || !integrationsResult.data) {
    redirect('/settings/integrations')
  }

  const integration = integrationsResult.data.find((item) => item.id === id)
  if (!integration) {
    notFound()
  }

  const settings = await readIntegrationSettings(data.organizationId)

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <IntegrationConfigForm integration={integration} initialSettings={settings} />
    </div>
  )
}

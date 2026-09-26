import { getIntegrations } from '@/features/integrations/Actions/integrationActions'
import { IntegrationsSettings } from './integrations-settings'

export default async function IntegrationsSettingsPage() {
  const result = await getIntegrations()
  if (!result.success || !result.data) {
    return (
      <p className="text-sm text-muted-foreground" role="alert">
        {result.error || 'Integrations could not be loaded. Reload the page to try again.'}
      </p>
    )
  }
  return <IntegrationsSettings integrations={result.data} />
}

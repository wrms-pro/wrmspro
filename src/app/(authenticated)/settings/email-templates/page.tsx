import { getEmailTemplates } from '@/features/email/Actions/emailTemplateActions'
import { EmailTemplatesSettings } from './email-templates-settings'

export default async function EmailTemplatesSettingsPage() {
  const result = await getEmailTemplates()
  if (!result.success || !result.data) {
    return (
      <p className="text-sm text-muted-foreground" role="alert">
        {result.error || 'Email templates could not be loaded. Reload the page to try again.'}
      </p>
    )
  }
  return <EmailTemplatesSettings templates={result.data} />
}

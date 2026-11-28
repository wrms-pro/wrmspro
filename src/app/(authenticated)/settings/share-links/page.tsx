import { getShareLinkSettings } from '@/features/share-links/Actions/shareLinkActions'
import { ShareLinksClient } from './share-links-client'

export default async function ShareLinksSettingsPage() {
  const res = await getShareLinkSettings()
  const settings =
    res.success && res.data
      ? res.data
      : {
          defaultExpiryDays: 30,
          requireTermsAcceptance: false,
          allowCustomerPdfDownload: true,
          showConditionMapOnShare: true,
        }
  return <ShareLinksClient initialSettings={settings} />
}

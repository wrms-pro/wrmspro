import { redirect } from 'next/navigation'
import { getShareLinkSettings } from '@/features/share-links/Actions/shareLinkActions'
import { listShareLinks } from '@/features/share-links/Lib/listShareLinks.server'
import { getLayoutData } from '@/lib/get-layout-data'
import {
  ALL_SHARE_EXPIRY_SETTING_KEYS,
  readShareExpiryRules,
  type ShareExpiryRules,
} from '@/lib/share-expiry'
import { withTenant } from '@/lib/tenant-db'
import { ShareLinksClient } from './share-links-client'

export default async function ShareLinksSettingsPage() {
  const data = await getLayoutData()
  if (data.status === 'unauthenticated') redirect('/auth/sign-in')
  if (data.status === 'no-organization') redirect('/onboarding')

  const [res, expirySettingRows, initialPage] = await Promise.all([
    getShareLinkSettings(),
    withTenant(data.organizationId, (tx) =>
      tx.appSetting.findMany({
        where: {
          organizationId: data.organizationId,
          key: { in: ALL_SHARE_EXPIRY_SETTING_KEYS },
        },
        select: { key: true, value: true },
      })
    ),
    listShareLinks(data.organizationId, {
      status: 'active',
      kind: 'all',
      search: '',
      page: 1,
      pageSize: 50,
    }),
  ])

  const settings =
    res.success && res.data
      ? res.data
      : {
          defaultExpiryDays: 30,
          requireTermsAcceptance: false,
          allowCustomerPdfDownload: true,
          showConditionMapOnShare: true,
        }

  const ruleMap: Record<string, string> = {}
  for (const row of expirySettingRows) ruleMap[row.key] = row.value
  const initialRules: ShareExpiryRules = readShareExpiryRules(ruleMap)

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '')

  return (
    <ShareLinksClient
      initialSettings={settings}
      initialRules={initialRules}
      initialPage={initialPage}
      appUrl={appUrl}
    />
  )
}

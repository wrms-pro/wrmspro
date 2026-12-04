import { redirect } from 'next/navigation'
import { getLayoutData } from '@/lib/get-layout-data'
import { isDemoOrgOrMode } from '@/lib/demo'
import { getBlogAutomationSettings } from '@/features/blog/Actions/blogAutomationActions'
import { BlogAutomationSettings } from '@/features/blog/Components/BlogAutomationSettings'

export const dynamic = 'force-dynamic'

export default async function BlogSettingsPage() {
  const layout = await getLayoutData()

  if (layout.status === 'unauthenticated') redirect('/auth/sign-in')
  if (layout.status === 'no-organization') redirect('/onboarding')

  const result = await getBlogAutomationSettings()
  if (!result.success || !result.data) {
    return (
      <p className="text-sm text-muted-foreground" role="alert">
        {result.error || 'Blog automation settings could not be loaded.'}
      </p>
    )
  }

  return (
    <BlogAutomationSettings initial={result.data} isDemo={isDemoOrgOrMode(layout.organizationId)} />
  )
}

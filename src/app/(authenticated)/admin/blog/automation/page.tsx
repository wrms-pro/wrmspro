import { redirect } from 'next/navigation'
import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'
import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { getCachedUserFlags } from '@/lib/cached-user'
import { isDemoOrgOrMode } from '@/lib/demo'
import { isPlatformBlogAutomationAdmin } from '@/features/blog/Lib/blogAdminAuth'
import { getBlogAutomationSettings } from '@/features/blog/Actions/blogAutomationActions'
import { BlogAutomationSettings } from '@/features/blog/Components/BlogAutomationSettings'
import { Button } from '@/components/ui/button'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'AI Blog Automation | Admin Panel',
}

export default async function AdminBlogAutomationPage() {
  const session = await getCachedSession()
  if (!session?.user?.id) redirect('/auth/sign-in')

  const [user, membership] = await Promise.all([
    getCachedUserFlags(session.user.id),
    getCachedMembership(session.user.id),
  ])

  const isAllowed = isPlatformBlogAutomationAdmin({
    isSuperAdmin: user?.isSuperAdmin,
    membership,
  })

  if (!isAllowed) {
    return (
      <div
        role="alert"
        data-testid="admin-blog-automation-forbidden"
        className="mx-auto max-w-lg rounded-2xl border border-destructive/30 bg-card p-8 text-center"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive-text">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold">403 — Access Restricted</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          AI Blog Automation settings and API keys are restricted to platform administrators.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/blog">Back to Blog Management</Link>
          </Button>
        </div>
      </div>
    )
  }

  const result = await getBlogAutomationSettings()
  if (!result.success || !result.data) {
    return (
      <p className="text-sm text-muted-foreground" role="alert">
        {result.error || 'AI blog automation settings could not be loaded.'}
      </p>
    )
  }

  return (
    <BlogAutomationSettings
      initial={result.data}
      isDemo={isDemoOrgOrMode(membership?.organizationId)}
    />
  )
}

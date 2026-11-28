import { redirect } from 'next/navigation'
import { getLayoutData } from '@/lib/get-layout-data'
import { getCachedMembership } from '@/lib/cached-session'
import { PermissionAction, PermissionSubject, resolveAuthorization } from '@/lib/permissions'
import { listAdminBlogPosts, seedDefaultBlogPosts } from '@/features/blog/Actions/blogActions'
import { BlogClient } from './blog-client'

export const metadata = {
  title: 'Blog Management',
}

export default async function BlogPage() {
  const data = await getLayoutData()

  if (data.status !== 'ok') {
    redirect('/auth/sign-in')
  }

  const organizationId = data.organizationId
  if (!organizationId) {
    redirect('/onboarding')
  }

  const isOwnerOrAdmin =
    data.role === 'owner' || data.role === 'admin' || data.role === 'super_admin'

  // Verify Blog view authorization
  if (!isOwnerOrAdmin) {
    const membership = await getCachedMembership(data.userId)
    const authResult = resolveAuthorization(membership, [
      { action: PermissionAction.READ, subject: PermissionSubject.BLOG },
    ])
    if (!authResult.allowed) {
      redirect('/dashboard')
    }
  }

  // Seed default Australian workshop articles if this organization has none yet
  await seedDefaultBlogPosts(organizationId)

  const result = await listAdminBlogPosts()
  const items = result.success && result.data ? result.data.items : []
  const counts =
    result.success && result.data
      ? (result.data.counts as {
          all: number
          published: number
          scheduled: number
          draft: number
          archived: number
        })
      : { all: 0, published: 0, scheduled: 0, draft: 0, archived: 0 }

  return (
    <div className="flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
      <BlogClient initialPosts={items} counts={counts} />
    </div>
  )
}

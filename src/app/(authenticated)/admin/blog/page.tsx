import { listAdminBlogPosts } from '@/features/blog/Actions/blogActions'
import { BlogClient } from '@/app/(authenticated)/blog-admin/blog-client'
import { getCachedMembership, getCachedSession } from '@/lib/cached-session'
import { getCachedUserFlags } from '@/lib/cached-user'
import {
  canAccessAdminBlogContent,
  isPlatformBlogAutomationAdmin,
} from '@/features/blog/Lib/blogAdminAuth'
import { redirect } from 'next/navigation'

export const metadata = {
  title: 'Blog Management | Admin Panel',
}

export default async function AdminBlogPage() {
  const session = await getCachedSession()
  if (!session?.user?.id) redirect('/auth/sign-in')

  const [user, membership] = await Promise.all([
    getCachedUserFlags(session.user.id),
    getCachedMembership(session.user.id),
  ])
  const authInput = { isSuperAdmin: user?.isSuperAdmin, membership }

  if (!canAccessAdminBlogContent(authInput)) {
    redirect('/dashboard')
  }

  const canManageAutomation = isPlatformBlogAutomationAdmin(authInput)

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
    <div className="flex-1 space-y-6">
      <BlogClient initialPosts={items} counts={counts} canManageAutomation={canManageAutomation} />
    </div>
  )
}

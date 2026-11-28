import { notFound, redirect } from 'next/navigation'
import { getLayoutData } from '@/lib/get-layout-data'
import { getCachedMembership } from '@/lib/cached-session'
import { PermissionAction, PermissionSubject, resolveAuthorization } from '@/lib/permissions'
import { getAdminBlogPost, getBlogCategories } from '@/features/blog/Actions/blogActions'
import { BlogEditor } from '@/features/blog/Components/BlogEditor'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (id === 'new') return { title: 'New Article' }
  const res = await getAdminBlogPost(id)
  const post = res.success && res.data ? res.data : null
  return { title: post ? `Edit: ${post.title}` : 'Edit Article' }
}

export default async function BlogPostEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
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

  let post = null
  if (id !== 'new') {
    const res = await getAdminBlogPost(id)
    if (!res.success || !res.data) notFound()
    post = res.data
  }

  const catRes = await getBlogCategories()
  const categories = catRes.success && catRes.data ? catRes.data : []

  return (
    <div className="flex-1 space-y-6 p-4 sm:p-6 lg:p-8">
      <BlogEditor initialData={post} categories={categories} />
    </div>
  )
}

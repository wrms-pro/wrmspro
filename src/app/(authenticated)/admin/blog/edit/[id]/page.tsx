import { notFound } from 'next/navigation'
import { getAdminBlogPost, getBlogCategories } from '@/features/blog/Actions/blogActions'
import { BlogEditor } from '@/features/blog/Components/BlogEditor'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (id === 'new') return { title: 'New Article | Admin Panel' }
  const res = await getAdminBlogPost(id)
  const post = res.success && res.data ? res.data : null
  return { title: post ? `Edit: ${post.title} | Admin Panel` : 'Edit Article | Admin Panel' }
}

export default async function AdminBlogPostEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  let post = null
  if (id !== 'new') {
    const res = await getAdminBlogPost(id)
    if (!res.success || !res.data) notFound()
    post = res.data
  }

  const catRes = await getBlogCategories()
  const categories = catRes.success && catRes.data ? catRes.data : []

  return (
    <div className="flex-1 space-y-6">
      <BlogEditor initialData={post} categories={categories} />
    </div>
  )
}

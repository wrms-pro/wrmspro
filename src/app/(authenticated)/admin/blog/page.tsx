import { listAdminBlogPosts } from '@/features/blog/Actions/blogActions'
import { BlogClient } from '@/app/(authenticated)/blog-admin/blog-client'

export const metadata = {
  title: 'Blog Management | Admin Panel',
}

export default async function AdminBlogPage() {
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
      <BlogClient initialPosts={items} counts={counts} />
    </div>
  )
}

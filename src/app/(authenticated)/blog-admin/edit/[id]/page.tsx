import { redirect } from 'next/navigation'

export default async function BlogAdminEditRedirect({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  redirect(`/admin/blog/edit/${id}`)
}

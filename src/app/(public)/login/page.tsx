import { redirect } from 'next/navigation'
import { safeInternalPath } from '@/lib/safe-redirect'

export const dynamic = 'force-dynamic'

export default async function LoginRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string; redirect?: string }>
}) {
  const params = await searchParams
  const target = params.returnTo ?? params.redirect
  if (target) {
    redirect(`/auth/sign-in?redirect=${encodeURIComponent(safeInternalPath(target))}`)
  }
  redirect('/auth/sign-in')
}

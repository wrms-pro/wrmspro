import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { headers } from 'next/headers'
import { getCachedSession } from '@/lib/cached-session'
import { db } from '@/lib/db'
import { isBloggerRole } from '@/lib/permissions'
import { isPlatformBlogAutomationAdmin } from '@/features/blog/Lib/blogAdminAuth'
import { PageHeader } from '@/components/page-header'
import { AdminNav } from './admin-nav'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [session, headersList] = await Promise.all([getCachedSession(), headers()])

  if (!session?.user?.id) redirect('/auth/sign-in')

  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { isSuperAdmin: true },
  })

  const member = await db.organizationMember.findFirst({
    where: { userId: session.user.id },
    include: {
      customRole: {
        include: {
          permissions: { select: { action: true, subject: true } },
        },
      },
    },
  })

  const isSuperAdmin = Boolean(user?.isSuperAdmin)
  const isBlogAutomationAdmin = isPlatformBlogAutomationAdmin({
    isSuperAdmin,
    membership: member,
  })
  const isBlogger = isBloggerRole(member)

  // Workshop Owners (`role: 'owner'`) and non-admin Staff are NOT admitted into /admin
  // unless they hold Super Admin, explicit Admin (`role: 'admin'`), or Blogger access.
  if (!isBlogAutomationAdmin && !isBlogger) {
    redirect('/dashboard')
  }

  // Dedicated Bloggers may access blog content management (`/admin/blog`, `/admin/blog/edit/*`)
  // ONLY — never `/admin/blog/automation` or platform admin sections.
  const pathname = headersList.get('x-pathname') || ''
  if (isBlogger && !isBlogAutomationAdmin && pathname && !pathname.startsWith('/admin/blog')) {
    redirect('/admin/blog')
  }

  const t = await getTranslations('admin')

  return (
    <div className="flex h-[calc(100svh-3.5rem-env(safe-area-inset-bottom))] md:h-svh flex-col">
      <PageHeader />
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 pt-0">
        <div className="shrink-0">
          <h1 className="text-3xl font-bold tracking-tight">{t('layout.title')}</h1>
          <p className="mt-1 text-muted-foreground">{t('layout.description')}</p>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-6 md:flex-row">
          <aside className="w-full shrink-0 overflow-y-auto md:w-56 lg:w-64">
            <AdminNav
              isSuperAdmin={isSuperAdmin}
              isBlogAutomationAdmin={isBlogAutomationAdmin}
              isBlogger={isBlogger}
            />
          </aside>
          <div className="min-w-0 flex-1 overflow-y-auto pb-8">{children}</div>
        </div>
      </div>
    </div>
  )
}

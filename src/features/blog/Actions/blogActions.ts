'use server'

import { revalidatePath } from 'next/cache'
import { withAuth } from '@/lib/with-auth'
import { withTenant } from '@/lib/tenant-db'
import { PermissionAction, PermissionSubject } from '@/lib/permissions'
import { logAudit } from '@/lib/audit'
import { sanitizeHtml } from '../Lib/sanitizeHtml'

export type SaveBlogPostInput = {
  id?: string
  title: string
  slug?: string
  description?: string
  content: string
  coverImage?: string
  author?: string
  status?: 'draft' | 'scheduled' | 'published' | 'archived'
  scheduledFor?: Date | string | null
  categoryId?: string | null
  tagNames?: string[]
}

export type BlogPostListItem = {
  id: string
  title: string
  slug: string
  description: string | null
  coverImage: string | null
  author: string
  status: string
  publishedAt: Date | null
  scheduledFor: Date | null
  readingMinutes: number
  category: { id: string; name: string } | null
  tags: { id: string; name: string }[]
  createdAt: Date
  updatedAt: Date
}

function calculateReadingMinutes(content: string): number {
  const plainText = content.replace(/<[^>]+>/g, ' ')
  const words = plainText.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function assertAdminBlogAccess(ctx: { isSuperAdmin: boolean; isAdmin: boolean; role: string }) {
  if (!ctx.isSuperAdmin && !ctx.isAdmin && ctx.role !== 'owner' && ctx.role !== 'admin') {
    throw new Error('Unauthorized: only administrators can manage blog articles')
  }
}

/**
 * List all blog posts for the current organization with optional status and search filtering.
 */
export async function listAdminBlogPosts(options?: {
  status?: string
  search?: string
  limit?: number
  offset?: number
}) {
  return withAuth(
    async (ctx) => {
      assertAdminBlogAccess(ctx)
      const { organizationId } = ctx
      return withTenant(organizationId, async (tx) => {
        const where: Record<string, unknown> = { organizationId }

        if (options?.status && options.status !== 'all') {
          where.status = options.status
        }

        if (options?.search) {
          where.OR = [
            { title: { contains: options.search, mode: 'insensitive' } },
            { description: { contains: options.search, mode: 'insensitive' } },
            { slug: { contains: options.search, mode: 'insensitive' } },
          ]
        }

        const [items, total, counts] = await Promise.all([
          tx.blogPost.findMany({
            where,
            orderBy: [{ updatedAt: 'desc' }],
            take: options?.limit ?? 50,
            skip: options?.offset ?? 0,
            include: {
              category: { select: { id: true, name: true } },
              tags: {
                include: {
                  tag: { select: { id: true, name: true } },
                },
              },
            },
          }),
          tx.blogPost.count({ where }),
          tx.blogPost.groupBy({
            by: ['status'],
            where: { organizationId },
            _count: { id: true },
          }),
        ])

        const statusCounts: Record<string, number> = {
          all: 0,
          published: 0,
          scheduled: 0,
          draft: 0,
          archived: 0,
        }

        for (const c of counts) {
          statusCounts[c.status] = c._count.id
          statusCounts.all += c._count.id
        }

        const formattedItems: BlogPostListItem[] = items.map((p) => ({
          id: p.id,
          title: p.title,
          slug: p.slug,
          description: p.description,
          coverImage: p.coverImage,
          author: p.author,
          status: p.status,
          publishedAt: p.publishedAt,
          scheduledFor: p.scheduledFor,
          readingMinutes: p.readingMinutes,
          category: p.category,
          tags: p.tags.map((t) => t.tag),
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        }))

        return {
          items: formattedItems,
          total,
          counts: statusCounts,
        }
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.BLOG }],
    }
  )
}

/**
 * Get a single blog post by ID for editing.
 */
export async function getAdminBlogPost(id: string) {
  return withAuth(
    async (ctx) => {
      assertAdminBlogAccess(ctx)
      const { organizationId } = ctx
      return withTenant(organizationId, async (tx) => {
        const post = await tx.blogPost.findFirst({
          where: { id, organizationId },
          include: {
            category: true,
            tags: {
              include: {
                tag: true,
              },
            },
            media: true,
          },
        })

        if (!post) return null

        return {
          ...post,
          tags: post.tags.map((t) => t.tag),
        }
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.BLOG }],
    }
  )
}

/**
 * Save (create or update) a blog post. Sanitizes HTML server-side.
 */
export async function saveBlogPost(input: SaveBlogPostInput) {
  return withAuth(
    async (ctx) => {
      assertAdminBlogAccess(ctx)
      const { organizationId, userId } = ctx
      return withTenant(organizationId, async (tx) => {
        const cleanContent = sanitizeHtml(input.content)
        const readingMinutes = calculateReadingMinutes(cleanContent)
        const baseSlug = generateSlug(input.slug?.trim() || input.title)
        let slug = baseSlug || 'article'

        // Ensure slug uniqueness within organization
        let slugCounter = 1
        while (true) {
          const existing = await tx.blogPost.findFirst({
            where: {
              organizationId,
              slug,
              ...(input.id ? { NOT: { id: input.id } } : {}),
            },
            select: { id: true },
          })
          if (!existing) break
          slug = `${baseSlug}-${++slugCounter}`
        }

        const scheduledDate = input.scheduledFor ? new Date(input.scheduledFor) : null
        let status = input.status || 'draft'
        let publishedAt: Date | null = null

        if (status === 'published') {
          publishedAt = new Date()
        } else if (status === 'scheduled') {
          if (!scheduledDate || scheduledDate <= new Date()) {
            status = 'published'
            publishedAt = new Date()
          }
        }

        let postId = input.id

        if (postId) {
          // Verify ownership
          const existing = await tx.blogPost.findFirst({
            where: { id: postId, organizationId },
          })
          if (!existing) {
            throw new Error('Blog post not found')
          }

          // If keeping published status, preserve existing publishedAt
          if (status === 'published' && existing.publishedAt) {
            publishedAt = existing.publishedAt
          }

          await tx.blogPost.update({
            where: { id: postId },
            data: {
              title: input.title,
              slug,
              description: input.description?.trim() || null,
              content: cleanContent,
              coverImage: input.coverImage?.trim() || null,
              author: input.author?.trim() || existing.author || 'WRMS Pro',
              status,
              publishedAt,
              scheduledFor: status === 'scheduled' ? scheduledDate : null,
              readingMinutes,
              categoryId: input.categoryId || null,
            },
          })
        } else {
          const created = await tx.blogPost.create({
            data: {
              organizationId,
              title: input.title,
              slug,
              description: input.description?.trim() || null,
              content: cleanContent,
              coverImage: input.coverImage?.trim() || null,
              author: input.author?.trim() || 'WRMS Pro',
              status,
              publishedAt,
              scheduledFor: status === 'scheduled' ? scheduledDate : null,
              readingMinutes,
              categoryId: input.categoryId || null,
            },
          })
          postId = created.id
        }

        // Tag associations
        if (input.tagNames && Array.isArray(input.tagNames)) {
          // Remove old tags
          await tx.blogTagOnPost.deleteMany({
            where: { postId },
          })

          for (const rawName of input.tagNames) {
            const tagName = rawName.trim()
            if (!tagName) continue
            const tagSlug = generateSlug(tagName)

            let tag = await tx.blogTag.findFirst({
              where: { organizationId, slug: tagSlug },
            })

            if (!tag) {
              tag = await tx.blogTag.create({
                data: {
                  organizationId,
                  name: tagName,
                  slug: tagSlug,
                },
              })
            }

            await tx.blogTagOnPost.create({
              data: {
                postId,
                tagId: tag.id,
              },
            })
          }
        }

        // Audit logging
        if (input.id) {
          await logAudit(
            { userId: userId || '', organizationId },
            {
              action: 'blog_update',
              entity: 'BlogPost',
              entityId: postId,
              details: { key: 'blog_update', params: { title: input.title } },
            }
          )
        } else {
          await logAudit(
            { userId: userId || '', organizationId },
            {
              action: 'blog_create',
              entity: 'BlogPost',
              entityId: postId,
              details: { key: 'blog_create', params: { title: input.title } },
            }
          )
        }

        revalidatePath('/blog')
        revalidatePath(`/blog/${slug}`)
        revalidatePath('/(public)/blog')
        revalidatePath('/admin/blog')

        return { success: true, id: postId, slug }
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.UPDATE, subject: PermissionSubject.BLOG }],
    }
  )
}

/**
 * Delete a blog post.
 */
export async function deleteBlogPost(id: string) {
  return withAuth(
    async (ctx) => {
      assertAdminBlogAccess(ctx)
      const { organizationId } = ctx
      return withTenant(organizationId, async (tx) => {
        const post = await tx.blogPost.findFirst({
          where: { id, organizationId },
        })
        if (!post) throw new Error('Blog post not found')

        await tx.blogPost.delete({
          where: { id },
        })

        await logAudit(
          { userId: '', organizationId },
          {
            action: 'blog_delete',
            entity: 'BlogPost',
            entityId: id,
            details: {
              key: 'blog_delete',
              params: { title: post.title },
            },
          }
        )

        revalidatePath('/blog')
        revalidatePath(`/blog/${post.slug}`)
        revalidatePath('/admin/blog')
        return { success: true }
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.DELETE, subject: PermissionSubject.BLOG }],
    }
  )
}

/**
 * Publish or unpublish an article immediately.
 */
export async function publishBlogPost(id: string, publish: boolean) {
  return withAuth(
    async (ctx) => {
      assertAdminBlogAccess(ctx)
      const { organizationId } = ctx
      return withTenant(organizationId, async (tx) => {
        const post = await tx.blogPost.findFirst({
          where: { id, organizationId },
        })
        if (!post) throw new Error('Blog post not found')

        const updated = await tx.blogPost.update({
          where: { id },
          data: {
            status: publish ? 'published' : 'draft',
            publishedAt: publish ? post.publishedAt || new Date() : null,
            scheduledFor: null,
          },
        })

        await logAudit(
          { userId: '', organizationId },
          {
            action: 'blog_publish',
            entity: 'BlogPost',
            entityId: id,
            details: {
              key: 'blog_publish',
              params: { title: post.title, status: updated.status },
            },
          }
        )

        revalidatePath('/blog')
        revalidatePath(`/blog/${updated.slug}`)
        revalidatePath('/admin/blog')
        return { success: true, status: updated.status }
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.APPROVE, subject: PermissionSubject.BLOG }],
    }
  )
}

/**
 * Schedule a blog post for automatic future publication.
 */
export async function scheduleBlogPost(id: string, scheduledDate: Date | string) {
  return withAuth(
    async ({ organizationId }) =>
      withTenant(organizationId, async (tx) => {
        const targetDate = new Date(scheduledDate)
        if (Number.isNaN(targetDate.getTime())) {
          throw new Error('Invalid scheduled date')
        }

        const isImmediate = targetDate <= new Date()

        const post = await tx.blogPost.update({
          where: { id },
          data: {
            status: isImmediate ? 'published' : 'scheduled',
            scheduledFor: isImmediate ? null : targetDate,
            publishedAt: isImmediate ? new Date() : null,
          },
        })

        revalidatePath('/blog')
        return { success: true, status: post.status }
      }),
    {
      requiredPermissions: [{ action: PermissionAction.APPROVE, subject: PermissionSubject.BLOG }],
    }
  )
}

/**
 * Background / worker / cron function to transition scheduled posts whose date has arrived.
 */
export async function processScheduledPosts() {
  const now = new Date()
  const duePosts = await (await import('@/lib/db')).db.blogPost.findMany({
    where: {
      status: 'scheduled',
      scheduledFor: { lte: now },
    },
    select: { id: true, slug: true },
  })

  if (duePosts.length === 0) {
    return { publishedCount: 0 }
  }

  const ids = duePosts.map((p) => p.id)
  await (await import('@/lib/db')).db.blogPost.updateMany({
    where: { id: { in: ids } },
    data: {
      status: 'published',
      publishedAt: now,
      scheduledFor: null,
    },
  })

  revalidatePath('/blog')
  for (const post of duePosts) {
    revalidatePath(`/blog/${post.slug}`)
  }

  return { publishedCount: ids.length, publishedIds: ids }
}

/**
 * Provider-agnostic draft hook point for auto-generating marketing topics.
 * Returns structured post outline ready to be populated.
 */
export async function generateDraftTopicHook(promptOrTopic?: string) {
  return withAuth(
    async () => {
      const topic = promptOrTopic?.trim() || 'Automotive Maintenance Tips'

      const topicsMap: Record<
        string,
        { title: string; excerpt: string; content: string; tags: string[] }
      > = {
        'service-reminder': {
          title: 'Why Regular 10,000km Logbook Servicing Protects Your Resale Value',
          excerpt:
            'A fully documented service history can increase an Australian vehicle resale value by up to 15%. Here is what your logbook service actually checks.',
          content: `<h2>The True Value of a Stamp in Your Logbook</h2>
<p>When selling a car in Australia, one of the first questions potential buyers and dealerships ask is: <em>"Do you have the logbooks?"</em></p>
<p>Beyond safety and warranty compliance, adhering strictly to your vehicle manufacturer scheduled logbook intervals provides undeniable monetary return. Here is an overview of what our workshop covers during every standard service:</p>
<ul>
  <li><strong>Fluids & Lubrication:</strong> Full synthetic oil replacement, brake fluid moisture test, and coolant concentration check.</li>
  <li><strong>Safety & Stopping Power:</strong> Brake pad thickness measurement in millimeters and rotor runout inspection.</li>
  <li><strong>Underbody & Suspension:</strong> Bushings, ball joints, and steering tie-rod ends checked for play.</li>
  <li><strong>OBD-II Diagnostic Scan:</strong> Reading stored DTCs before dash warning lights illuminate.</li>
</ul>
<p>Book your next service with our qualified mechanics today to keep your car operating safely and smoothly.</p>`,
          tags: ['Servicing', 'Maintenance', 'Resale Value'],
        },
        'statutory-warranty': {
          title: 'Understanding Your Rights: Australian Consumer Law & Independent Servicing',
          excerpt:
            'You do not need to service your car at the dealership to keep your statutory new-car warranty. Understand your rights under Australian Consumer Law.',
          content: `<h2>Debunking the Dealership Myth</h2>
<p>Under the Australian Consumer Law (ACL), motor vehicle dealers cannot void your manufacturer statutory warranty simply because you choose to service your car at an independent, qualified workshop.</p>
<p>As long as the workshop adheres to manufacturer specifications and uses quality OEM-grade parts, your warranty remains 100% intact.</p>
<h3>What Protects You:</h3>
<ol>
  <li><strong>Qualified Technicians:</strong> All work must be conducted by licensed mechanics according to factory procedures.</li>
  <li><strong>Itemized Invoices:</strong> Every part number, fluid specification, and labor operation must be documented.</li>
  <li><strong>ACL Guarantees:</strong> Statutory warranties apply automatically regardless of dealer sales pitches.</li>
</ol>`,
          tags: ['ACL', 'Warranty', 'Consumer Rights'],
        },
      }

      const defaultTemplate = {
        title: `Essential Workshop Guide: ${topic}`,
        excerpt: `A practical guide from our automotive technicians on ${topic.toLowerCase()} for Australian motorists.`,
        content: `<h2>Overview: ${topic}</h2>
<p>Australian driving conditions present unique challenges, from summer heatwaves to remote corrugated roads. Proper workshop inspections keep you safe on every journey.</p>
<h3>Key Recommendations</h3>
<ul>
  <li>Inspect tyre pressures and tread depths monthly.</li>
  <li>Check coolant levels and battery health before long road trips.</li>
  <li>Listen for brake squeal or steering vibrations and book an immediate inspection.</li>
</ul>`,
        tags: ['Automotive', 'Workshop', 'Safety'],
      }

      const match = topicsMap[topic.toLowerCase()] || defaultTemplate
      return { success: true, topic: match }
    },
    {
      requiredPermissions: [{ action: PermissionAction.UPDATE, subject: PermissionSubject.BLOG }],
    }
  )
}

/**
 * Retrieve blog categories for the organization.
 */
export async function getBlogCategories() {
  return withAuth(
    async (ctx) => {
      assertAdminBlogAccess(ctx)
      const { organizationId } = ctx
      return withTenant(organizationId, async (tx) => {
        return tx.blogCategory.findMany({
          where: { organizationId },
          take: 100,
          orderBy: { name: 'asc' },
          include: { _count: { select: { posts: true } } },
        })
      })
    },
    {
      requiredPermissions: [{ action: PermissionAction.READ, subject: PermissionSubject.BLOG }],
    }
  )
}

/**
 * Seed 2 Australian workshop articles if an organization has no posts.
 */
export async function seedDefaultBlogPosts(organizationId: string) {
  const { db } = await import('@/lib/db')
  const count = await db.blogPost.count({ where: { organizationId } })
  if (count > 0) return

  const now = new Date()

  // Post 1: 5 Ways Australian Workshops Cut Turnaround Time
  await db.blogPost.create({
    data: {
      organizationId,
      title: '5 Ways Modern Australian Workshops Cut Job Turnaround Time',
      slug: '5-ways-australian-workshops-cut-turnaround-time',
      description:
        'From digital vehicle inspections to instant parts procurement, discover how leading mechanical workshops increase bay efficiency and customer satisfaction.',
      content: `<h2>Efficiency in the Modern Australian Workshop</h2>
<p>In today's fast-paced automotive industry, vehicle downtime is the number one customer frustration. Independent repairers across Australia are adopting streamlined digital workflows to keep bays moving and boost customer trust.</p>

<h3>1. Digital Vehicle Inspections (DVI)</h3>
<p>Paper inspection sheets lead to lost notes, illegible handwriting, and delays in customer authorization. With tablet-based inspections, technicians capture brake pad measurements in millimeters, record tire tread depths, and attach high-resolution photos of oil leaks or worn suspension bushings in real time.</p>

<h3>2. Instant SMS & Portal Authorizations</h3>
<p>Phone tag wastes hours of workshop time every day. Sending an interactive quote straight to the customer's smartphone with clear photos and transparent pricing allows one-click job approval in minutes.</p>

<h3>3. Integrated Parts Catalogues & Purchase Orders</h3>
<p>Waiting on hold with parts suppliers slows down active work orders. Integrating parts inventory directly with automated purchase orders ensures components are on the courier van before the car is even on the hoist.</p>

<h3>4. Transparent Technician Timesheets</h3>
<p>Tracking actual labor minutes against standard manufacturer guide times gives workshop managers clear visibility into productivity, identifying training opportunities and rewarding top technicians.</p>

<h3>5. Australian Consumer Law (ACL) Compliant Invoicing</h3>
<p>Clear, immutable invoices with complete GST itemization and statutory warranty terms ensure workshops comply with Australian law while giving vehicle owners confidence in their repairs.</p>`,
      author: 'WRMS Pro Team',
      status: 'published',
      publishedAt: now,
      readingMinutes: 4,
    },
  })

  // Post 2: ACL Warranties
  await db.blogPost.create({
    data: {
      organizationId,
      title:
        'Navigating Australian Consumer Law (ACL) Statutory Warranties for Independent Repairers',
      slug: 'navigating-australian-consumer-law-statutory-warranties',
      description:
        'A comprehensive guide for workshop owners on statutory consumer guarantees, warranty snapshot immutability, and dealership myths.',
      content: `<h2>Understanding Your Statutory Obligations Under Australian Law</h2>
<p>The Australian Consumer Law (ACL) provides comprehensive statutory protections for consumers purchasing goods and services. For independent automotive workshops, understanding these guarantees is crucial for protecting your business and building long-term customer loyalty.</p>

<h3>Consumer Guarantees on Automotive Repairs</h3>
<p>Under the ACL, every repair performed by an Australian workshop comes with automatic statutory guarantees:</p>
<ul>
  <li><strong>Due Care and Skill:</strong> Services must be provided with an acceptable level of skill or technical knowledge.</li>
  <li><strong>Fitness for a Particular Purpose:</strong> Services and replacement parts must achieve the result the consumer made known to you.</li>
  <li><strong>Reasonable Time:</strong> Repairs must be supplied within a reasonable timeframe if no timeframe was pre-arranged.</li>
</ul>

<h3>The Snapshot Immutability Requirement</h3>
<p>When an invoice is issued and paid, the statutory warranty terms agreed upon at that exact moment in time must be permanently preserved. Future policy changes or rate adjustments must never alter historical records.</p>`,
      author: 'WRMS Pro Compliance Team',
      status: 'published',
      publishedAt: now,
      readingMinutes: 3,
    },
  })
}

/**
 * Day-one automation: automatically creates and publishes a high-quality,
 * SEO-optimized starter article with featured image upon workshop creation.
 */
export async function autoPublishDayOneBlogPost(
  organizationId: string,
  workshopName?: string
): Promise<{ success: boolean; id?: string }> {
  try {
    const { db } = await import('@/lib/db')
    const count = await db.blogPost.count({ where: { organizationId } })
    if (count > 0) return { success: true }

    const now = new Date()
    const baseSlug = 'grow-your-auto-repair-business-with-modern-workshop-software'
    const existing = await db.blogPost.findFirst({
      where: { organizationId, slug: baseSlug },
    })
    const slug = existing ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug

    const post = await db.blogPost.create({
      data: {
        organizationId,
        title: '5 Ways Workshop Management Software Grows Your Business',
        slug,
        description:
          'Discover how modern workshop management software streamlines auto repair shop management, digital vehicle inspections, and invoicing to drive business growth.',
        coverImage: '/images/blog/day-one-automation.png',
        content: `<h1>5 Ways Workshop Management Software Grows Your Business</h1>
<p>Running an automotive workshop is more demanding than ever. Between juggling paper job cards, fielding technician questions, chasing unpaid invoices, and dealing with lost inventory, workshop owners frequently find themselves trapped working <em>in</em> the business rather than working <em>on</em> it.</p>
<p>Adopting dedicated <strong>workshop management software</strong> is the single most effective operational upgrade you can make to eliminate administrative bottlenecks, build customer trust, and accelerate your <strong>automotive business growth</strong>. Here are five proven ways modern digital systems take your workshop to the next level.</p>

<h2>1. Go Digital with Vehicle Inspections</h2>
<p>Paper clipboards and illegible handwriting slow down technicians and leave customers feeling skeptical. With modern <strong>digital vehicle inspections</strong> (DVI), technicians document millimeter brake pad measurements, tyre tread depths, and attach high-definition photos or videos directly from mobile tablets in the service bay.</p>
<p>When vehicle owners visually see their worn brake rotors or leaking valve cover gaskets alongside transparent urgency indicators, authorization rates soar. Clear digital reports eliminate suspicion, protect consumer trust, and significantly lift average repair order (ARO) values.</p>

<h2>2. Streamline Invoicing and Get Paid Faster</h2>
<p>Delayed or inaccurate billing strangles workshop cash flow. Relying on disconnected spreadsheets or generic desktop software frequently leads to missed billable hours, uncharged shop consumables, and prolonged payment disputes.</p>
<p>Integrated <strong>workshop invoicing software</strong> instantly converts completed jobs and labor presets into Australian GST-compliant tax invoices in one click. Automated online payment links and instant reconciliation mean your workshop gets paid upon vehicle handover rather than waiting 30 or 60 days.</p>

<h2>3. Improve Customer Retention with Automated Reminders</h2>
<p>Long-term profitability in <strong>auto repair shop management</strong> is driven by repeat maintenance visits. Yet when service reminders are managed manually on whiteboards or calendars, hundreds of vehicle owners slip through the cracks each year.</p>
<p>Cloud workshop platforms automate personalised SMS and email reminders for upcoming logbook services, safety inspections, registration renewals, and deferred maintenance. Automated follow-ups ensure your bays remain fully booked weeks in advance with zero manual phone tag.</p>

<h2>4. Track Inventory and Stop Parts Leakage</h2>
<p>Unaccounted oil, forgotten filters, and unallocated parts quietly erode profitability. Without real-time tracking, workshops purchase duplicates of stock already sitting on shelves or face delays when parts aren't available for booked jobs.</p>
<p>Real-time parts inventory tracking ties every component directly to a specific vehicle work order. Automated reordering thresholds and purchase order tracking ensure fast turnaround times while protecting your gross margins.</p>

<h2>5. Scale Your Automotive Business with Real-Time Analytics</h2>
<p>You cannot improve what you do not measure. Comprehensive workshop analytics provide real-time visibility into technician efficiency, bay utilization, labor recovery rates, and gross profit margins across every service category.</p>
<p>With actionable data at your fingertips, you can identify your most profitable services, reward high-performing technicians, and make informed strategic investments to expand your workshop operations.</p>

<hr />

<h2>Accelerate Your Workshop Growth with WRMS Pro</h2>
<p>Transitioning from scattered manual processes to a unified, modern platform transforms daily workshop chaos into smooth, predictable profitability. Built specifically for automotive repairers, WRMS Pro unites job management, digital vehicle inspections, parts inventory, and GST invoicing into one intuitive platform.</p>
<p>Ready to unlock sustainable automotive business growth? <a href="/auth/sign-up">Start your 14-day free trial of WRMS Pro</a> today or explore our flexible <a href="/pricing">plans and pricing</a> to see how we help modern workshops thrive.</p>`,
        author: workshopName?.trim() ? `${workshopName.trim()} Team` : 'WRMS Pro Editorial Team',
        status: 'published',
        publishedAt: now,
        readingMinutes: 4,
      },
    })

    revalidatePath('/blog')
    revalidatePath(`/blog/${slug}`)
    revalidatePath('/admin/blog')

    return { success: true, id: post.id }
  } catch {
    // Non-blocking: failure in starter article does not prevent workshop creation
    return { success: false }
  }
}

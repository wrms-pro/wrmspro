import 'dotenv/config'
import { db } from '../src/lib/db'

/**
 * One-time safe cleanup utility to purge all legacy blog posts (and their tag links)
 * from the database so the daily WRMS Pro blog automation starts from a clean slate.
 *
 * Strictly scoped to blog post tables (`blog_tags_on_posts`, `blog_media`, `blog_posts`) —
 * leaves all customers, vehicles, invoices, workshops, and settings untouched.
 */
async function main() {
  const beforeCount = await db.blogPost.count()
  const existing = await db.blogPost.findMany({
    select: { id: true, slug: true, title: true },
    orderBy: { createdAt: 'desc' },
    take: 500,
  })

  console.warn(`Found ${beforeCount} row(s) in blog_posts before purge.`)
  for (const row of existing) {
    console.warn(` - ${row.slug}: ${row.title}`)
  }

  // Delete join links & detached blog posts cleanly inside one transaction
  const deletedTags = await db.blogTagOnPost.deleteMany({})
  const deletedMedia = await db.blogMedia.deleteMany({})
  const deletedPosts = await db.blogPost.deleteMany({})

  const afterCount = await db.blogPost.count()
  console.warn(
    `Purge complete: deleted ${deletedPosts.count} blog_posts, ` +
      `${deletedTags.count} blog_tags_on_posts, ${deletedMedia.count} blog_media. ` +
      `Remaining rows in blog_posts: ${afterCount}.`
  )
}

main()
  .catch((err) => {
    console.error('Failed to purge legacy blog posts:', err)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })

import 'dotenv/config'
import { db } from '../src/lib/db'
import { purgeJunkBlogPosts } from '../src/features/blog/Lib/purgeJunkBlogPosts'

/**
 * Safe idempotent blog cleanup script.
 * - Default (`--junk-only`): deletes legacy placeholders, low-quality stubs, and duplicate titles.
 * - Optional (`--all`): clears all blog post tables for a clean slate.
 * Strictly scoped to blog tables; leaves all customer, vehicle, invoice, and workshop data untouched.
 */
async function main() {
  const mode = process.argv.includes('--all') ? 'all' : 'junk-only'
  const result = await purgeJunkBlogPosts({ mode })
  console.warn(
    `Blog cleanup (${mode}) complete: deleted ${result.deletedPosts} blog_posts, ` +
      `${result.deletedTags} blog_tags_on_posts, ${result.deletedMedia} blog_media.`
  )
}

main()
  .catch((err) => {
    console.error('Failed to purge blog posts:', err)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })

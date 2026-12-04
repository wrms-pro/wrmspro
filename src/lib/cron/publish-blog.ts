import { CronJob } from 'cron'
import { logger } from '@/lib/logger'
import { BLOG_CRON_TIMEZONE, runDailyBlogPipeline } from '@/features/blog/Lib/dailyBlogQueue'
import { withJobLease } from './job-lease'

const log = logger.child({ job: 'publish-blog' })

/**
 * Daily automated blog publisher — runs once every 24 hours at 06:00 Australia/Sydney.
 * Protected by a distributed DB job lease so multiple containers never double-post.
 */
export async function runDailyBlogPublish(): Promise<void> {
  await withJobLease('publish-blog', async () => {
    try {
      const result = await runDailyBlogPipeline()
      if (result.scheduledPublished > 0 || result.dailyPublished > 0) {
        log.info('Daily blog publish complete', { ...result, timezone: BLOG_CRON_TIMEZONE })
      }
    } catch (error) {
      log.error('Daily blog publish failed', { err: error, timezone: BLOG_CRON_TIMEZONE })
    }
  })
}

export function publishBlogCron() {
  const job = new CronJob('0 6 * * *', runDailyBlogPublish, null, false, BLOG_CRON_TIMEZONE)
  job.start()
}

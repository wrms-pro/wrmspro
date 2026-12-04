import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { secretsMatch } from '@/lib/constant-time'
import { runDailyBlogPipeline } from '@/features/blog/Lib/dailyBlogQueue'

export const dynamic = 'force-dynamic'

/**
 * Scheduled 24-hour cron endpoint to publish due scheduled posts and auto-publish
 * one new WRMS Pro blog article per day.
 * Secured via CRON_SECRET bearer / x-cron-secret header check.
 */
export async function GET(request: Request) {
  return handleCronPublish(request)
}

export async function POST(request: Request) {
  return handleCronPublish(request)
}

async function handleCronPublish(request: Request) {
  try {
    const authHeader = request.headers.get('authorization') || ''
    const xCronSecret = request.headers.get('x-cron-secret') || ''
    const cronSecret = process.env.CRON_SECRET

    if (cronSecret) {
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader
      const authorized =
        secretsMatch(bearerToken, cronSecret) || secretsMatch(xCronSecret, cronSecret)

      if (!authorized) {
        return NextResponse.json({ error: 'Unauthorized: Invalid CRON_SECRET' }, { status: 401 })
      }
    } else if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { error: 'Unauthorized: CRON_SECRET is not configured' },
        { status: 401 }
      )
    }

    const result = await runDailyBlogPipeline()
    if (result.scheduledPublished > 0 || result.dailyPublished > 0) {
      revalidatePath('/blog')
      revalidatePath('/admin/blog')
      if (result.publishedSlug) {
        revalidatePath(`/blog/${result.publishedSlug}`)
      }
    }

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...result,
    })
  } catch {
    return NextResponse.json(
      { success: false, error: 'Internal server error during scheduled blog publishing' },
      { status: 500 }
    )
  }
}

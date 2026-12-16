import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { secretsMatch } from '@/lib/constant-time'
import { runDailyBlogPipeline } from '@/features/blog/Lib/dailyBlogQueue'

export const dynamic = 'force-dynamic'

/**
 * Scheduled 24-hour cron endpoint to publish due scheduled posts and auto-publish
 * one new WRMS Pro blog article per day.
 * Secured strictly via CRON_SECRET bearer / x-cron-secret header check.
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

    if (!cronSecret) {
      return NextResponse.json(
        { error: 'Unauthorized: CRON_SECRET is not configured' },
        { status: 401 }
      )
    }

    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader
    const authorized =
      secretsMatch(bearerToken, cronSecret) || secretsMatch(xCronSecret, cronSecret)

    if (!authorized) {
      return NextResponse.json({ error: 'Unauthorized: Invalid CRON_SECRET' }, { status: 401 })
    }

    const result = await runDailyBlogPipeline({
      // Bounded budget so AWS Amplify SSR Lambda never times out at 504 on upstream 429s
      deadlineMs: 18_000,
      retryOptions: { maxRetries: 1, maxWaitMs: 2_500 },
    })

    if (result.scheduledPublished > 0 || result.dailyPublished > 0) {
      revalidatePath('/blog')
      revalidatePath('/admin/blog')
      if (result.publishedSlug) {
        revalidatePath(`/blog/${result.publishedSlug}`)
      }
    }

    const published = result.scheduledPublished + result.dailyPublished

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      published,
      generated: result.dailyPublished,
      ...(result.skippedReason ? { reason: result.skippedReason } : {}),
      ...result,
    })
  } catch {
    return NextResponse.json(
      { success: false, error: 'Internal server error during scheduled blog publishing' },
      { status: 500 }
    )
  }
}

import { NextResponse } from 'next/server'
import { processScheduledPosts } from '@/features/blog/Actions/blogActions'

export const dynamic = 'force-dynamic'

/**
 * Scheduled cron / worker endpoint to publish due blog posts.
 * Can be invoked by AWS Amplify scheduled job, Vercel cron, or internal poller.
 */
export async function GET(request: Request) {
  return handleCronPublish(request)
}

export async function POST(request: Request) {
  return handleCronPublish(request)
}

async function handleCronPublish(request: Request) {
  try {
    const authHeader = request.headers.get('authorization')
    const xCronSecret = request.headers.get('x-cron-secret')
    const cronSecret = process.env.CRON_SECRET

    // Check CRON_SECRET if configured in environment
    if (cronSecret) {
      const authorized =
        authHeader === `Bearer ${cronSecret}` ||
        xCronSecret === cronSecret ||
        authHeader === cronSecret

      if (!authorized) {
        const host = request.headers.get('host') || ''
        if (!host.includes('localhost') && !host.includes('127.0.0.1')) {
          return NextResponse.json({ error: 'Unauthorized: Invalid CRON_SECRET' }, { status: 401 })
        }
      }
    }

    const result = await processScheduledPosts()
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...result,
    })
  } catch (_error: unknown) {
    return NextResponse.json(
      { success: false, error: 'Internal server error during scheduled blog publishing' },
      { status: 500 }
    )
  }
}

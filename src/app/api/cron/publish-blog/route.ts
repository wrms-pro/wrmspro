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
    const cronSecret = process.env.CRON_SECRET

    // Optional secret check if configured
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      // In development or local demo, permit if header matches or local
      const host = request.headers.get('host') || ''
      if (!host.includes('localhost') && !host.includes('127.0.0.1')) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }

    const result = await processScheduledPosts()
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      ...result,
    })
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unknown error during scheduled blog publishing'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

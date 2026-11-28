import { NextResponse } from 'next/server'
import { getAuthContext } from '@/lib/get-auth-context'
import { getRecentActivities } from '@/lib/realtime/bus'

export async function GET(request: Request) {
  const auth = await getAuthContext()
  if (!auth) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const channel = searchParams.get('channel')
  const since = searchParams.get('since')

  if (!channel) {
    return NextResponse.json({ error: 'Missing channel parameter' }, { status: 400 })
  }

  const afterDate = since ? new Date(since) : undefined
  const activities = await getRecentActivities(auth.organizationId, channel, afterDate)

  return NextResponse.json({
    events: activities.map((a) => ({
      id: a.id,
      channel: a.channel,
      event: a.event,
      payload: a.payload,
      createdAt: a.createdAt,
    })),
  })
}

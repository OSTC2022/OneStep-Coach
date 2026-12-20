import { NextRequest, NextResponse } from 'next/server'
import { after } from 'next/server'
import { handleGoogleCalendarWebhookSync } from '@/lib/google-calendar/webhook-handler'
import { getGoogleCalendarWebhookSecret } from '@/lib/google-calendar/config'
import { findGoogleCalendarWatchByChannelId } from '@/lib/google-calendar/calendar-watch-store'
import { getGoogleCalendarSyncRow } from '@/lib/google-calendar/sync'

export const maxDuration = 120

export async function POST(request: NextRequest) {
  const channelToken = request.headers.get('x-goog-channel-token')
  const channelId = request.headers.get('x-goog-channel-id')
  const resourceState = request.headers.get('x-goog-resource-state')

  try {
    const expectedToken = getGoogleCalendarWebhookSecret()
    if (channelToken !== expectedToken) {
      return new NextResponse('Unauthorized', { status: 401 })
    }
  } catch {
    return new NextResponse('Not configured', { status: 503 })
  }

  if (resourceState === 'sync') {
    return new NextResponse(null, { status: 200 })
  }

  after(async () => {
    try {
      let calendarId: string | null = null
      if (channelId) {
        const mapping = await findGoogleCalendarWatchByChannelId(channelId)
        calendarId = mapping?.calendarId ?? null
        if (!calendarId) {
          const row = await getGoogleCalendarSyncRow()
          if (row?.watch_channel_id === channelId) calendarId = row.calendar_id
          else if (row?.watch_channel_id_2 === channelId) calendarId = row.calendar_id_2
        }
      }
      await handleGoogleCalendarWebhookSync(calendarId)
    } catch (error) {
      console.error('[google-calendar] webhook sync failed', error)
    }
  })

  return new NextResponse(null, { status: 200 })
}

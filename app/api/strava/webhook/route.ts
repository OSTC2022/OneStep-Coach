import { after, NextRequest, NextResponse } from 'next/server'
import { getStravaVerifyToken } from '@/lib/strava/config'
import { processStravaWebhookEvent } from '@/lib/strava/webhook'
import type { StravaWebhookEvent } from '@/lib/strava/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Strava webhook subscription validation */
export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get('hub.mode')
  const token = request.nextUrl.searchParams.get('hub.verify_token')
  const challenge = request.nextUrl.searchParams.get('hub.challenge')
  const expected = getStravaVerifyToken()

  if (mode === 'subscribe' && expected && token === expected && challenge) {
    return NextResponse.json({ 'hub.challenge': challenge })
  }

  return NextResponse.json({ error: 'verification failed' }, { status: 403 })
}

/**
 * Strava Push Webhook — 2초 안에 200을 돌려주고,
 * 활동 조회·마일리지 반영은 after()에서 처리합니다.
 */
export async function POST(request: NextRequest) {
  let body: StravaWebhookEvent = {}
  try {
    body = (await request.json()) as StravaWebhookEvent
  } catch {
    return NextResponse.json({ ok: true })
  }

  after(async () => {
    try {
      await processStravaWebhookEvent(body)
    } catch (error) {
      console.error('[strava] webhook processing failed', error)
    }
  })

  return NextResponse.json({ ok: true })
}

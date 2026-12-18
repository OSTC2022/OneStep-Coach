import { after, NextRequest, NextResponse } from 'next/server'
import { processGarminWebhookBody } from '@/lib/garmin/webhook'
import type { GarminWebhookBody } from '@/lib/garmin/types'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/** Garmin health check / verification */
export async function GET() {
  return NextResponse.json({ ok: true, service: 'garmin-webhook' })
}

/**
 * Garmin Push Webhook — 30초 내 응답 필요.
 * 본문 파싱 후 즉시 200, 적재·마일리지 반영은 after()에서 처리.
 */
export async function POST(request: NextRequest) {
  let body: GarminWebhookBody = {}
  try {
    body = (await request.json()) as GarminWebhookBody
  } catch {
    // 빈/비JSON 바디도 200 (재시도 폭주 방지)
    return NextResponse.json({ ok: true })
  }

  after(async () => {
    try {
      await processGarminWebhookBody(body)
    } catch (error) {
      console.error('[garmin] webhook processing failed', error)
    }
  })

  return NextResponse.json({ ok: true })
}

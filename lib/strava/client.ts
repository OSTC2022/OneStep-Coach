import 'server-only'

import { STRAVA_API_BASE, STRAVA_DEAUTHORIZE_URL } from '@/lib/strava/config'
import type { StravaActivity } from '@/lib/strava/types'

export async function fetchStravaActivity(
  accessToken: string,
  activityId: number,
): Promise<StravaActivity> {
  const response = await fetch(`${STRAVA_API_BASE}/activities/${activityId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  })
  const text = await response.text()
  let json: StravaActivity | { message?: string }
  try {
    json = JSON.parse(text) as typeof json
  } catch {
    throw new Error(`Strava 활동 응답 파싱 실패 (${response.status})`)
  }
  if (!response.ok) {
    const err = json as { message?: string }
    throw new Error(err.message || `Strava 활동 조회 실패 (${response.status})`)
  }
  return json as StravaActivity
}

/** Strava 쪽 앱 연결 해제. 실패해도 로컬 삭제는 진행합니다. */
export async function deauthorizeStrava(accessToken: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(STRAVA_DEAUTHORIZE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: accessToken }),
      cache: 'no-store',
    })
    if (!response.ok) {
      return { ok: false, error: `deauthorize ${response.status}` }
    }
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'deauthorize failed',
    }
  }
}

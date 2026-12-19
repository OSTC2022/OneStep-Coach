import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

const WINDOW_MINUTES = 10

function timeToMinutes(value: string | null | undefined): number | null {
  const match = String(value ?? '').trim().match(/^(\d{1,2}):(\d{2})/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null
  return hour * 60 + minute
}

/**
 * 가민·스트라바를 같이 쓰는 회원의 동일 러닝이 두 번 쌓이지 않게,
 * 같은 날짜·같은 거리이고 시작 시각이 10분 이내면 중복으로 봅니다.
 */
export async function findNearbyDuplicateMileage(input: {
  supabase: SupabaseClient
  memberId: string
  loggedAt: string
  distanceKm: number
  activityTime: string | null
}): Promise<boolean> {
  const incoming = timeToMinutes(input.activityTime)
  if (incoming == null) return false

  const { data, error } = await input.supabase
    .from('running_league_mileage_logs')
    .select('id, activity_time, distance_km')
    .eq('member_id', input.memberId)
    .eq('logged_at', input.loggedAt)
    .gte('distance_km', input.distanceKm - 0.01)
    .lte('distance_km', input.distanceKm + 0.01)
    .limit(20)

  if (error || !data) return false

  return data.some((row) => {
    const existing = timeToMinutes(row.activity_time as string | null)
    if (existing == null) return false
    return Math.abs(existing - incoming) <= WINDOW_MINUTES
  })
}

import 'server-only'

import { saveSystemMileageLog } from '@/lib/actions/running-league'
import {
  isStravaRunningActivity,
  stravaDistanceKm,
  stravaDurationLabel,
  stravaLocalDateKey,
  stravaLocalTimeKey,
  stravaPaceLabel,
} from '@/lib/strava/activity-parse'
import type { StravaActivity } from '@/lib/strava/types'

export async function applyStravaRunToMileage(input: {
  memberId: string
  activity: StravaActivity
}): Promise<{ ok: true; mileageKm: number } | { ok: false; error: string; skipped?: boolean }> {
  if (!isStravaRunningActivity(input.activity)) {
    return { ok: false, error: 'not a run', skipped: true }
  }

  const activityId = Number(input.activity.id)
  if (!Number.isFinite(activityId) || activityId <= 0) {
    return { ok: false, error: 'activity id missing', skipped: true }
  }

  const distanceKm = stravaDistanceKm(input.activity)
  if (distanceKm == null) {
    return { ok: false, error: 'distance missing', skipped: true }
  }

  const heartRate = Number(input.activity.average_heartrate)
  const activityName = String(input.activity.name ?? 'Strava Run').trim() || 'Strava Run'

  const result = await saveSystemMileageLog({
    memberId: input.memberId,
    distance_km: distanceKm,
    logged_at: stravaLocalDateKey(input.activity),
    source: 'strava',
    source_app: 'Strava',
    notes: `strava:${activityId} · ${activityName}`,
    duration: stravaDurationLabel(input.activity),
    pace: stravaPaceLabel(input.activity, distanceKm),
    heart_rate: Number.isFinite(heartRate) && heartRate > 0 ? Math.round(heartRate) : null,
    image_hash: `strava:${activityId}`,
    external_activity_id: String(activityId),
    verification_status: 'confirmed',
    activity_time: stravaLocalTimeKey(input.activity),
  })

  if (!result.ok) {
    if (result.duplicate) return { ok: true, mileageKm: 0 }
    return { ok: false, error: result.error }
  }

  return { ok: true, mileageKm: result.mileageKm }
}

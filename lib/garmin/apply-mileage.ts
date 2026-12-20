import 'server-only'

import { getKstDateKey } from '@/lib/date'
import {
  formatDurationFromSeconds,
  formatPaceFromMinPerKm,
  garminActivityAverageCadence,
  garminActivityAverageSpeed,
  garminActivityDistanceMeters,
  garminActivityLocalDateKey,
  garminActivityLocalTimeKey,
  garminActivityMaxHeartRate,
  garminActivityVo2Max,
} from '@/lib/garmin/activity-parse'
import type { GarminWebhookActivity } from '@/lib/garmin/types'
import { saveSystemMileageLog } from '@/lib/actions/running-league'

/**
 * Garmin 러닝 활동을 센터 마일리지 챌린지 로그에 반영.
 * 회원 세션 없이 service role 경로로 저장.
 */
export async function applyGarminRunToMileage(input: {
  memberId: string
  summaryId: string
  activity: GarminWebhookActivity
}): Promise<{ ok: true; mileageKm: number } | { ok: false; error: string; skipped?: boolean }> {
  const distanceMeters = garminActivityDistanceMeters(input.activity)
  if (distanceMeters == null || distanceMeters <= 0) {
    return { ok: false, error: 'distance missing', skipped: true }
  }

  const distanceKm = Math.round((distanceMeters / 1000) * 100) / 100
  if (distanceKm <= 0) {
    return { ok: false, error: 'distance too small', skipped: true }
  }

  const computedLoggedAt = garminActivityLocalDateKey(input.activity)
  const today = getKstDateKey()
  let loggedAt = computedLoggedAt
  if (loggedAt > today) {
    console.warn('[garmin] future logged_at clamped to today', {
      summaryId: input.summaryId,
      loggedAt: computedLoggedAt,
      today,
    })
    loggedAt = today
  }
  const duration = formatDurationFromSeconds(input.activity.durationInSeconds)
  const pace = formatPaceFromMinPerKm(input.activity.averagePaceInMinutesPerKilometer)
  const heartRate = Number(input.activity.averageHeartRateInBeatsPerMinute)
  const calories = Number(input.activity.activeKilocalories)
  const activityType = String(input.activity.activityType ?? '').trim()
  const activityName =
    String(input.activity.activityName ?? input.activity.activityType ?? 'Garmin Run').trim() ||
    'Garmin Run'
  const maxHeartRate = garminActivityMaxHeartRate(input.activity)

  const result = await saveSystemMileageLog({
    memberId: input.memberId,
    distance_km: distanceKm,
    logged_at: loggedAt,
    source: 'import',
    source_app: 'Garmin Connect',
    notes: `garmin:${input.summaryId} · ${activityName}${activityType ? ` · ${activityType}` : ''}`,
    duration,
    pace,
    heart_rate: Number.isFinite(heartRate) && heartRate > 0 ? Math.round(heartRate) : null,
    max_heart_rate: maxHeartRate,
    calories: Number.isFinite(calories) && calories > 0 ? Math.round(calories) : null,
    activity_type: activityType || activityName,
    image_hash: `garmin:${input.summaryId}`,
    external_activity_id: input.summaryId,
    verification_status: 'confirmed',
    activity_time: garminActivityLocalTimeKey(input.activity),
    extraction_raw_json: {
      activity_type: activityType || null,
      activity_name: activityName,
      max_heart_rate: maxHeartRate,
      avg_heart_rate: Number.isFinite(heartRate) && heartRate > 0 ? Math.round(heartRate) : null,
      calories: Number.isFinite(calories) && calories > 0 ? Math.round(calories) : null,
      average_speed_mps: garminActivityAverageSpeed(input.activity),
      average_cadence: garminActivityAverageCadence(input.activity),
      vo2max: garminActivityVo2Max(input.activity),
    },
  })

  if (!result.ok) {
    if (result.duplicate) {
      return { ok: true, mileageKm: 0 }
    }
    return { ok: false, error: result.error }
  }

  return { ok: true, mileageKm: result.mileageKm }
}

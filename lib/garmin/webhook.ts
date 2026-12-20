import 'server-only'

import {
  collectWebhookActivities,
  garminActivityAverageCadence,
  garminActivityAverageSpeed,
  garminActivityDistanceMeters,
  garminActivityMaxHeartRate,
  garminActivityStartUtcIso,
  garminActivityVo2Max,
  isGarminRunningActivity,
  normalizeGarminSummaryId,
} from '@/lib/garmin/activity-parse'
import { storeGarminWellnessFromWebhook } from '@/lib/garmin/wellness'
import { applyGarminRunToMileage } from '@/lib/garmin/apply-mileage'
import {
  deleteGarminConnectionByGarminUserId,
  getGarminConnectionByGarminUserId,
  isMissingGarminTable,
  updateGarminPermissions,
} from '@/lib/garmin/connections'
import type { GarminWebhookActivity, GarminWebhookBody } from '@/lib/garmin/types'
import { createServiceRoleClient } from '@/lib/supabase/admin'

async function upsertGarminActivity(input: {
  memberId: string
  garminUserId: string
  summaryId: string
  activity: GarminWebhookActivity
}): Promise<{ inserted: boolean }> {
  const db = createServiceRoleClient()
  const distance = garminActivityDistanceMeters(input.activity)
  const pace = Number(input.activity.averagePaceInMinutesPerKilometer)
  const hr = Number(input.activity.averageHeartRateInBeatsPerMinute)
  const maxHr = garminActivityMaxHeartRate(input.activity)
  const calories = Number(input.activity.activeKilocalories)
  const duration = Number(input.activity.durationInSeconds)
  const avgSpeed = garminActivityAverageSpeed(input.activity)
  const avgCadence = garminActivityAverageCadence(input.activity)
  const vo2max = garminActivityVo2Max(input.activity)

  const row = {
    member_id: input.memberId,
    garmin_user_id: input.garminUserId,
    summary_id: input.summaryId,
    activity_id: input.activity.activityId != null ? String(input.activity.activityId) : null,
    activity_type: input.activity.activityType != null ? String(input.activity.activityType) : null,
    activity_name: input.activity.activityName != null ? String(input.activity.activityName) : null,
    start_time_utc: garminActivityStartUtcIso(input.activity),
    duration_seconds: Number.isFinite(duration) ? Math.round(duration) : null,
    distance_meters: distance != null && distance > 0 ? distance : null,
    avg_pace_min_per_km: Number.isFinite(pace) ? pace : null,
    avg_hr: Number.isFinite(hr) && hr > 0 ? Math.round(hr) : null,
    calories: Number.isFinite(calories) && calories > 0 ? Math.round(calories) : null,
    raw_payload: {
      ...(input.activity as unknown as Record<string, unknown>),
      maxHeartRateInBeatsPerMinute: maxHr,
      averageSpeedInMetersPerSecond: avgSpeed,
      averageRunCadenceInStepsPerMinute: avgCadence,
      vO2Max: vo2max,
    },
    device_name: input.activity.deviceName != null ? String(input.activity.deviceName) : null,
  }
  const extendedRow = {
    ...row,
    max_hr: maxHr,
    avg_speed_mps: avgSpeed,
    avg_cadence: avgCadence,
    vo2max,
  }

  const { data: existing } = await db
    .from('garmin_activities')
    .select('id')
    .eq('summary_id', input.summaryId)
    .maybeSingle()

  let { error } = await db.from('garmin_activities').upsert(extendedRow, {
    onConflict: 'summary_id',
  })
  if (error && /max_hr|avg_speed_mps|avg_cadence|vo2max/i.test(error.message ?? '')) {
    const retry = await db.from('garmin_activities').upsert(row, {
      onConflict: 'summary_id',
    })
    error = retry.error
  }

  if (error) {
    if (isMissingGarminTable(error)) {
      throw new Error('garmin_activities 테이블이 없습니다. add-garmin-connect.sql을 실행하세요.')
    }
    throw new Error(error.message)
  }

  return { inserted: !existing }
}

async function processActivity(activity: GarminWebhookActivity): Promise<void> {
  const userId = String(activity.userId ?? '').trim()
  if (!userId) return

  const summaryId = normalizeGarminSummaryId(activity)
  if (!summaryId) return

  const connection = await getGarminConnectionByGarminUserId(userId)
  if (!connection) {
    console.warn('[garmin] webhook activity for unknown user', userId)
    return
  }

  const { inserted } = await upsertGarminActivity({
    memberId: connection.member_id,
    garminUserId: userId,
    summaryId,
    activity,
  })

  if (!isGarminRunningActivity(String(activity.activityType ?? ''), String(activity.activityName ?? ''))) {
    return
  }

  // 신규 적재이거나 수동 수정 푸시여도 마일리지 반영 시도(중복은 image_hash로 차단)
  const mileage = await applyGarminRunToMileage({
    memberId: connection.member_id,
    summaryId,
    activity,
  })
  if (!mileage.ok && !mileage.skipped) {
    console.error('[garmin] mileage apply failed', summaryId, mileage.error)
  } else if (mileage.ok && inserted && mileage.mileageKm > 0) {
    console.info('[garmin] mileage applied', {
      memberId: connection.member_id,
      summaryId,
      mileageKm: mileage.mileageKm,
    })
  }
}

function normalizePermissions(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String)
  if (typeof raw === 'string') {
    return raw.split(/[,\s]+/).filter(Boolean)
  }
  return []
}

export async function processGarminWebhookBody(body: GarminWebhookBody): Promise<void> {
  try {
    await storeGarminWellnessFromWebhook(body as Record<string, unknown>)
  } catch (error) {
    console.error('[garmin] wellness webhook failed', error)
  }

  const activities = collectWebhookActivities(body as Record<string, unknown>)
  for (const activity of activities) {
    try {
      await processActivity(activity)
    } catch (error) {
      console.error('[garmin] processActivity', error)
    }
  }

  const deregistrations = Array.isArray(body.deregistrations) ? body.deregistrations : []
  for (const item of deregistrations) {
    const userId = String(item?.userId ?? '').trim()
    if (!userId) continue
    try {
      await deleteGarminConnectionByGarminUserId(userId)
      console.info('[garmin] deregistered', userId)
    } catch (error) {
      console.error('[garmin] deregistration', error)
    }
  }

  const permissionChanges = Array.isArray(body.userPermissionsChange)
    ? body.userPermissionsChange
    : []
  for (const item of permissionChanges) {
    const userId = String(item?.userId ?? '').trim()
    if (!userId) continue
    const permissions = normalizePermissions(item?.permissions)
    try {
      if (permissions.length === 0) {
        await deleteGarminConnectionByGarminUserId(userId)
      } else {
        await updateGarminPermissions(userId, permissions)
      }
    } catch (error) {
      console.error('[garmin] permissions change', error)
    }
  }
}

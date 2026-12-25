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
import {
  applyGarminActivityToCrewBattle,
  deleteCrewGarminConnectionByGarminUserId,
  getCrewGarminConnectionByGarminUserId,
  updateCrewGarminPermissions,
} from '@/lib/garmin/booster-bridge'
import {
  applyGarminPermissionChange,
  classifyGarminPermissionChange,
} from '@/lib/garmin/protection'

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

  // ── ① 원스텝(onesteptc) 회원이면 기존 원스텝 룰대로 원스텝 mileage_logs 에 업로드
  let knownUser = false
  const connection = await getGarminConnectionByGarminUserId(userId)
  if (connection) {
    knownUser = true
    const { inserted } = await upsertGarminActivity({
      memberId: connection.member_id,
      garminUserId: userId,
      summaryId,
      activity,
    })

    if (isGarminRunningActivity(String(activity.activityType ?? ''), String(activity.activityName ?? ''))) {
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
  }

  // ── ② 크루허브(CrewHub) 가민 연결이 있으면 크루허브 룰대로 crew_mileage_logs 에 동시 업로드
  //    (양쪽에 같은 garmin_user_id 가 연결돼 있으면 둘 다 각자의 룰로 업로드된다)
  try {
    const crew = await applyGarminActivityToCrewBattle({
      garminUserId: userId,
      summaryId,
      activity,
    })
    if (crew.known) knownUser = true
    if (crew.applied) {
      console.info('[garmin] crewhub mileage applied', {
        summaryId,
        creditedKm: crew.creditedKm,
      })
    } else if (crew.known && crew.skipped) {
      console.info('[garmin] crewhub skip', { summaryId, reason: crew.skipped })
    }
  } catch (error) {
    console.error('[garmin] crewhub fan-out failed', summaryId, error)
  }

  if (!knownUser) {
    console.warn('[garmin] webhook activity for unknown user', userId)
  }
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

  // ── 가민 커넥트에서 권한을 완전히 끊었을 때만 오는 deregistration — 이때만 양쪽 연결을 정리한다.
  const deregistrations = Array.isArray(body.deregistrations) ? body.deregistrations : []
  for (const item of deregistrations) {
    const userId = String(item?.userId ?? '').trim()
    if (!userId) continue
    try {
      const onestepConnection = await getGarminConnectionByGarminUserId(userId)
      const crewConnection = await getCrewGarminConnectionByGarminUserId(userId)

      await deleteGarminConnectionByGarminUserId(userId)
      if (onestepConnection) {
        console.info('[garmin] deregistered onestep=%s garminUserId=%s', onestepConnection.member_id, userId)
      }

      await deleteCrewGarminConnectionByGarminUserId(userId)
      if (crewConnection) {
        console.info('[garmin] deregistered crew=%s garminUserId=%s', crewConnection.member_id, userId)
      }

      console.info(
        '[garmin] deregistered onestep=%s crew=%s garminUserId=%s',
        onestepConnection?.member_id ?? '-',
        crewConnection?.member_id ?? '-',
        userId,
      )
    } catch (error) {
      console.error('[garmin] deregistration', error)
    }
  }

  // ── userPermissionsChange — 권한 목록 갱신만 한다. 연결 행은 절대 삭제하지 않는다.
  //    (빈 배열·알 수 없는 페이로드로 양쪽 연결이 지워지던 구조를 원스텝 보호 로직으로 분리)
  const permissionChanges = Array.isArray(body.userPermissionsChange)
    ? body.userPermissionsChange
    : []
  for (const item of permissionChanges) {
    try {
      const decision = classifyGarminPermissionChange(item)
      await applyGarminPermissionChange(decision, {
        updateOnestepPermissions: (userId, permissions) =>
          updateGarminPermissions(userId, permissions),
        updateCrewPermissions: (userId, permissions) =>
          updateCrewGarminPermissions(userId, permissions),
        warn: (message, detail) => console.warn(message, detail ?? ''),
      })
    } catch (error) {
      console.error('[garmin] permissions change', error)
    }
  }
}

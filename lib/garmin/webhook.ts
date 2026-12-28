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
  recordCrewFanoutFailure,
  resolveCrewFanoutTargetByGarminUserId,
  updateCrewGarminPermissions,
} from '@/lib/garmin/booster-bridge'
import {
  applyGarminPermissionChange,
  classifyGarminPermissionChange,
} from '@/lib/garmin/protection'
import {
  buildActivityDetailsFragment,
  collectWebhookActivityDetails,
  getGarminActivityDetailUserId,
  hasActivityDetailsData,
  mergeActivityDetailsIntoRaw,
  mergeSummaryRawPayload,
  type GarminActivityDetailItem,
} from '@/lib/garmin/activity-details'
import {
  getStoredActivityDetailsFragment,
  mergeActivityDetailsIntoCrewMileageLogs,
  mergeActivityDetailsIntoOnestepActivities,
  saveGarminActivityDetails,
} from '@/lib/garmin/activity-details-store'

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

  const { data: existing } = await db
    .from('garmin_activities')
    .select('id, raw_payload')
    .eq('summary_id', input.summaryId)
    .maybeSingle()

  const activityIdStr = input.activity.activityId != null ? String(input.activity.activityId) : null
  const summaryRaw = {
    ...(input.activity as unknown as Record<string, unknown>),
    maxHeartRateInBeatsPerMinute: maxHr,
    averageSpeedInMetersPerSecond: avgSpeed,
    averageRunCadenceInStepsPerMinute: avgCadence,
    vO2Max: vo2max,
  }
  // 이미 병합된 activityDetails 랩(laps·activityDetails)은 요약 upsert 가 지우지 않게 보존한다
  let rawPayload = mergeSummaryRawPayload(existing?.raw_payload, summaryRaw)
  // activityDetails(랩)가 Summary 보다 먼저 도착해 보관돼 있으면 지금 바로 붙인다
  const storedDetails = await getStoredActivityDetailsFragment({
    garminUserId: input.garminUserId,
    candidateSummaryIds: [input.summaryId, activityIdStr].filter((v): v is string => Boolean(v)),
    activityId: activityIdStr,
  })
  if (hasActivityDetailsData(storedDetails)) {
    rawPayload = mergeActivityDetailsIntoRaw(rawPayload, storedDetails)
  }

  const row = {
    member_id: input.memberId,
    garmin_user_id: input.garminUserId,
    summary_id: input.summaryId,
    activity_id: activityIdStr,
    activity_type: input.activity.activityType != null ? String(input.activity.activityType) : null,
    activity_name: input.activity.activityName != null ? String(input.activity.activityName) : null,
    start_time_utc: garminActivityStartUtcIso(input.activity),
    duration_seconds: Number.isFinite(duration) ? Math.round(duration) : null,
    distance_meters: distance != null && distance > 0 ? distance : null,
    avg_pace_min_per_km: Number.isFinite(pace) ? pace : null,
    avg_hr: Number.isFinite(hr) && hr > 0 ? Math.round(hr) : null,
    calories: Number.isFinite(calories) && calories > 0 ? Math.round(calories) : null,
    raw_payload: rawPayload,
    device_name: input.activity.deviceName != null ? String(input.activity.deviceName) : null,
  }
  const extendedRow = {
    ...row,
    max_hr: maxHr,
    avg_speed_mps: avgSpeed,
    avg_cadence: avgCadence,
    vo2max,
  }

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

  // ── ② 크루원(CrewOne) 팬아웃 — 크루원 직접 가민 연동 회원 또는
  //    원스텝에만 가민 연동된 동일인 회원이면 크루원 룰대로 crew_mileage_logs 에 동시 업로드.
  //    (양쪽에 같은 garmin_user_id 가 연결돼 있으면 둘 다 각자의 룰로 업로드된다)
  let crewFanout: Awaited<ReturnType<typeof applyGarminActivityToCrewBattle>> | null = null
  let lastFanoutError: unknown = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      crewFanout = await applyGarminActivityToCrewBattle({
        garminUserId: userId,
        summaryId,
        activity,
        oneStepMemberId: connection?.member_id ?? null,
      })
      lastFanoutError = null
      break
    } catch (error) {
      lastFanoutError = error
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 400))
    }
  }
  if (crewFanout) {
    const crew = crewFanout
    if (crew.known) knownUser = true
    if (crew.applied) {
      console.info('[garmin] crewhub mileage applied', {
        summaryId,
        creditedKm: crew.creditedKm,
        via: crew.matchedVia,
      })
    } else if (crew.known && crew.skipped) {
      console.info('[garmin] crewhub skip', { summaryId, reason: crew.skipped, via: crew.matchedVia })
    }
  } else {
    // 재시도까지 실패 — Vercel 로그 + crew_site_settings.garmin_fanout_health 에 남긴다.
    // (놓친 기록은 크루원 30분 자동 동기화 크론이 메운다)
    console.error('[garmin] crewhub fan-out failed after retry', summaryId, lastFanoutError)
    await recordCrewFanoutFailure({
      summaryId,
      garminUserId: userId,
      message: lastFanoutError instanceof Error ? lastFanoutError.message : String(lastFanoutError ?? 'unknown'),
    })
  }

  if (!knownUser) {
    console.warn('[garmin] webhook activity for unknown user', userId)
  }
}

/**
 * Garmin activityDetails Push — 구간/랩 상세(activityDetails 배열 항목).
 * 요약(activities)과 별개 Push 로 오며 순서는 보장되지 않는다.
 *  ① 보관 원장(garmin_activity_details)에 저장 → Summary 가 나중에 와도 유실 없음
 *  ② 이미 있는 원스텝 garmin_activities 행 · 크루원 crew_mileage_logs 행에 랩만 병합 (요약 필드는 건드리지 않음)
 */
async function processActivityDetails(item: GarminActivityDetailItem): Promise<void> {
  const userId = getGarminActivityDetailUserId(item)
  if (!userId) return

  const { key, fragment } = buildActivityDetailsFragment(item, new Date().toISOString())
  const summaryId = key.baseSummaryId ?? key.activityId ?? key.rawSummaryId
  if (!summaryId) return

  // 알려진 가민 사용자(원스텝 연결 또는 크루원 연결·동일인 자동 매칭)일 때만 저장 — 모르는 userId 프로브는 DB 무흔적
  const onestepConnection = await getGarminConnectionByGarminUserId(userId)
  const crewTarget = await resolveCrewFanoutTargetByGarminUserId(userId, {
    oneStepMemberId: onestepConnection?.member_id ?? null,
  })
  if (!onestepConnection && !crewTarget) {
    console.warn('[garmin] webhook activityDetails for unknown user', userId)
    return
  }

  await saveGarminActivityDetails({
    garminUserId: userId,
    summaryId,
    activityId: key.activityId,
    rawSummaryId: key.rawSummaryId,
    fragment,
  })

  if (onestepConnection) {
    const updated = await mergeActivityDetailsIntoOnestepActivities({
      memberId: onestepConnection.member_id,
      candidateSummaryIds: key.candidateSummaryIds,
      activityId: key.activityId,
      fragment,
    })
    console.info('[garmin] activityDetails merged into garmin_activities', {
      summaryId,
      laps: fragment.laps.length,
      routePoints: fragment.routePoints?.length ?? 0,
      updated,
    })
  }

  if (crewTarget) {
    const updated = await mergeActivityDetailsIntoCrewMileageLogs({
      memberId: crewTarget.memberId,
      candidateSummaryIds: key.candidateSummaryIds,
      fragment,
    })
    console.info('[garmin] activityDetails merged into crew_mileage_logs', {
      summaryId,
      laps: fragment.laps.length,
      routePoints: fragment.routePoints?.length ?? 0,
      updated,
      via: crewTarget.via,
    })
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

  // ── activityDetails (구간/랩 상세) — 요약과 별개 배열/별개 Push. 순서가 어느 쪽이든 안전하게 병합한다.
  const activityDetails = collectWebhookActivityDetails(body as Record<string, unknown>)
  for (const detail of activityDetails) {
    try {
      await processActivityDetails(detail)
    } catch (error) {
      console.error('[garmin] processActivityDetails', error)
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

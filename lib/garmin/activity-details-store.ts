import 'server-only'

import {
  ACTIVITY_DETAILS_LAPS_SOURCE,
  mergeActivityDetailsIntoRaw,
  type GarminActivityDetailsLap,
  type GarminActivityDetailsRawFragment,
  type GarminRoutePoint,
} from '@/lib/garmin/activity-details'
import { createServiceRoleClient } from '@/lib/supabase/admin'

/**
 * 가민 Activity Details(구간/랩 상세) 저장소 — service role 전용.
 *
 *  · garmin_activity_details : activityDetails push 로 받은 랩·요약을 사용자별로 보관하는 대기/원장 테이블.
 *    → Summary(activities) 보다 activityDetails 가 먼저 와도 유실되지 않고,
 *      뒤늦게 도착한 Summary 행(garmin_activities · crew_mileage_logs)에 랩을 다시 붙일 수 있다.
 *  · 기존 행(garmin_activities.raw_payload · crew_mileage_logs.raw_payload)에는 랩 관련 키만 병합한다.
 *    (기존 Summary 필드·기존 12/22 13.22km 랩은 덮어쓰거나 지우지 않는다)
 */

export type StoredGarminActivityDetailsRow = {
  garmin_user_id: string
  summary_id: string
  activity_id: string | null
  raw_summary_id: string | null
  laps: GarminActivityDetailsLap[] | null
  detail_summary: Record<string, unknown> | null
  laps_count: number | null
  samples_count: number | null
  /** add-garmin-activity-route-points.sql 적용 후 존재 — 없으면 undefined */
  route_points?: GarminRoutePoint[] | null
  route_points_count?: number | null
  received_at: string | null
  updated_at: string | null
}

export function isMissingActivityDetailsTable(error: { code?: string; message?: string } | null): boolean {
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    Boolean(error?.message?.includes('garmin_activity_details'))
  )
}

export function storedDetailsToFragment(row: StoredGarminActivityDetailsRow): GarminActivityDetailsRawFragment {
  const laps = Array.isArray(row.laps) ? row.laps : []
  const routePoints = Array.isArray(row.route_points)
    ? row.route_points.filter(
        (p): p is GarminRoutePoint =>
          Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]),
      )
    : []
  const receivedAt = row.received_at ?? row.updated_at ?? new Date().toISOString()
  const fragment: GarminActivityDetailsRawFragment = {
    laps,
    lapsSource: ACTIVITY_DETAILS_LAPS_SOURCE,
    lapsActivityId: row.activity_id ?? row.summary_id,
    lapsUpdatedAt: row.updated_at ?? receivedAt,
    activityDetails: {
      summaryId: row.raw_summary_id ?? null,
      activityId: row.activity_id ?? null,
      summary: row.detail_summary ?? null,
      lapsCount: row.laps_count ?? laps.length,
      samplesCount: row.samples_count ?? 0,
      routePointsCount: routePoints.length,
      receivedAt,
    },
  }
  if (routePoints.length >= 2) {
    fragment.routePoints = routePoints
    fragment.routePointsCount = routePoints.length
  }
  return fragment
}

/** activityDetails 원장에 저장(같은 사용자·summaryId 는 덮어쓰기) */
export async function saveGarminActivityDetails(input: {
  garminUserId: string
  summaryId: string
  activityId: string | null
  rawSummaryId: string | null
  fragment: GarminActivityDetailsRawFragment
}): Promise<void> {
  try {
    const db = createServiceRoleClient()
    const now = new Date().toISOString()
    const routePoints = input.fragment.routePoints ?? []
    const baseRow = {
      garmin_user_id: input.garminUserId,
      summary_id: input.summaryId,
      activity_id: input.activityId,
      raw_summary_id: input.rawSummaryId,
      laps: input.fragment.laps,
      laps_count: input.fragment.laps.length,
      samples_count: input.fragment.activityDetails.samplesCount,
      detail_summary: input.fragment.activityDetails.summary,
      received_at: input.fragment.lapsUpdatedAt,
      updated_at: now,
    }
    let { error } = await db.from('garmin_activity_details').upsert(
      {
        ...baseRow,
        route_points: routePoints.length >= 2 ? routePoints : [],
        route_points_count: routePoints.length >= 2 ? routePoints.length : 0,
      },
      { onConflict: 'garmin_user_id,summary_id' },
    )
    if (error && /route_points/i.test(error.message ?? '')) {
      // route_points 컬럼 추가 SQL 전에도 랩 저장은 계속되게 한다
      console.warn('[garmin] route_points 컬럼이 없습니다 — supabase/add-garmin-activity-route-points.sql 실행 필요')
      const retry = await db
        .from('garmin_activity_details')
        .upsert(baseRow, { onConflict: 'garmin_user_id,summary_id' })
      error = retry.error
    }
    if (error) {
      if (isMissingActivityDetailsTable(error)) {
        console.warn(
          '[garmin] garmin_activity_details 테이블이 없습니다 — supabase/add-garmin-activity-details.sql 실행 필요',
        )
        return
      }
      console.error('[garmin] saveGarminActivityDetails', error)
    }
  } catch (error) {
    console.error('[garmin] saveGarminActivityDetails failed', error)
  }
}

/** 사용자 + summary id(또는 activity id)로 보관된 activityDetails 행 조회 */
export async function getGarminActivityDetailsRows(input: {
  garminUserId: string
  candidateSummaryIds?: string[]
  activityId?: string | null
}): Promise<StoredGarminActivityDetailsRow[]> {
  const ids = Array.from(new Set((input.candidateSummaryIds ?? []).map((v) => String(v ?? '').trim()).filter(Boolean)))
  const activityId = input.activityId ? String(input.activityId).trim() : null
  if (!input.garminUserId || (ids.length === 0 && !activityId)) return []

  const found = new Map<string, StoredGarminActivityDetailsRow>()
  try {
    const db = createServiceRoleClient()
    if (ids.length > 0) {
      const { data, error } = await db
        .from('garmin_activity_details')
        .select('*')
        .eq('garmin_user_id', input.garminUserId)
        .in('summary_id', ids)
      if (error) {
        if (!isMissingActivityDetailsTable(error)) console.error('[garmin] getGarminActivityDetailsRows', error)
      } else {
        for (const row of (data as StoredGarminActivityDetailsRow[] | null) ?? []) {
          found.set(String(row.summary_id), row)
        }
      }
    }
    if (activityId) {
      const { data, error } = await db
        .from('garmin_activity_details')
        .select('*')
        .eq('garmin_user_id', input.garminUserId)
        .eq('activity_id', activityId)
      if (error) {
        if (!isMissingActivityDetailsTable(error)) console.error('[garmin] getGarminActivityDetailsRows(activity)', error)
      } else {
        for (const row of (data as StoredGarminActivityDetailsRow[] | null) ?? []) {
          if (!found.has(String(row.summary_id))) found.set(String(row.summary_id), row)
        }
      }
    }
  } catch (error) {
    console.error('[garmin] getGarminActivityDetailsRows failed', error)
  }
  return Array.from(found.values())
}

/** 보관된 activityDetails 중 랩이 가장 많은 행을 raw_payload 병합용 fragment 로 돌려준다 */
export async function getStoredActivityDetailsFragment(input: {
  garminUserId: string
  candidateSummaryIds?: string[]
  activityId?: string | null
}): Promise<GarminActivityDetailsRawFragment | null> {
  const rows = await getGarminActivityDetailsRows(input)
  if (rows.length === 0) return null
  const best = [...rows].sort((a, b) => {
    const la = Array.isArray(a.laps) ? a.laps.length : 0
    const lb = Array.isArray(b.laps) ? b.laps.length : 0
    return lb - la
  })[0]
  return storedDetailsToFragment(best)
}

type RawPayloadRow = { id: string; raw_payload: unknown }

async function mergeFragmentIntoRows(
  rows: RawPayloadRow[],
  fragment: GarminActivityDetailsRawFragment,
  update: (id: string, rawPatch: Record<string, unknown>) => Promise<void>,
): Promise<number> {
  let updated = 0
  const seen = new Set<string>()
  for (const row of rows) {
    if (!row || seen.has(row.id)) continue
    seen.add(row.id)
    const before = row.raw_payload && typeof row.raw_payload === 'object' ? row.raw_payload : {}
    const merged = mergeActivityDetailsIntoRaw(row.raw_payload, fragment)
    if (JSON.stringify(before) === JSON.stringify(merged)) continue
    await update(row.id, merged)
    updated += 1
  }
  return updated
}

/** 원스텝 garmin_activities 기존 행(같은 summaryId 또는 activityId·member_id)에 랩 병합 */
export async function mergeActivityDetailsIntoOnestepActivities(input: {
  memberId: string
  candidateSummaryIds: string[]
  activityId: string | null
  fragment: GarminActivityDetailsRawFragment
}): Promise<number> {
  const ids = Array.from(new Set((input.candidateSummaryIds ?? []).filter(Boolean)))
  try {
    const db = createServiceRoleClient()
    const rows: RawPayloadRow[] = []
    if (ids.length > 0) {
      const { data, error } = await db
        .from('garmin_activities')
        .select('id, raw_payload')
        .eq('member_id', input.memberId)
        .in('summary_id', ids)
      if (error) {
        console.error('[garmin] mergeActivityDetailsIntoOnestepActivities(summary)', error)
      } else {
        rows.push(...((data as RawPayloadRow[] | null) ?? []))
      }
    }
    if (input.activityId) {
      const { data, error } = await db
        .from('garmin_activities')
        .select('id, raw_payload')
        .eq('member_id', input.memberId)
        .eq('activity_id', input.activityId)
      if (error) {
        console.error('[garmin] mergeActivityDetailsIntoOnestepActivities(activity)', error)
      } else {
        rows.push(...((data as RawPayloadRow[] | null) ?? []))
      }
    }
    return await mergeFragmentIntoRows(rows, input.fragment, async (id, rawPatch) => {
      const { error } = await db.from('garmin_activities').update({ raw_payload: rawPatch }).eq('id', id)
      if (error) console.error('[garmin] mergeActivityDetailsIntoOnestepActivities update', id, error)
    })
  } catch (error) {
    console.error('[garmin] mergeActivityDetailsIntoOnestepActivities failed', error)
    return 0
  }
}

/** 크루원 crew_mileage_logs 기존 행(같은 garmin_summary_id·member_id)에 랩 병합 */
export async function mergeActivityDetailsIntoCrewMileageLogs(input: {
  memberId: string
  candidateSummaryIds: string[]
  fragment: GarminActivityDetailsRawFragment
}): Promise<number> {
  const ids = Array.from(new Set((input.candidateSummaryIds ?? []).filter(Boolean)))
  if (ids.length === 0) return 0
  try {
    const db = createServiceRoleClient()
    const { data, error } = await db
      .from('crew_mileage_logs')
      .select('id, raw_payload')
      .eq('member_id', input.memberId)
      .in('garmin_summary_id', ids)
    if (error) {
      if (!isMissingActivityDetailsTable(error)) {
        console.error('[garmin] mergeActivityDetailsIntoCrewMileageLogs', error)
      }
      return 0
    }
    const rows = (data as RawPayloadRow[] | null) ?? []
    return await mergeFragmentIntoRows(rows, input.fragment, async (id, rawPatch) => {
      const { error: updateError } = await db.from('crew_mileage_logs').update({ raw_payload: rawPatch }).eq('id', id)
      if (updateError) console.error('[garmin] mergeActivityDetailsIntoCrewMileageLogs update', id, updateError)
    })
  } catch (error) {
    console.error('[garmin] mergeActivityDetailsIntoCrewMileageLogs failed', error)
    return 0
  }
}

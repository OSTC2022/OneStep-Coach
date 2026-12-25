import 'server-only'

import { formatDurationFromSeconds, isGarminRunningActivity } from '@/lib/garmin/activity-parse'
import { getGarminConnectionByMemberId } from '@/lib/garmin/connections'
import { getKstDateKey } from '@/lib/date'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { computeVdotTrainingSummary, type GarminTrainingLog } from '@/lib/training-vdot'
import { formatRaceTime } from '@/lib/vdot'
import {
  extractRoutePointsFromRaw,
  extractStickerLapsFromRaw,
  extractStickerMetricsFromRaw,
  type StickerLap,
} from '@/lib/run-sticker'
import type { Member } from '@/lib/types'

/**
 * 원스텝 트레이닝 랩(/pace) 서버 데이터 — 로그인한 회원 본인의 가민 러닝 기록만 불러온다.
 *
 *  · 가민 기록은 garmin_activities 에서 member_id = 로그인 회원의 members.id 로만 조회한다.
 *    (호출자는 반드시 현재 로그인 사용자(auth.uid)와 연결된 본인 Member 를 넘긴다)
 *  · VDOT 는 가민 실제 러닝 기록만으로 산출한다(computeVdotTrainingSummary).
 *  · PB(5K/10K 등)는 running_league_records(원스텝 러닝리그 기록)에서 본인 행만 읽는다.
 *  · 읽기 전용 — 어떤 테이블도 수정하지 않는다.
 */

export type VdotDetailRun = {
  id: string
  /** 활동 날짜 키 (YYYY-MM-DD, KST) — 스티커 파일명·날짜 표시용 */
  dateKey: string
  /** garmin raw_payload 에 저장된 실제 랩 배열 (없으면 빈 배열 — 가짜 스플릿을 만들지 않는다) */
  laps: StickerLap[]
  /** garmin raw_payload.routePoints — [위도, 경도] 코스 (없으면 빈 배열) */
  routePoints: [number, number][]
  /** 시작 시각 epoch (초, UTC) — 정렬용 */
  startEpoch: number
  /** "12월 24일 (수) 20:41" */
  dateLabel: string
  /** "12/24 (수) 20:41" */
  shortDateLabel: string
  /** "트레드밀 러닝" · "야외 러닝" 등 */
  activityLabel: string
  distanceKm: number
  durationSec: number
  /** 초/km */
  paceSecPerKm: number
  avgHr: number | null
  maxHr: number | null
  deviceName: string | null
  /** averageRunCadenceInStepsPerMinute / runCadence → spm (없으면 null) */
  cadenceSpm: number | null
  /** activeKilocalories → kcal (없으면 null) */
  caloriesKcal: number | null
  /** totalElevationGainInMeters → m (없으면 null) */
  elevationGainM: number | null
  /** totalElevationLossInMeters → m (없으면 null) */
  elevationLossM: number | null
}

export type VdotChecklistData = {
  pb5k: string | null
  pb10k: string | null
  pbHalf: string | null
  pbFull: string | null
  /** 가민 기록 중 가장 높은 최대심박수(실제 최대심박수 측정값은 아님) */
  maxObservedHr: number | null
  /** 20분 이상 지속 + 심박 기록이 있는 러닝 수 */
  longRunCount: number
  /** 그중 가장 긴 기록 요약 (예: "13.6km · 60:01 · 평균 118 / 최대 133 bpm") */
  longRunSummary: string | null
  /** 가민 raw_payload 에 젖산역치(lactate threshold) 값이 있는지 */
  hasGarminLactate: boolean
  /** 가민 트레드밀 러닝 기록 수 */
  treadmillRunCount: number
  /** 트레드밀 raw_payload 에 경사도(grade/incline) 값이 있는지 */
  hasTreadmillSlope: boolean
  /** 심박 데이터가 있는 최근 러닝 수 */
  runsWithHr: number
  /** 가민 wellness 최근 안정시 심박수(있으면 HRrest 기본 제안용) */
  garminRestingHr: number | null
}

export type VdotDetailData = {
  runs: VdotDetailRun[]
  vdot: number | null
  vdotLevel: string | null
  vdotHint: string | null
  checklist: VdotChecklistData
  /** 최신 기록 중 심박이 있는 첫 기록 id (기본 선택) */
  defaultRunId: string | null
  defaultHrMax: number
  /** 본인 가민 기록 중 최고 최대심박수(max_hr) — HRmax 1탭 제안용 (타인 기록 절대 미포함) */
  garminMaxHr: number | null
  /** 가민 wellness 최근 안정시 심박수 — HRrest 기본 제안용 */
  garminRestingHr: number | null
  /** 현재 로그인한 회원 본인이 garmin_connections 에 연결돼 있는지 (러닝 기록 0건이어도 연동 완료로 안내) */
  isGarminConnected: boolean
}

export const EMPTY_VDOT_DETAIL_DATA: VdotDetailData = {
  runs: [],
  vdot: null,
  vdotLevel: null,
  vdotHint: null,
  defaultRunId: null,
  defaultHrMax: 175,
  garminMaxHr: null,
  garminRestingHr: null,
  isGarminConnected: false,
  checklist: {
    pb5k: null,
    pb10k: null,
    pbHalf: null,
    pbFull: null,
    maxObservedHr: null,
    longRunCount: 0,
    longRunSummary: null,
    hasGarminLactate: false,
    treadmillRunCount: 0,
    hasTreadmillSlope: false,
    runsWithHr: 0,
    garminRestingHr: null,
  },
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
const KST_OFFSET_SEC = 9 * 3600

type RawPayload = Record<string, unknown>

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return null
}

function activityLabelFromType(rawType: string | null | undefined): string {
  const t = String(rawType ?? '').toUpperCase()
  if (t.includes('TREADMILL') || t.includes('INDOOR')) return '트레드밀 러닝'
  if (t.includes('TRAIL')) return '트레일 러닝'
  if (t.includes('TRACK')) return '트랙 러닝'
  if (t.includes('RUN')) return '야외 러닝'
  return '러닝'
}

function hasAnyKey(raw: RawPayload, needles: string[]): boolean {
  return Object.keys(raw).some((k) => needles.some((n) => k.toLowerCase().includes(n)))
}

function kstLabels(startEpochSec: number): { dateLabel: string; shortDateLabel: string } {
  const d = new Date((startEpochSec + KST_OFFSET_SEC) * 1000)
  const y = d.getUTCFullYear()
  const mo = d.getUTCMonth() + 1
  const da = d.getUTCDate()
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  const wd = WEEKDAYS[d.getUTCDay()]
  const nowY = new Date(Date.now() + KST_OFFSET_SEC * 1000).getUTCFullYear()
  return {
    dateLabel: `${mo}월 ${da}일 (${wd}) ${hh}:${mm}`,
    shortDateLabel: `${y === nowY ? '' : `${y}.`}${mo}/${da} (${wd}) ${hh}:${mm}`,
  }
}

function kstDateKeyFromEpoch(startEpochSec: number): string {
  const d = new Date((startEpochSec + KST_OFFSET_SEC) * 1000)
  const y = d.getUTCFullYear()
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0')
  const da = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${mo}-${da}`
}

type GarminActivityRow = {
  id: string
  activity_type: string | null
  activity_name: string | null
  start_time_utc: string | null
  duration_seconds: number | null
  distance_meters: number | string | null
  avg_pace_min_per_km: number | string | null
  avg_hr: number | null
  max_hr: number | null
  device_name: string | null
  raw_payload: unknown
}

type LeagueRecordRow = {
  distance_event: string | null
  record_phase: string | null
  time_text: string | null
  time_seconds: number | null
  measured_at: string | null
}

function formatPbTime(timeSeconds: number | null, timeText: string | null): string | null {
  const sec = Number(timeSeconds)
  if (Number.isFinite(sec) && sec > 0) return formatRaceTime(sec)
  const text = String(timeText ?? '').trim()
  return text || null
}

/** 회원의 가민 러닝 최근 기록 + VDOT + 자료 체크리스트를 한 번에 불러온다 */
export async function loadVdotDetailData(member: Member): Promise<VdotDetailData> {
  const db = createServiceRoleClient()
  const today = getKstDateKey()

  const [activitiesRes, recordsRes, wellnessRes, garminConnection] = await Promise.all([
    db
      .from('garmin_activities')
      .select(
        'id, activity_type, activity_name, start_time_utc, duration_seconds, distance_meters, avg_pace_min_per_km, avg_hr, max_hr, device_name, raw_payload',
      )
      .eq('member_id', member.id)
      .order('start_time_utc', { ascending: false })
      .limit(200),
    db
      .from('running_league_records')
      .select('distance_event, record_phase, time_text, time_seconds, measured_at')
      .eq('member_id', member.id)
      .in('distance_event', ['5km', '10km', 'half', 'full'])
      .order('measured_at', { ascending: false })
      .limit(60),
    db
      .from('garmin_wellness_daily')
      .select('metric_date, resting_hr')
      .eq('member_id', member.id)
      .not('resting_hr', 'is', null)
      .order('metric_date', { ascending: false })
      .limit(1),
    // 본인(member.id)의 가민 연동 여부만 확인 — 타인 연결은 조회하지 않는다
    getGarminConnectionByMemberId(member.id).catch((error) => {
      console.warn('[vdot-detail] garmin_connections read failed', error instanceof Error ? error.message : error)
      return null
    }),
  ])

  if (activitiesRes.error) {
    console.warn('[vdot-detail] garmin_activities read failed', activitiesRes.error.message)
  }
  if (recordsRes.error) {
    console.warn('[vdot-detail] running_league_records read failed', recordsRes.error.message)
  }

  const rows = ((activitiesRes.data as GarminActivityRow[] | null) ?? []).filter(
    (r) => r && r.id && num(r.distance_meters) != null && Number(r.distance_meters) > 0,
  )

  let maxObservedHr: number | null = null
  let hasGarminLactate = false
  let hasTreadmillSlope = false
  let treadmillRunCount = 0

  const parsed: VdotDetailRun[] = []
  const trainingLogs: GarminTrainingLog[] = []

  for (const r of rows) {
    const raw = (r.raw_payload && typeof r.raw_payload === 'object' ? r.raw_payload : {}) as RawPayload
    const rawType = String(raw.activityType ?? r.activity_type ?? '')
    if (!isGarminRunningActivity(rawType, r.activity_name)) continue

    if (hasAnyKey(raw, ['lactate'])) hasGarminLactate = true
    if (/TREADMILL|INDOOR/.test(rawType.toUpperCase())) {
      treadmillRunCount += 1
      if (hasAnyKey(raw, ['grade', 'incline', 'elevationgain'])) hasTreadmillSlope = true
    }

    const avgHrRaw = num(r.avg_hr) ?? num(raw.averageHeartRateInBeatsPerMinute) ?? num(raw.averageHR)
    const maxHrRaw = num(r.max_hr) ?? num(raw.maxHeartRateInBeatsPerMinute) ?? num(raw.maxHR)
    const avgHr = avgHrRaw != null && avgHrRaw > 30 && avgHrRaw < 250 ? Math.round(avgHrRaw) : null
    const maxHr = maxHrRaw != null && maxHrRaw > 30 && maxHrRaw < 250 ? Math.round(maxHrRaw) : null
    if (maxHr != null) maxObservedHr = maxObservedHr == null ? maxHr : Math.max(maxObservedHr, maxHr)

    const isoEpoch = r.start_time_utc ? Math.floor(Date.parse(r.start_time_utc) / 1000) : NaN
    const rawEpoch = num(raw.startTimeInSeconds)
    const startEpoch = Number.isFinite(isoEpoch) && isoEpoch > 0 ? isoEpoch : rawEpoch ?? 0
    if (startEpoch <= 0) continue

    const durationRaw = Number(r.duration_seconds ?? raw.durationInSeconds ?? 0)
    const durationSec = Number.isFinite(durationRaw) ? Math.round(durationRaw) : 0
    const distanceKm = Number(r.distance_meters) / 1000
    if (!Number.isFinite(distanceKm) || distanceKm <= 0 || durationSec <= 0) continue

    const paceMinPerKmRaw = num(r.avg_pace_min_per_km) ?? num(raw.averagePaceInMinutesPerKilometer)
    const paceSecPerKm =
      paceMinPerKmRaw != null && paceMinPerKmRaw > 0
        ? Math.round(paceMinPerKmRaw * 60)
        : Math.round(durationSec / distanceKm)

    const labels = kstLabels(startEpoch)
    const metrics = extractStickerMetricsFromRaw(raw)
    parsed.push({
      id: r.id,
      dateKey: kstDateKeyFromEpoch(startEpoch),
      laps: extractStickerLapsFromRaw(raw),
      routePoints: extractRoutePointsFromRaw(raw),
      startEpoch,
      dateLabel: labels.dateLabel,
      shortDateLabel: labels.shortDateLabel,
      activityLabel: activityLabelFromType(rawType),
      distanceKm,
      durationSec,
      paceSecPerKm,
      avgHr,
      maxHr,
      deviceName: r.device_name ?? (typeof raw.deviceName === 'string' ? raw.deviceName : null),
      cadenceSpm: metrics.cadenceSpm,
      caloriesKcal: metrics.caloriesKcal,
      elevationGainM: metrics.elevationGainM,
      elevationLossM: metrics.elevationLossM,
    })

    trainingLogs.push({
      activity_date: kstDateKeyFromEpoch(startEpoch),
      distance_km: distanceKm,
      duration_seconds: durationSec,
      activity_type: rawType,
    })
  }

  // 최신순 정렬 후 1km 이상 기록을 드롭다운용으로 최대 12개
  parsed.sort((a, b) => b.startEpoch - a.startEpoch)
  const candidates = parsed.filter((r) => r.distanceKm >= 1 && r.durationSec > 0)
  const runs = candidates.slice(0, 12)

  // 20분 이상 지속 + 심박 기록 있는 러닝 (체크리스트용)
  const longRuns = candidates
    .filter((r) => r.durationSec >= 20 * 60 && r.avgHr != null)
    .sort((a, b) => b.durationSec - a.durationSec)
  const longest = longRuns[0] ?? null
  const longRunSummary = longest
    ? `${longest.distanceKm.toFixed(2).replace(/\.?0+$/, '')} km · ${formatDurationFromSeconds(longest.durationSec) ?? `${Math.round(longest.durationSec / 60)}분`} · 평균 ${longest.avgHr}${longest.maxHr != null ? ` / 최대 ${longest.maxHr}` : ''} bpm`
    : null

  let vdot: number | null = null
  let vdotLevel: string | null = null
  let vdotHint: string | null = null
  try {
    const summary = computeVdotTrainingSummary({ garminLogs: trainingLogs, today })
    if (summary) {
      vdot = summary.vdot
      vdotLevel = summary.level
      vdotHint = summary.levelHint
    }
  } catch (error) {
    console.warn('[vdot-detail] vdot summary failed', error instanceof Error ? error.message : error)
  }

  // PB — 러닝리그 기록(running_league_records)에서 종목별 최고 기록
  const pb: Record<string, string | null> = { '5km': null, '10km': null, half: null, full: null }
  if (!recordsRes.error) {
    const bestSec: Record<string, number> = {}
    for (const rec of (recordsRes.data as LeagueRecordRow[] | null) ?? []) {
      const ev = String(rec.distance_event ?? '')
      if (!(ev in pb)) continue
      const sec = Number(rec.time_seconds)
      const text = formatPbTime(Number.isFinite(sec) && sec > 0 ? sec : null, rec.time_text)
      if (!text) continue
      if (pb[ev] == null) pb[ev] = text
      if (Number.isFinite(sec) && sec > 0 && (bestSec[ev] == null || sec < bestSec[ev])) {
        bestSec[ev] = sec
        pb[ev] = text
      }
    }
  }

  const restingHrRaw = !wellnessRes.error
    ? num((wellnessRes.data as Array<{ resting_hr?: number | null }> | null)?.[0]?.resting_hr)
    : null
  const garminRestingHr =
    restingHrRaw != null && restingHrRaw >= 30 && restingHrRaw <= 100 ? Math.round(restingHrRaw) : null

  const runsWithHr = candidates.filter((r) => r.avgHr != null && r.maxHr != null).length
  const defaultRunId = runs.find((r) => r.avgHr != null)?.id ?? runs[0]?.id ?? null

  return {
    runs,
    vdot,
    vdotLevel,
    vdotHint,
    defaultRunId,
    defaultHrMax: 175,
    garminMaxHr: maxObservedHr,
    garminRestingHr,
    isGarminConnected: Boolean(garminConnection),
    checklist: {
      pb5k: pb['5km'],
      pb10k: pb['10km'],
      pbHalf: pb.half,
      pbFull: pb.full,
      maxObservedHr,
      longRunCount: longRuns.length,
      longRunSummary,
      hasGarminLactate,
      treadmillRunCount,
      hasTreadmillSlope,
      runsWithHr,
      garminRestingHr,
    },
  }
}

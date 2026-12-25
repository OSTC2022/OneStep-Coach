import { formatDurationFromSeconds } from '@/lib/garmin/activity-parse'
import { getKstDateKey, shiftDateKey } from '@/lib/date'
import { vdotFromRace } from '@/lib/vdot'

/**
 * 원스텝 트레이닝 랩(/pace) VDOT 산출 — 가민 실제 러닝 기록만 사용한다.
 *
 *  · 수기 PB 는 VDOT 산출에 사용하지 않는다 (체크리스트 참고용).
 *  · 단계적 폴백으로 자료가 부족한 만큼만이라도 산출한다:
 *    1순위: 최근 90일 · 3km 이상 · 실외 러닝 (5km 이상 우선)
 *    2순위: 최근 90일 · 1.5km 이상 (실외 우선, 없으면 트레드밀·실내 포함)
 *    3순위: 전체 기간 · 1km 이상 (실외 우선, 없으면 트레드밀 포함) — 최고 기록 활용
 *    4순위: 가민 러닝 기록이 1km 이상 1건도 없으면 null → 화면에서 안내 문구 표시
 *  · 2·3순위로 산출된 경우 isFallback = true ("보유 가민 기록 기반 참고치").
 */

export type VdotTrainingSummary = {
  vdot: number
  vdotLabel: string
  level: string
  levelHint: string
  source: 'garmin'
  garminVdot: number
  garminDetail: string
  analyzedRuns: number
  usedTreadmill: boolean
  tier: 1 | 2 | 3
  isFallback: boolean
}

export type GarminTrainingLog = {
  /** KST 날짜 키 YYYY-MM-DD */
  activity_date: string
  distance_km: number | string | null
  duration_seconds: number | null
  activity_type?: string | null
}

/** VDOT 산출에 사용하는 가민 기록 기간(오늘 포함 최근 90일) */
export const VDOT_WINDOW_DAYS = 90
/** 1순위: 최소 거리(km) */
export const VDOT_MIN_DISTANCE_KM = 3
/** 2순위 폴백(최근 90일) 최소 거리(km) */
export const VDOT_FALLBACK_MIN_DISTANCE_KM = 1.5
/** 3순위 폴백(전체 기간) 최소 거리(km) */
export const VDOT_ALLTIME_MIN_DISTANCE_KM = 1
/** 신뢰도가 높은 5km 이상 기록을 우선 사용 */
export const VDOT_PREFERRED_DISTANCE_KM = 5

type RunningKind = 'outdoor' | 'treadmill'

/**
 * VDOT 산출에 쓸 수 있는 가민 러닝 종목인지 판별한다.
 *  · 야외 러닝 → "outdoor"
 *  · 트레드밀·실내 러닝 → "treadmill" (야외 기록이 없을 때만 보조 기준)
 *  · 걷기·자전거·수영·근력·휠체어 등은 null
 */
export function classifyGarminRunningType(activityType: string | null | undefined): RunningKind | null {
  const raw = String(activityType ?? '').trim().toUpperCase()
  if (!raw) return 'outdoor'
  if (/WHEELCHAIR/.test(raw)) return null
  if (/TREADMILL|INDOOR|VIRTUAL/.test(raw)) {
    return /RUN|TREADMILL/.test(raw) ? 'treadmill' : null
  }
  if (
    /WALK|HIKE|HIKING|BIKE|CYCLE|CYCLING|SWIM|STRENGTH|YOGA|PILATES|ELLIPTICAL|ROWING|MULTI_SPORT|SAMPLE|CARDIO/.test(
      raw,
    ) &&
    !/RUN/.test(raw)
  ) {
    return null
  }
  if (/RUN|JOG/.test(raw)) return 'outdoor'
  return null
}

function formatShortDateKst(dateKey: string): string {
  const mo = Number(dateKey.slice(5, 7))
  const da = Number(dateKey.slice(8, 10))
  if (!Number.isFinite(mo) || !Number.isFinite(da)) return dateKey
  return `${mo}/${da}`
}

function formatPaceMinPerKm(secPerKm: number): string {
  const rounded = Math.round(secPerKm)
  const m = Math.floor(rounded / 60)
  const s = rounded % 60
  return `${m}'${String(s).padStart(2, '0')}"`
}

export function computeVdotTrainingSummary(input: {
  garminLogs: GarminTrainingLog[]
  /** 기준일 KST 날짜 키(YYYY-MM-DD). 생략 시 오늘(KST) */
  today?: string
}): VdotTrainingSummary | null {
  const today = input.today ?? getKstDateKey()
  const startDate = shiftDateKey(today, -(VDOT_WINDOW_DAYS - 1))

  const base = input.garminLogs
    .map((log) => {
      const activityType = log.activity_type ?? null
      return {
        date: String(log.activity_date ?? '').slice(0, 10),
        km: Number(log.distance_km ?? 0),
        sec: Number(log.duration_seconds ?? 0),
        kind: classifyGarminRunningType(activityType),
      }
    })
    .filter(
      (log): log is typeof log & { kind: RunningKind } =>
        /^\d{4}-\d{2}-\d{2}$/.test(log.date) &&
        log.date <= today &&
        log.kind !== null &&
        Number.isFinite(log.km) &&
        log.km > 0 &&
        Number.isFinite(log.sec) &&
        log.sec > 0,
    )

  if (base.length === 0) return null

  const recent = base.filter(
    (log) => log.date >= startDate && log.km >= VDOT_ALLTIME_MIN_DISTANCE_KM,
  )

  type Candidate = (typeof base)[number]

  function pickPool(
    outdoorFirst: Candidate[],
    treadmillFallback: Candidate[],
  ): { pool: Candidate[]; usedTreadmill: boolean } {
    const outdoorPreferred = outdoorFirst.filter((log) => log.km >= VDOT_PREFERRED_DISTANCE_KM)
    const outdoorAny = outdoorFirst
    const treadmillPreferred = treadmillFallback.filter((log) => log.km >= VDOT_PREFERRED_DISTANCE_KM)
    if (outdoorPreferred.length > 0) return { pool: outdoorPreferred, usedTreadmill: false }
    if (outdoorAny.length > 0) return { pool: outdoorAny, usedTreadmill: false }
    if (treadmillPreferred.length > 0) return { pool: treadmillPreferred, usedTreadmill: true }
    if (treadmillFallback.length > 0) return { pool: treadmillFallback, usedTreadmill: true }
    return { pool: [], usedTreadmill: false }
  }

  let tier: 1 | 2 | 3 = 1
  let pool: Candidate[] = []
  let usedTreadmill = false

  // 1순위: 최근 90일 · 3km 이상 · 실외 러닝
  {
    const outdoor = recent.filter((log) => log.kind === 'outdoor' && log.km >= VDOT_MIN_DISTANCE_KM)
    if (outdoor.length > 0) {
      const pref = outdoor.filter((log) => log.km >= VDOT_PREFERRED_DISTANCE_KM)
      pool = pref.length > 0 ? pref : outdoor
      usedTreadmill = false
      tier = 1
    }
  }

  // 2순위: 최근 90일 · 1.5km 이상 (실외 우선, 없으면 트레드밀·실내 포함)
  if (pool.length === 0) {
    const recent15 = recent.filter((log) => log.km >= VDOT_FALLBACK_MIN_DISTANCE_KM)
    const picked = pickPool(
      recent15.filter((log) => log.kind === 'outdoor'),
      recent15.filter((log) => log.kind === 'treadmill'),
    )
    pool = picked.pool
    usedTreadmill = picked.usedTreadmill
    tier = 2
  }

  // 3순위: 전체 기간 · 1km 이상 (실외 우선, 없으면 트레드밀 포함)
  if (pool.length === 0) {
    const all1 = base.filter((log) => log.km >= VDOT_ALLTIME_MIN_DISTANCE_KM)
    const picked = pickPool(
      all1.filter((log) => log.kind === 'outdoor'),
      all1.filter((log) => log.kind === 'treadmill'),
    )
    pool = picked.pool
    usedTreadmill = picked.usedTreadmill
    tier = 3
  }

  if (pool.length === 0) return null

  let garminVdot: number | null = null
  let garminDetail = ''
  for (const log of pool) {
    const meters = log.km * 1000
    const vdot = vdotFromRace(meters, log.sec)
    if (!Number.isFinite(vdot) || vdot < 18 || vdot > 95) continue
    const pace = log.sec / log.km
    if (garminVdot === null || vdot > garminVdot) {
      garminVdot = vdot
      const durationText = formatDurationFromSeconds(log.sec) ?? `${Math.round(log.sec)}초`
      garminDetail = `${formatShortDateKst(log.date)} · ${log.km.toFixed(2).replace(/\.?0+$/, '')}km · ${durationText} (${formatPaceMinPerKm(pace)})${log.kind === 'treadmill' ? ' · 트레드밀' : ''}`
    }
  }

  if (garminVdot === null) return null

  const safe = Math.max(20, Math.min(90, garminVdot))
  const level =
    safe < 30
      ? '스타터'
      : safe < 40
        ? '클럽 러너'
        : safe < 50
          ? '상급 러너'
          : safe < 60
            ? '엘리트'
            : safe < 70
              ? '국내 정상급'
              : '월드클래스'
  const levelHint =
    safe < 30
      ? '달리기 습관을 만드는 단계'
      : safe < 40
        ? '지구력 베이스를 쌓는 단계'
        : safe < 50
          ? '대회 기록을 끌어올리는 단계'
          : safe < 60
            ? '전문 훈련이 기록을 가르는 단계'
            : safe < 70
              ? '상위 대회권 퍼포먼스'
              : '세계 정상권 퍼포먼스'

  return {
    vdot: safe,
    vdotLabel: safe.toFixed(1),
    level,
    levelHint,
    source: 'garmin',
    garminVdot: Number(garminVdot.toFixed(1)),
    garminDetail,
    analyzedRuns: pool.length,
    usedTreadmill,
    tier,
    isFallback: tier !== 1,
  }
}

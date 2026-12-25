/**
 * Garmin Health API `activityDetails` (구간/랩 상세) 파싱·정규화 — 순수 모듈 (외부 의존성 0)
 *
 *  · `@/` 별칭·server-only import 없이 단독으로 동작한다 (node --test 타입 스트리핑 단위 테스트용).
 *  · 웹훅 Push 본문의 `activityDetails: [{ userId, summaryId, activityId, summary, samples, laps }]` 항목 하나를
 *    받아 크루원(booster-crew) 스티커·공유 카드가 읽는 표준 `laps` 배열로 정규화한다.
 *  · 저장 포맷은 기존 12/22 13.22km(가민 개인 API FIT) 랩과 같은 camelCase 정규화 객체다:
 *      { lapIndex, distanceKm, durationSeconds, paceSecPerKm, averageHR, maxHR, totalCalories, trigger, startTime }
 *    크루원 `lib/share-card.ts#extractLapsFromRaw` · `lib/run-sticker.ts` 가 그대로 읽는다.
 *  · 가민 Activity Details 의 실제 `laps[]` 항목은 `startTimeInSeconds` 만 들어오는 경우가 많다.
 *    그때는 초 단위 `samples[]`(totalDistanceInMeters · timerDurationInSeconds · heartRate · speedMetersPerSecond)로
 *    랩 경계(start ~ 다음 랩 start) 구간의 거리·시간·평균/최대 심박을 계산해 랩 테이블을 만든다.
 *    (가짜 수치를 만들지 않는다 — 샘플·거리 근거가 없는 랩은버린다.)
 */

export const ACTIVITY_DETAILS_LAPS_SOURCE = 'garmin_activity_details_push'

/** 요약(activities) 웹훅이 다시 와도 activityDetails 가 남긴 랩·GPS 코스 관련 키는 덮어쓰지 않는다 */
export const ACTIVITY_DETAILS_PRESERVED_RAW_KEYS = [
  'laps',
  'lapsSource',
  'lapsActivityId',
  'lapsUpdatedAt',
  'activityDetails',
  'routePoints',
  'routePointsCount',
] as const

/** GPS 코스 저장 한 점 — [위도, 경도] 소수점 5자리 (~1m). JSON 이 가벼운 튜플 배열 */
export type GarminRoutePoint = [number, number]

export type GarminActivityDetailsLap = {
  lapIndex: number
  distanceKm: number
  durationSeconds: number
  paceSecPerKm: number
  averageHR: number | null
  maxHR: number | null
  totalCalories: number | null
  trigger: string | null
  startTime: string | null
}

export type GarminActivityDetailsSummary = {
  /** 원본 activityDetails.summaryId (예: "25468569519-detail") */
  summaryId: string | null
  activityId: string | null
  /** activityDetails.summary 원본 요약 (samples 원본은 저장하지 않고 개수만 남긴다) */
  summary: Record<string, unknown> | null
  lapsCount: number
  samplesCount: number
  routePointsCount?: number
  receivedAt: string
}

export type GarminActivityDetailsRawFragment = {
  laps: GarminActivityDetailsLap[]
  lapsSource: string
  lapsActivityId: string | null
  lapsUpdatedAt: string
  activityDetails: GarminActivityDetailsSummary
  /** samples[] 에서 추출·압축한 GPS 코스 — 유효 점 2개 이상일 때만 있다 (트레드밀 등은 없음) */
  routePoints?: GarminRoutePoint[]
  routePointsCount?: number
}

export type GarminActivityDetailItem = {
  userId?: unknown
  summaryId?: unknown
  activityId?: unknown
  summary?: unknown
  laps?: unknown
  samples?: unknown
  [key: string]: unknown
}

export type GarminActivityDetailKey = {
  rawSummaryId: string | null
  baseSummaryId: string | null
  activityId: string | null
  /** 행 매칭에 쓸 후보 summary id 들 (중복 제거) */
  candidateSummaryIds: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function cleanString(value: unknown): string | null {
  if (value == null) return null
  if (typeof value === 'string') {
    const t = value.trim()
    return t || null
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    if (trimmed.includes(':')) {
      const parts = trimmed.split(':').map(Number)
      if (parts.some((n) => !Number.isFinite(n))) return null
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
      if (parts.length === 2) return parts[0] * 60 + parts[1]
      return null
    }
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function pickNumber(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) {
      const n = toNumber(obj[key])
      if (n !== null) return n
    }
  }
  return null
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) {
      const s = cleanString(obj[key])
      if (s !== null) return s
    }
  }
  return null
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function validHr(value: number | null): number | null {
  if (value == null || !Number.isFinite(value)) return null
  if (value <= 30 || value >= 260) return null
  return Math.round(value)
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function round5(value: number): number {
  return Math.round(value * 1e5) / 1e5
}

/**
 * activityDetails.samples[] 에서 GPS 좌표(위도·경도)를 순서대로 추출해 균등 리샘플한다.
 *  · 유효 조건: 유한한 수, 위도 -90~90, 경도 -180~180
 *  · 최대 maxPoints(기본 200)점으로 균등 샘플링(첫 점·마지막 점 포함)
 *  · 소수점 5자리 반올림(~1m) → [lat, lng] 튜플 배열 (매우 가벼운 JSON)
 *  · 유효 점 2개 미만(트레드밀 등)이면 빈 배열 — 저장하지 않는다
 */
export function extractRoutePointsFromSamples(
  samples: unknown,
  maxPoints = 200,
): GarminRoutePoint[] {
  if (!Array.isArray(samples)) return []
  const valid: GarminRoutePoint[] = []
  for (const item of samples) {
    if (!isRecord(item)) continue
    const lat = finiteNumber(item.latitudeInDegree)
    const lng = finiteNumber(item.longitudeInDegree)
    if (lat === null || lng === null) continue
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue
    valid.push([round5(lat), round5(lng)])
  }
  if (valid.length < 2) return []
  const limit = Number.isFinite(maxPoints) ? Math.max(2, Math.floor(maxPoints)) : 200
  if (valid.length <= limit) return valid
  const out: GarminRoutePoint[] = []
  for (let i = 0; i < limit; i += 1) {
    const idx = Math.round((i * (valid.length - 1)) / (limit - 1))
    out.push(valid[idx])
  }
  return out
}

function epochSecondsToIso(seconds: number | null): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null
  const date = new Date(seconds * 1000)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

const DISTANCE_KM_KEYS = ['distanceKm', 'distance_km', 'distanceInKm']
const DISTANCE_METER_KEYS = ['distanceInMeters', 'distanceMeters', 'distance_meters', 'distance']
const DURATION_KEYS = [
  'durationSeconds',
  'durationInSeconds',
  'duration_seconds',
  'elapsedDuration',
  'duration',
  'elapsedTime',
  'time',
]
const PACE_SEC_KEYS = ['paceSecPerKm', 'pace_sec_per_km']
const PACE_MIN_PER_KM_KEYS = [
  'averagePaceInMinutesPerKilometer',
  'averagePaceInMinPerKm',
  'paceInMinutesPerKilometer',
]
const SPEED_KEYS = ['averageSpeedInMetersPerSecond', 'averageSpeedMps', 'speedMetersPerSecond', 'speed']
const AVG_HR_KEYS = [
  'averageHR',
  'averageHeartRateInBeatsPerMinute',
  'avgHr',
  'avg_hr',
  'averageHeartRate',
  'heartRate',
]
const MAX_HR_KEYS = ['maxHR', 'maxHeartRateInBeatsPerMinute', 'maxHr', 'max_hr', 'maxHeartRate']
const CALORIES_KEYS = ['totalCalories', 'calories', 'activeKilocalories']
const TRIGGER_KEYS = ['trigger', 'lapTrigger']
const START_ISO_KEYS = ['startTime', 'startTimeIso']
const START_EPOCH_KEYS = ['startTimeInSeconds', 'start_time_in_seconds']
const LAP_INDEX_KEYS = ['lapIndex', 'index', 'lap', 'lapNumber', 'order']

function lapStartSeconds(item: Record<string, unknown>): number | null {
  const epoch = pickNumber(item, START_EPOCH_KEYS)
  if (epoch != null && epoch > 0) return epoch
  const iso = pickString(item, START_ISO_KEYS)
  if (iso) {
    const ms = Date.parse(iso)
    if (Number.isFinite(ms) && ms > 0) return Math.floor(ms / 1000)
  }
  return null
}

/** 랩 항목 자체에 거리·시간·속도 값이 들어 있는지 (가민 Health API 는 보통 startTimeInSeconds 만 준다) */
function itemHasOwnLapMeasures(item: Record<string, unknown>): boolean {
  const keys = [...DISTANCE_KM_KEYS, ...DISTANCE_METER_KEYS, ...DURATION_KEYS, ...PACE_SEC_KEYS, ...SPEED_KEYS]
  return keys.some((key) => {
    if (item[key] === undefined || item[key] === null) return false
    const n = toNumber(item[key])
    return n !== null && n > 0
  })
}

function normalizeRichLap(item: Record<string, unknown>, fallbackIndex: number): GarminActivityDetailsLap | null {
  let distanceKm = pickNumber(item, DISTANCE_KM_KEYS)
  if (distanceKm == null) {
    const meters = pickNumber(item, DISTANCE_METER_KEYS)
    if (meters != null) distanceKm = meters / 1000
  }

  let paceSecPerKm = pickNumber(item, PACE_SEC_KEYS)
  if (paceSecPerKm == null || paceSecPerKm <= 0) {
    const minPerKm = pickNumber(item, PACE_MIN_PER_KM_KEYS)
    if (minPerKm != null && minPerKm > 0) paceSecPerKm = minPerKm * 60
  }
  if (paceSecPerKm == null || paceSecPerKm <= 0) {
    const speed = pickNumber(item, SPEED_KEYS)
    if (speed != null && speed > 0) paceSecPerKm = 1000 / speed
  }

  let durationSeconds = pickNumber(item, DURATION_KEYS)
  if (durationSeconds == null && distanceKm != null && paceSecPerKm != null && paceSecPerKm > 0) {
    durationSeconds = distanceKm * paceSecPerKm
  }
  if (distanceKm == null && durationSeconds != null && paceSecPerKm != null && paceSecPerKm > 0) {
    distanceKm = durationSeconds / paceSecPerKm
  }
  if (distanceKm == null || durationSeconds == null || distanceKm <= 0 || durationSeconds <= 0) {
    return null
  }
  if (paceSecPerKm == null || paceSecPerKm <= 0) paceSecPerKm = durationSeconds / distanceKm

  const avgHr = pickNumber(item, AVG_HR_KEYS)
  const maxHr = pickNumber(item, MAX_HR_KEYS)
  const totalCalories = pickNumber(item, CALORIES_KEYS)
  const rawIndex = pickNumber(item, LAP_INDEX_KEYS)
  const startIso = pickString(item, START_ISO_KEYS) ?? epochSecondsToIso(pickNumber(item, START_EPOCH_KEYS))

  return {
    lapIndex: rawIndex != null && rawIndex >= 1 ? Math.round(rawIndex) : fallbackIndex + 1,
    distanceKm: round(distanceKm, 3),
    durationSeconds: round(durationSeconds, 3),
    paceSecPerKm: round(paceSecPerKm, 2),
    averageHR: validHr(avgHr),
    maxHR: validHr(maxHr),
    totalCalories: totalCalories != null && totalCalories >= 0 ? Math.round(totalCalories) : null,
    trigger: pickString(item, TRIGGER_KEYS),
    startTime: startIso,
  }
}

type SamplePoint = {
  t: number
  dist: number | null
  timer: number | null
  hr: number | null
  speed: number | null
}

function parseSamples(raw: unknown): SamplePoint[] {
  if (!Array.isArray(raw)) return []
  const out: SamplePoint[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    const t = pickNumber(item, ['startTimeInSeconds', 'timestamp'])
    if (t == null || t <= 0) continue
    const timer =
      pickNumber(item, ['timerDurationInSeconds']) ?? pickNumber(item, ['clockDurationInSeconds'])
    out.push({
      t,
      dist: pickNumber(item, ['totalDistanceInMeters', 'distanceInMeters']),
      timer: timer != null && timer >= 0 ? timer : null,
      hr: pickNumber(item, ['heartRate', 'heartRateInBeatsPerMinute']),
      speed: pickNumber(item, ['speedMetersPerSecond', 'speed']),
    })
  }
  out.sort((a, b) => a.t - b.t)
  return out
}

function sampleDerivedLaps(
  lapStarts: number[],
  samples: SamplePoint[],
  summary: Record<string, unknown> | null,
): GarminActivityDetailsLap[] {
  if (samples.length === 0 || lapStarts.length === 0) return []

  const summaryStart = summary ? pickNumber(summary, ['startTimeInSeconds', 'start_time_in_seconds']) : null
  const summaryDuration = summary ? pickNumber(summary, DURATION_KEYS) : null
  const firstSample = samples[0]
  const lastSample = samples[samples.length - 1]

  let activityEnd: number
  if (summaryStart != null && summaryStart > 0 && summaryDuration != null && summaryDuration > 0) {
    activityEnd = Math.round(summaryStart + summaryDuration)
  } else {
    activityEnd = lastSample.t + 1
  }
  const lastLapStart = lapStarts[lapStarts.length - 1]
  if (activityEnd <= lastLapStart) activityEnd = lastSample.t + 1

  const boundaries = [...lapStarts, activityEnd]
  const laps: GarminActivityDetailsLap[] = []

  let cursor = 0
  // 샘플 포인터: 경계(boundary) 이전 마지막 샘플의 누적값을 구하기 위해 정렬된 samples 를 한 번만 훑는다.
  let beforeCursor = 0

  for (let i = 0; i < lapStarts.length; i += 1) {
    const start = lapStarts[i]
    const end = boundaries[i + 1]

    // 경계 시작 이전 샘플(직전 랩의 마지막 샘플) — 누적 거리·타이머의 시작 기준값
    while (beforeCursor < samples.length && samples[beforeCursor].t < start) beforeCursor += 1
    const lastBeforeStart = beforeCursor > 0 ? samples[beforeCursor - 1] : null

    if (cursor < beforeCursor) cursor = beforeCursor
    const lapSampleStart = cursor
    while (cursor < samples.length) {
      const isLastLap = i === lapStarts.length - 1
      if (isLastLap) {
        if (samples[cursor].t > lastSample.t) break
      } else if (samples[cursor].t >= end) {
        break
      }
      cursor += 1
    }
    const lapSamples = samples.slice(lapSampleStart, cursor)
    if (lapSamples.length === 0) continue

    const lastInLap = lapSamples[lapSamples.length - 1]

    // ── 랩 거리: 누적 거리(totalDistanceInMeters) 차이 → 없으면 속도 적분
    let distanceKm: number | null = null
    const cumEnd = lastInLap.dist
    const cumStart = lastBeforeStart?.dist ?? null
    if (cumEnd != null && cumEnd > 0) {
      const base = cumStart != null && cumStart <= cumEnd ? cumStart : i === 0 ? 0 : lapSamples[0].dist ?? 0
      const delta = cumEnd - base
      if (delta > 0) distanceKm = delta / 1000
    }
    if (distanceKm == null) {
      let meters = 0
      let hasSpeed = false
      for (let k = 0; k < lapSamples.length; k += 1) {
        const cur = lapSamples[k]
        if (cur.speed == null || cur.speed < 0) continue
        hasSpeed = true
        const nextT = k + 1 < lapSamples.length ? lapSamples[k + 1].t : Math.max(cur.t + 1, Math.min(end, cur.t + 2))
        const dt = Math.max(0, Math.min(nextT - cur.t, 30))
        meters += cur.speed * dt
      }
      if (hasSpeed && meters > 0) distanceKm = meters / 1000
    }
    if (distanceKm == null || distanceKm <= 0) continue

    // ── 랩 시간: timerDurationInSeconds 차이 → 경계 시각 차
    let durationSeconds: number | null = null
    if (lastInLap.timer != null) {
      const timerBase = lastBeforeStart?.timer ?? 0
      const delta = lastInLap.timer - timerBase
      if (delta > 0) durationSeconds = delta
    }
    if (durationSeconds == null || durationSeconds <= 0) {
      const delta = end - start
      if (delta > 0) durationSeconds = delta
    }
    if (durationSeconds == null || durationSeconds <= 0) continue

    // ── 심박: 랩 안 샘플 평균/최대 (유효 범위 30~260)
    let hrSum = 0
    let hrCount = 0
    let hrMax: number | null = null
    for (const s of lapSamples) {
      if (s.hr == null || s.hr <= 30 || s.hr >= 260) continue
      hrSum += s.hr
      hrCount += 1
      if (hrMax == null || s.hr > hrMax) hrMax = s.hr
    }
    const averageHR = hrCount > 0 ? Math.round(hrSum / hrCount) : null
    const maxHR = validHr(hrMax)

    const paceSecPerKm = durationSeconds / distanceKm

    laps.push({
      lapIndex: i + 1,
      distanceKm: round(distanceKm, 3),
      durationSeconds: round(durationSeconds, 3),
      paceSecPerKm: round(paceSecPerKm, 2),
      averageHR,
      maxHR,
      totalCalories: null,
      trigger: null,
      startTime: epochSecondsToIso(start),
    })
  }

  return laps
}

/**
 * activityDetails.laps 원본 → 표준 정규화 랩 배열.
 *  · 랩 항목에 거리/시간/속도가 이미 있으면 그대로 정규화한다 (앱 내부 테스트·호환 포맷).
 *  · 가민 실제 push 처럼 `startTimeInSeconds` 만 있으면 `samples[]` 로 구간을 계산한다.
 */
export function normalizeGarminActivityLaps(
  rawLaps: unknown,
  context?: { samples?: unknown; summary?: unknown },
): GarminActivityDetailsLap[] {
  const items = Array.isArray(rawLaps) ? rawLaps.filter(isRecord) : []
  if (items.length === 0) return []

  const entries = items.map((item, index) => ({ item, index, start: lapStartSeconds(item) }))
  const sorted = [...entries].sort((a, b) => {
    if (a.start != null && b.start != null && a.start !== b.start) return a.start - b.start
    return a.index - b.index
  })

  const samples = parseSamples(context?.samples)
  const summary = isRecord(context?.summary) ? context.summary : null
  const hasRichFields = sorted.some(({ item }) => itemHasOwnLapMeasures(item))

  if (samples.length > 0 && !hasRichFields) {
    const starts = sorted.map((entry) => entry.start).filter((v): v is number => v != null && v > 0)
    if (starts.length === sorted.length && starts.length > 0) {
      const derived = sampleDerivedLaps(starts, samples, summary)
      if (derived.length > 0) return derived.map((lap, i) => ({ ...lap, lapIndex: i + 1 }))
    }
  }

  const rich = sorted
    .map(({ item }, i) => normalizeRichLap(item, i))
    .filter((lap): lap is GarminActivityDetailsLap => lap !== null)
  return rich.map((lap, i) => ({ ...lap, lapIndex: i + 1 }))
}

/** activityDetails 항목에서 행 매칭용 키 추출 ("...-detail" 접미사 → 원본 summaryId) */
export function deriveGarminActivityDetailKey(item: Record<string, unknown>): GarminActivityDetailKey {
  const summary = isRecord(item.summary) ? item.summary : null
  const rawSummaryId = cleanString(item.summaryId) ?? cleanString(summary?.summaryId)
  const activityId = cleanString(item.activityId) ?? cleanString(summary?.activityId)
  const stripped = rawSummaryId ? rawSummaryId.replace(/-detail$/i, '') : null
  const baseSummaryId = stripped && stripped.length > 0 ? stripped : activityId
  const candidateSummaryIds = Array.from(
    new Set([baseSummaryId, rawSummaryId, activityId].filter((v): v is string => Boolean(v))),
  )
  return { rawSummaryId, baseSummaryId, activityId, candidateSummaryIds }
}

export function getGarminActivityDetailUserId(item: Record<string, unknown>): string | null {
  const summary = isRecord(item.summary) ? item.summary : null
  return cleanString(item.userId) ?? cleanString(summary?.userId)
}

export function buildActivityDetailsSummary(
  item: Record<string, unknown>,
  opts: { lapsCount: number; samplesCount?: number; routePointsCount?: number; receivedAt: string },
): GarminActivityDetailsSummary {
  const summary = isRecord(item.summary) ? item.summary : null
  const rawSummaryId = cleanString(item.summaryId) ?? cleanString(summary?.summaryId)
  const activityId = cleanString(item.activityId) ?? cleanString(summary?.activityId)
  const samplesCount =
    opts.samplesCount ?? (Array.isArray(item.samples) ? item.samples.length : 0)
  return {
    summaryId: rawSummaryId,
    activityId,
    summary,
    lapsCount: opts.lapsCount,
    samplesCount,
    routePointsCount: opts.routePointsCount ?? 0,
    receivedAt: opts.receivedAt,
  }
}

export function buildActivityDetailsFragment(
  item: GarminActivityDetailItem,
  receivedAt: string,
): { key: GarminActivityDetailKey; fragment: GarminActivityDetailsRawFragment } {
  const key = deriveGarminActivityDetailKey(item)
  const summary = isRecord(item.summary) ? item.summary : null
  const laps = normalizeGarminActivityLaps(item.laps, { samples: item.samples, summary })
  const routePoints = extractRoutePointsFromSamples(item.samples)
  const activityDetails = buildActivityDetailsSummary(item, {
    lapsCount: laps.length,
    samplesCount: Array.isArray(item.samples) ? item.samples.length : 0,
    routePointsCount: routePoints.length,
    receivedAt,
  })
  const fragment: GarminActivityDetailsRawFragment = {
    laps,
    lapsSource: ACTIVITY_DETAILS_LAPS_SOURCE,
    lapsActivityId: key.activityId ?? key.baseSummaryId,
    lapsUpdatedAt: receivedAt,
    activityDetails,
  }
  if (routePoints.length >= 2) {
    fragment.routePoints = routePoints
    fragment.routePointsCount = routePoints.length
  }
  return { key, fragment }
}

/** activityDetails 조각에 raw_payload 로 병합할 내용(랩 또는 GPS 코스)이 있는지 */
export function hasActivityDetailsData(
  fragment: GarminActivityDetailsRawFragment | null | undefined,
): fragment is GarminActivityDetailsRawFragment {
  if (!fragment) return false
  return fragment.laps.length > 0 || (fragment.routePoints?.length ?? 0) >= 2
}

/**
 * activityDetails 를 기존 raw_payload(요약)에 병합 — 기존 Summary 필드는 절대 덮어쓰지 않는다.
 * 랩 관련 키(laps / lapsSource / lapsActivityId / lapsUpdatedAt / activityDetails)만 갱신한다.
 * 새 랩이 비어 있으면 기존 laps(예: 12/22 13.22km FIT 랩)를 보존한다.
 */
export function mergeActivityDetailsIntoRaw(
  existingRaw: unknown,
  fragment: GarminActivityDetailsRawFragment,
): Record<string, unknown> {
  const base = isRecord(existingRaw) ? { ...existingRaw } : {}
  const next: Record<string, unknown> = { ...base }
  if (fragment.laps.length > 0) {
    next.laps = fragment.laps
  } else if (!Array.isArray(base.laps)) {
    next.laps = []
  }
  next.lapsSource = fragment.lapsSource
  next.lapsActivityId = fragment.lapsActivityId
  next.lapsUpdatedAt = fragment.lapsUpdatedAt
  next.activityDetails = fragment.activityDetails
  // GPS 코스(routePoints) — 새 조각에 유효 점이 있을 때만 갱신, 없으면 기존 값 보존
  if (Array.isArray(fragment.routePoints) && fragment.routePoints.length >= 2) {
    next.routePoints = fragment.routePoints
    next.routePointsCount = fragment.routePoints.length
  }
  return next
}

/**
 * 요약 웹훅(activities) 본문으로 raw_payload 를 다시 쓸 때,
 * 이전 raw_payload 가 가진 랩/상세 관련 키는 덮어쓰지 않고 보존한다 (Summary 가 먼저 오든 나중에 오든 안전).
 */
export function mergeSummaryRawPayload(
  existingRaw: unknown,
  nextSummaryRaw: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...nextSummaryRaw }
  if (isRecord(existingRaw)) {
    for (const key of ACTIVITY_DETAILS_PRESERVED_RAW_KEYS) {
      if (existingRaw[key] !== undefined && next[key] === undefined) {
        next[key] = existingRaw[key]
      }
    }
  }
  return next
}

export function collectWebhookActivityDetails(body: Record<string, unknown>): GarminActivityDetailItem[] {
  const bucket = body.activityDetails
  if (!Array.isArray(bucket)) return []
  return bucket.filter(isRecord) as GarminActivityDetailItem[]
}

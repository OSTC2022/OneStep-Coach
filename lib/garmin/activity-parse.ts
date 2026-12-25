import { getKstDateKey } from '@/lib/member-backup/kst-date'
import type { GarminWebhookActivity } from '@/lib/garmin/types'

const RUNNING_ACTIVITY_TYPES = new Set([
  'RUNNING',
  'RUN',
  'TREADMILL_RUNNING',
  'TREADMILL_RUN',
  'RUNNING_TREADMILL',
  'TRACK_RUNNING',
  'TRAIL_RUNNING',
  'VIRTUAL_RUN',
  'INDOOR_RUNNING',
  'INDOOR_RUN',
  'INDOOR_TRACK_RUNNING',
  'INTERVAL_RUNNING',
  'ROAD_RUNNING',
  'ULTRA_RUN',
  'TRAIL_RUN',
  'TREADMILL',
])

const RUNNING_TYPE_HINTS = [
  'RUNNING',
  'TREADMILL',
  'TRACK_RUN',
  'TRAIL_RUN',
  'VIRTUAL_RUN',
  'INDOOR_RUN',
  'INTERVAL_RUN',
  'ROAD_RUN',
  'ULTRA_RUN',
]

const NON_RUNNING_HINTS = ['CYCLING', 'BIKE', 'SWIM', 'WALK', 'HIKING', 'YOGA', 'STRENGTH', 'WHEELCHAIR']

function normalizeActivityToken(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
}

export function isGarminRunningActivity(
  activityType: string | null | undefined,
  activityName?: string | null,
): boolean {
  const raw = normalizeActivityToken(activityType)
  if (raw && RUNNING_ACTIVITY_TYPES.has(raw)) return true
  if (raw.includes('WHEELCHAIR')) return false
  if (raw && NON_RUNNING_HINTS.some((hint) => raw.includes(hint)) && !raw.includes('RUN')) return false
  if (raw && (RUNNING_TYPE_HINTS.some((hint) => raw.includes(hint)) || raw === 'RUN' || raw.endsWith('_RUN'))) {
    return true
  }

  const name = `${activityType ?? ''} ${activityName ?? ''}`
  if (/트레드밀|실내\s*러닝|인터벌|treadmill|track\s*run|trail\s*run|virtual\s*run/i.test(name)) return true
  return /(?:^|[\s_])(run|running|러닝)(?:$|[\s_])/i.test(name) && !/walk|bike|swim|사이클|수영|걷기/i.test(name)
}

export function garminActivityDistanceMeters(activity: GarminWebhookActivity): number | null {
  const direct = Number(activity.distanceInMeters)
  if (Number.isFinite(direct) && direct > 0) return direct
  const summary = activity.summary
  if (summary && typeof summary === 'object') {
    const nested = Number((summary as { distanceInMeters?: unknown }).distanceInMeters)
    if (Number.isFinite(nested) && nested > 0) return nested
  }
  return null
}

function nestedNumber(activity: GarminWebhookActivity, key: string): number | null {
  const direct = Number(activity[key])
  if (Number.isFinite(direct) && direct > 0) return direct
  const summary = activity.summary
  if (summary && typeof summary === 'object') {
    const nested = Number((summary as Record<string, unknown>)[key])
    if (Number.isFinite(nested) && nested > 0) return nested
  }
  return null
}

export function garminActivityMaxHeartRate(activity: GarminWebhookActivity): number | null {
  const value = nestedNumber(activity, 'maxHeartRateInBeatsPerMinute')
  return value != null ? Math.round(value) : null
}

export function garminActivityAverageSpeed(activity: GarminWebhookActivity): number | null {
  const value = nestedNumber(activity, 'averageSpeedInMetersPerSecond')
  return value != null ? Math.round(value * 1000) / 1000 : null
}

export function garminActivityAverageCadence(activity: GarminWebhookActivity): number | null {
  const value = nestedNumber(activity, 'averageRunCadenceInStepsPerMinute')
  return value != null ? Math.round(value * 10) / 10 : null
}

export function garminActivityVo2Max(activity: GarminWebhookActivity): number | null {
  const value = nestedNumber(activity, 'vO2Max') ?? nestedNumber(activity, 'vo2Max')
  return value != null ? Math.round(value * 10) / 10 : null
}

export function formatDurationFromSeconds(seconds: number | null | undefined): string | null {
  const total = Math.round(Number(seconds) || 0)
  if (total <= 0) return null
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${m}:${String(s).padStart(2, '0')}`
}

/** Garmin decimal minutes/km → 5'30" */
export function formatPaceFromMinPerKm(pace: number | null | undefined): string | null {
  const value = Number(pace)
  if (!Number.isFinite(value) || value <= 0) return null
  const minutes = Math.floor(value)
  const seconds = Math.round((value - minutes) * 60)
  if (seconds === 60) {
    return `${minutes + 1}'00"`
  }
  return `${minutes}'${String(seconds).padStart(2, '0')}"`
}

/**
 * Garmin `startTimeInSeconds` is already a UTC epoch.
 * Format that instant in Asia/Seoul. Do not add `startTimeOffsetInSeconds`
 * and then convert to KST again — that applies +9h twice.
 */
export function garminActivityLocalDateKey(activity: GarminWebhookActivity): string {
  const start = Number(activity.startTimeInSeconds)
  if (!Number.isFinite(start) || start <= 0) {
    return getKstDateKey()
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(start * 1000))
}

export function garminActivityStartUtcIso(activity: GarminWebhookActivity): string | null {
  const start = Number(activity.startTimeInSeconds)
  if (!Number.isFinite(start) || start <= 0) return null
  return new Date(start * 1000).toISOString()
}

/** Garmin 시작 시각을 한국 시간 HH:mm 으로 맞춘다. */
export function garminActivityLocalTimeKey(activity: GarminWebhookActivity): string | null {
  const start = Number(activity.startTimeInSeconds)
  if (!Number.isFinite(start) || start <= 0) return null
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(start * 1000))
  const hour = parts.find((part) => part.type === 'hour')?.value
  const minute = parts.find((part) => part.type === 'minute')?.value
  if (!hour || !minute) return null
  return `${hour === '24' ? '00' : hour}:${minute}`
}

export function normalizeGarminSummaryId(activity: GarminWebhookActivity): string | null {
  const summaryId = String(activity.summaryId ?? '').trim()
  if (summaryId) return summaryId
  const activityId = String(activity.activityId ?? '').trim()
  const userId = String(activity.userId ?? '').trim()
  const start = String(activity.startTimeInSeconds ?? '').trim()
  if (activityId && userId) return `${userId}:${activityId}`
  if (userId && start) return `${userId}:${start}`
  return null
}

function flattenWebhookActivity(item: Record<string, unknown>): GarminWebhookActivity {
  const summary =
    item.summary && typeof item.summary === 'object' ? (item.summary as Record<string, unknown>) : null
  if (!summary) return item as GarminWebhookActivity
  return {
    ...summary,
    ...item,
    activityType: (item.activityType ?? summary.activityType) as string | undefined,
    activityName: (item.activityName ?? summary.activityName) as string | undefined,
    distanceInMeters: (item.distanceInMeters ?? summary.distanceInMeters) as number | undefined,
    durationInSeconds: (item.durationInSeconds ?? summary.durationInSeconds) as number | undefined,
    averagePaceInMinutesPerKilometer: (item.averagePaceInMinutesPerKilometer ??
      summary.averagePaceInMinutesPerKilometer) as number | undefined,
    averageHeartRateInBeatsPerMinute: (item.averageHeartRateInBeatsPerMinute ??
      summary.averageHeartRateInBeatsPerMinute) as number | undefined,
    maxHeartRateInBeatsPerMinute: (item.maxHeartRateInBeatsPerMinute ??
      summary.maxHeartRateInBeatsPerMinute) as number | undefined,
    activeKilocalories: (item.activeKilocalories ?? summary.activeKilocalories) as number | undefined,
    averageSpeedInMetersPerSecond: (item.averageSpeedInMetersPerSecond ??
      summary.averageSpeedInMetersPerSecond) as number | undefined,
    averageRunCadenceInStepsPerMinute: (item.averageRunCadenceInStepsPerMinute ??
      summary.averageRunCadenceInStepsPerMinute) as number | undefined,
    vO2Max: (item.vO2Max ?? item.vo2Max ?? summary.vO2Max ?? summary.vo2Max) as number | undefined,
    startTimeInSeconds: (item.startTimeInSeconds ?? summary.startTimeInSeconds) as number | undefined,
    summaryId: (item.summaryId ?? summary.summaryId) as string | undefined,
    userId: (item.userId ?? summary.userId) as string | undefined,
  }
}

/**
 * 요약(activities · manuallyUpdatedActivities)만 돌려준다.
 * `activityDetails`(구간/랩 상세)는 summaryId 가 "...-detail" 인 별도 항목이라 요약 적재·마일리지 경로에 태우면
 * 중복 행·중복 마일리지가 생긴다 — `lib/garmin/activity-details.ts#collectWebhookActivityDetails` 로 따로 병합한다.
 */
export function collectWebhookActivities(
  body: Record<string, unknown>,
): GarminWebhookActivity[] {
  const buckets = [
    body.activities,
    body.manuallyUpdatedActivities,
  ]
  const list: GarminWebhookActivity[] = []
  for (const bucket of buckets) {
    if (!Array.isArray(bucket)) continue
    for (const item of bucket) {
      if (item && typeof item === 'object') {
        list.push(flattenWebhookActivity(item as Record<string, unknown>))
      }
    }
  }
  return list
}

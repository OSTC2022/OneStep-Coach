import { getKstDateKey } from '@/lib/member-backup/kst-date'
import type { GarminWebhookActivity } from '@/lib/garmin/types'

const RUNNING_TYPE_HINTS = [
  'RUNNING',
  'RUN',
  'TRAIL_RUN',
  'TREADMILL',
  'TRACK_RUNNING',
  'ULTRA_RUN',
  'VIRTUAL_RUN',
  'INDOOR_RUNNING',
]

export function isGarminRunningActivity(activityType: string | null | undefined): boolean {
  const raw = String(activityType ?? '').toUpperCase().replace(/\s+/g, '_')
  if (!raw) return false
  return RUNNING_TYPE_HINTS.some((hint) => raw.includes(hint))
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

export function collectWebhookActivities(
  body: Record<string, unknown>,
): GarminWebhookActivity[] {
  const buckets = [
    body.activities,
    body.manuallyUpdatedActivities,
    body.activityDetails,
  ]
  const list: GarminWebhookActivity[] = []
  for (const bucket of buckets) {
    if (!Array.isArray(bucket)) continue
    for (const item of bucket) {
      if (item && typeof item === 'object') {
        list.push(item as GarminWebhookActivity)
      }
    }
  }
  return list
}

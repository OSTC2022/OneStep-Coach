import {
  formatDurationFromSeconds,
  formatPaceFromMinPerKm,
} from '@/lib/garmin/activity-parse'
import type { StravaActivity } from '@/lib/strava/types'

const RUN_TYPES = new Set(['Run', 'TrailRun', 'VirtualRun', 'Treadmill'])

export function isStravaRunningActivity(activity: StravaActivity): boolean {
  const type = String(activity.type ?? '').trim()
  const sportType = String(activity.sport_type ?? '').trim()
  if (RUN_TYPES.has(type) || RUN_TYPES.has(sportType)) return true
  // Strava 트레드밀 러닝은 보통 type=Run, trainer=true
  return Boolean(activity.trainer) && (type === 'Run' || sportType === 'Run')
}

export function stravaLocalDateKey(activity: StravaActivity): string {
  const local = String(activity.start_date_local ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(local)) return local.slice(0, 10)
  const utc = String(activity.start_date ?? '').trim()
  if (utc) {
    const date = new Date(utc)
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(date)
    }
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

/** start_date_local 의 시:분. Strava는 현지 시각을 그대로 내려줍니다. */
export function stravaLocalTimeKey(activity: StravaActivity): string | null {
  const local = String(activity.start_date_local ?? '').trim()
  const match = local.match(/T(\d{2}):(\d{2})/)
  if (match) return `${match[1]}:${match[2]}`
  return null
}

export function stravaDistanceKm(activity: StravaActivity): number | null {
  const meters = Number(activity.distance)
  if (!Number.isFinite(meters) || meters <= 0) return null
  const km = Math.round((meters / 1000) * 100) / 100
  return km > 0 ? km : null
}

export function stravaDurationLabel(activity: StravaActivity): string | null {
  return formatDurationFromSeconds(activity.moving_time ?? activity.elapsed_time)
}

export function stravaPaceLabel(activity: StravaActivity, distanceKm: number): string | null {
  const seconds = Number(activity.moving_time)
  if (!Number.isFinite(seconds) || seconds <= 0 || distanceKm <= 0) return null
  return formatPaceFromMinPerKm(seconds / 60 / distanceKm)
}

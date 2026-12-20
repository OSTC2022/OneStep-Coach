import 'server-only'

import { isGarminRunningActivity } from '@/lib/garmin/activity-parse'
import type { RunningLeagueMileageLog } from '@/lib/types'

type MileageLike = {
  member_id?: string | null
  distance_km?: number | null
  notes?: string | null
  logged_at?: string | null
  image_hash?: string | null
  external_activity_id?: string | null
}

type GarminActivityRow = {
  member_id: string
  summary_id: string
  activity_type: string | null
  activity_name: string | null
  start_time_utc: string | null
  duration_seconds: number | null
  distance_meters: number | null
  avg_pace_min_per_km: number | null
  avg_hr: number | null
  calories: number | null
  raw_payload: Record<string, unknown> | null
}

type QueryClient = {
  from: (table: string) => any
}

function kstDateKey(iso: string): string | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function linkedSummaryIds(logs: ReadonlyArray<MileageLike>): Set<string> {
  const ids = new Set<string>()
  for (const log of logs) {
    const hash = String(log.image_hash ?? '')
    const external = String(log.external_activity_id ?? '')
    const notes = String(log.notes ?? '')
    if (hash.startsWith('garmin:')) ids.add(hash.slice('garmin:'.length))
    if (external) ids.add(external)
    const noteMatch = notes.match(/garmin:([^\s·]+)/)
    if (noteMatch?.[1]) ids.add(noteMatch[1])
  }
  return ids
}

function formatDuration(seconds: number | null): string | null {
  const total = Math.round(Number(seconds) || 0)
  if (total <= 0) return null
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

function formatPace(pace: number | null): string | null {
  const value = Number(pace)
  if (!Number.isFinite(value) || value <= 0) return null
  const minutes = Math.floor(value)
  const seconds = Math.round((value - minutes) * 60)
  if (seconds === 60) return `${minutes + 1}'00"`
  return `${minutes}'${String(seconds).padStart(2, '0')}"`
}

export async function loadUnmatchedGarminMileageLogs(
  supabase: QueryClient,
  input: {
    memberIds: string[]
    start: string
    end: string
    existingLogs: ReadonlyArray<MileageLike>
    leagueId?: string
    participantIdByMember?: Map<string, string>
  },
): Promise<RunningLeagueMileageLog[]> {
  const memberIds = [...new Set(input.memberIds.filter(Boolean))]
  if (memberIds.length === 0) return []

  const startUtc = `${input.start}T00:00:00+09:00`
  const endUtc = `${input.end}T23:59:59.999+09:00`
  const { data, error } = await supabase
    .from('garmin_activities')
    .select(
      'member_id, summary_id, activity_type, activity_name, start_time_utc, duration_seconds, distance_meters, avg_pace_min_per_km, avg_hr, calories, raw_payload',
    )
    .in('member_id', memberIds)
    .gte('start_time_utc', startUtc)
    .lte('start_time_utc', endUtc)
  if (error || !data?.length) return []

  const linked = linkedSummaryIds(input.existingLogs)
  const rows: RunningLeagueMileageLog[] = []

  for (const activity of data) {
    if (!isGarminRunningActivity(activity.activity_type, activity.activity_name)) continue
    const distanceKm = Math.round(((Number(activity.distance_meters) || 0) / 1000) * 100) / 100
    if (distanceKm <= 0) continue
    const loggedAt = activity.start_time_utc ? kstDateKey(activity.start_time_utc) : null
    if (!loggedAt || loggedAt < input.start || loggedAt > input.end) continue
    if (linked.has(activity.summary_id)) continue

    const maxHrRaw = Number(activity.raw_payload?.maxHeartRateInBeatsPerMinute)
    const participantId = input.participantIdByMember?.get(activity.member_id) ?? ''
    rows.push({
      id: `garmin-${activity.summary_id}`,
      participant_id: participantId,
      league_id: input.leagueId ?? '',
      member_id: activity.member_id,
      distance_km: distanceKm,
      logged_at: loggedAt,
      source: 'import',
      notes: `garmin:${activity.summary_id} · ${activity.activity_name ?? activity.activity_type ?? 'Garmin Run'}`,
      duration: formatDuration(activity.duration_seconds),
      pace: formatPace(activity.avg_pace_min_per_km),
      heart_rate: activity.avg_hr,
      calories: activity.calories,
      activity_time: null,
      source_app: 'Garmin Connect',
      screenshot_url: null,
      image_hash: `garmin:${activity.summary_id}`,
      extraction_confidence: null,
      extraction_raw_json: {
        activity_type: activity.activity_type,
        activity_name: activity.activity_name,
        max_heart_rate: Number.isFinite(maxHrRaw) && maxHrRaw > 0 ? Math.round(maxHrRaw) : null,
      },
      verification_status: 'confirmed',
      created_at: activity.start_time_utc ?? new Date().toISOString(),
      updated_at: activity.start_time_utc ?? new Date().toISOString(),
    })
  }

  return rows
}

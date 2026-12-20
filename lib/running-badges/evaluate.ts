import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { getKstDateKey } from '@/lib/member-backup/kst-date'
import { OFFLINE_CLASS_ATTENDANCE_NOTE } from '@/lib/running-league/attendance-king'
import { loadUnmatchedGarminMileageLogs } from '@/lib/garmin/mileage-merge'
import { ensureCenterPortalRankingLeague } from '@/lib/running-league/center-portal-ranking-league'
import {
  RUNNING_BADGE_CATALOG,
  isRunningBadgeCode,
  type EarnedRunningBadge,
  type RunningBadgeCode,
  type RunningBadgeProgress,
  type RunningBadgeShelf,
  type RunningBadgeShelfItem,
} from '@/lib/running-badges/catalog'

type MileageRow = {
  distance_km: number | null
  logged_at: string | null
  notes: string | null
  pace: string | null
  duration: string | null
  heart_rate: number | null
  activity_time: string | null
}

type PbRow = {
  distance_event: string | null
  record_phase: string | null
  time_seconds: number | null
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    Boolean(error?.message?.includes('member_badges'))
  )
}

function isMissingFeaturedColumn(error: { code?: string; message?: string } | null): boolean {
  return (
    error?.code === '42703' ||
    error?.code === 'PGRST204' ||
    Boolean(error?.message?.includes('is_featured')) ||
    Boolean(error?.message?.includes('featured_badge_initialized'))
  )
}

function roundKm(value: number): number {
  return Math.round(value * 100) / 100
}

function progress(current: number, target: number, label: string): RunningBadgeProgress {
  const safeTarget = target > 0 ? target : 1
  const ratio = Math.max(0, Math.min(1, current / safeTarget))
  return { current, target, label, ratio }
}

function monthKey(dateKey: string): string {
  return dateKey.slice(0, 7)
}

function kstWeekdayMondayIndex(dateKey: string): number {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    weekday: 'short',
  }).format(new Date(`${dateKey}T12:00:00+09:00`))
  const map: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  }
  return map[weekday] ?? 0
}

function addDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00+09:00`)
  date.setUTCDate(date.getUTCDate() + days)
  return getKstDateKey(date)
}

function weekStartKey(dateKey: string): string {
  return addDays(dateKey, -kstWeekdayMondayIndex(dateKey))
}

async function loadMileageRows(memberId: string): Promise<MileageRow[]> {
  const db = createServiceRoleClient()
  const rows: MileageRow[] = []
  const pageSize = 1000
  let from = 0

  for (;;) {
    const query = await db
      .from('running_league_mileage_logs')
      .select('distance_km, logged_at, notes, pace, duration, heart_rate, activity_time')
      .eq('member_id', memberId)
      .order('logged_at', { ascending: false })
      .range(from, from + pageSize - 1)

    let data = query.data
    let error = query.error
    if (error?.message?.includes('activity_time')) {
      const fallback = await db
        .from('running_league_mileage_logs')
        .select('distance_km, logged_at, notes, pace, duration, heart_rate')
        .eq('member_id', memberId)
        .order('logged_at', { ascending: false })
        .range(from, from + pageSize - 1)
      data = (fallback.data ?? []).map((row) => ({ ...row, activity_time: null }))
      error = fallback.error
    }

    if (error) {
      console.error('[running-badges] mileage', error)
      break
    }
    const page = (data ?? []) as MileageRow[]
    rows.push(...page)
    if (page.length < pageSize) break
    from += pageSize
  }

  const today = getKstDateKey()
  const garminLogs = await loadUnmatchedGarminMileageLogs(db, {
    memberIds: [memberId],
    start: '2000-01-01',
    end: today,
    existingLogs: rows.map((row) => ({
      member_id: memberId,
      notes: row.notes,
      logged_at: row.logged_at,
    })),
  })
  for (const log of garminLogs) {
    rows.push({
      distance_km: log.distance_km,
      logged_at: log.logged_at,
      notes: log.notes ?? null,
      pace: log.pace ?? null,
      duration: log.duration ?? null,
      heart_rate: log.heart_rate ?? null,
      activity_time: log.activity_time ?? null,
    })
  }

  return rows
}

function isRunLog(row: MileageRow): boolean {
  if ((row.notes ?? '').trim() === OFFLINE_CLASS_ATTENDANCE_NOTE) return false
  const km = Number(row.distance_km ?? 0)
  return Number.isFinite(km) && km > 0
}

function parseActivityMinutes(value: string | null | undefined): number | null {
  const match = String(value ?? '').match(/(\d{1,2}):(\d{2})/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour > 23 || minute > 59) return null
  return hour * 60 + minute
}

function kstMinutesFromIso(value: string | null | undefined): number | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '')
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '')
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null
  return (hour === 24 ? 0 : hour) * 60 + minute
}

function garminSummaryId(notes: string | null): string | null {
  const match = String(notes ?? '').match(/^garmin:([^\s·]+)/)
  return match?.[1] ?? null
}

async function loadGarminStartMinutes(memberId: string): Promise<Map<string, number>> {
  const db = createServiceRoleClient()
  const map = new Map<string, number>()
  const { data, error } = await db
    .from('garmin_activities')
    .select('summary_id, start_time_utc')
    .eq('member_id', memberId)
  if (error) {
    if (error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error('[running-badges] garmin activities', error)
    }
    return map
  }
  for (const row of data ?? []) {
    const summaryId = String(row.summary_id ?? '')
    const minutes = kstMinutesFromIso(row.start_time_utc ? String(row.start_time_utc) : null)
    if (summaryId && minutes != null) map.set(summaryId, minutes)
  }
  return map
}

async function loadAttendedLessonDates(memberId: string): Promise<string[]> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('lessons')
    .select('lesson_date, attendance_status')
    .eq('member_id', memberId)
    .in('attendance_status', ['present', 'makeup'])
  if (error) {
    console.error('[running-badges] attendance', error)
    return []
  }
  return (data ?? [])
    .map((row) => String(row.lesson_date ?? '').slice(0, 10))
    .filter((dateKey) => /^\d{4}-\d{2}-\d{2}$/.test(dateKey))
}

function bestConsecutiveDays(dateKeys: string[]): number {
  const unique = [...new Set(dateKeys)].sort()
  let best = 0
  let current = 0
  let previous: string | null = null
  for (const dateKey of unique) {
    current = previous && addDays(previous, 1) === dateKey ? current + 1 : 1
    if (current > best) best = current
    previous = dateKey
  }
  return best
}

async function loadPbRows(memberId: string): Promise<PbRow[]> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('running_league_records')
    .select('distance_event, record_phase, time_seconds')
    .eq('member_id', memberId)
    .in('record_phase', ['other', 'pb_history'])

  if (error) {
    if (error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error('[running-badges] pb', error)
    }
    return []
  }
  return (data ?? []) as PbRow[]
}

function hasBrokenPb(rows: PbRow[]): boolean {
  const byDistance = new Map<string, { current: number | null; previous: number[] }>()
  for (const row of rows) {
    const distance = String(row.distance_event ?? '')
    const seconds = Number(row.time_seconds)
    if (!distance || !Number.isFinite(seconds) || seconds <= 0) continue
    const bucket = byDistance.get(distance) ?? { current: null, previous: [] }
    if (row.record_phase === 'other') bucket.current = seconds
    else bucket.previous.push(seconds)
    byDistance.set(distance, bucket)
  }

  for (const bucket of byDistance.values()) {
    if (bucket.current == null) continue
    if (bucket.previous.some((seconds) => bucket.current != null && bucket.current < seconds)) {
      return true
    }
  }
  return false
}

async function garminConnected(memberId: string): Promise<boolean> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('garmin_connections')
    .select('id')
    .eq('member_id', memberId)
    .maybeSingle()
  if (error) {
    if (error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error('[running-badges] garmin', error)
    }
    return false
  }
  return Boolean(data?.id)
}

async function battleStanding(memberId: string): Promise<{ rank: number | null; distanceKm: number }> {
  const db = createServiceRoleClient()
  const { data: seasons, error } = await db
    .from('team_battle_seasons')
    .select('id, start_date, end_date, status')
    .in('status', ['active', 'ended'])
    .order('start_date', { ascending: false })
    .limit(8)

  if (error || !seasons?.length) return { rank: null, distanceKm: 0 }

  const league = await ensureCenterPortalRankingLeague().catch(() => null)
  let bestRank: number | null = null
  let bestKm = 0

  for (const season of seasons) {
    const { data: coachRows } = await db
      .from('team_battle_coach_members')
      .select('member_id')
      .eq('season_id', season.id)
    const coachIds = new Set((coachRows ?? []).map((row) => String(row.member_id)))
    const onCoach = coachIds.has(memberId)

    const totals = new Map<string, number>()
    const existingLogs: Array<{ member_id: string; notes: string | null }> = []
    const pageSize = 1000
    let from = 0
    const seasonStart = String(season.start_date).slice(0, 10)
    const seasonEnd = String(season.end_date).slice(0, 10)
    for (;;) {
      let query = db
        .from('running_league_mileage_logs')
        .select('member_id, distance_km, notes')
        .gte('logged_at', seasonStart)
        .lte('logged_at', seasonEnd)
        .range(from, from + pageSize - 1)
      if (league?.id) query = query.eq('league_id', league.id)
      const { data, error: mileageError } = await query
      if (mileageError) break
      const page = data ?? []
      for (const row of page) {
        existingLogs.push({
          member_id: String(row.member_id),
          notes: row.notes ? String(row.notes) : null,
        })
        if ((row.notes ?? '').trim() === OFFLINE_CLASS_ATTENDANCE_NOTE) continue
        const id = String(row.member_id)
        const sameSide = onCoach ? coachIds.has(id) : !coachIds.has(id)
        if (!sameSide) continue
        const km = Number(row.distance_km ?? 0)
        if (!Number.isFinite(km) || km <= 0) continue
        totals.set(id, roundKm((totals.get(id) ?? 0) + km))
      }
      if (page.length < pageSize) break
      from += pageSize
    }
    if (league?.id) {
      const { data: participants } = await db
        .from('running_league_participants')
        .select('member_id')
        .eq('league_id', league.id)
      const memberIds = [...new Set((participants ?? []).map((row) => String(row.member_id)).filter(Boolean))]
      const garminLogs = await loadUnmatchedGarminMileageLogs(db, {
        memberIds,
        start: seasonStart,
        end: seasonEnd,
        existingLogs,
        leagueId: league.id,
      })
      for (const row of garminLogs) {
        const id = String(row.member_id)
        const sameSide = onCoach ? coachIds.has(id) : !coachIds.has(id)
        if (!sameSide) continue
        const km = Number(row.distance_km ?? 0)
        if (!Number.isFinite(km) || km <= 0) continue
        totals.set(id, roundKm((totals.get(id) ?? 0) + km))
      }
    }

    const ranked = [...totals.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([id, km], index) => ({ id, km, rank: index + 1 }))
    const mine = ranked.find((row) => row.id === memberId)
    if (!mine || mine.km <= 0) continue
    if (bestRank == null || mine.rank < bestRank) {
      bestRank = mine.rank
      bestKm = mine.km
    }
    if (mine.rank <= 3) return { rank: mine.rank, distanceKm: mine.km }
  }

  return { rank: bestRank, distanceKm: bestKm }
}

async function loadEarned(memberId: string): Promise<
  | { ok: true; rows: EarnedRunningBadge[]; featuredReady: boolean }
  | { ok: false; missing: boolean }
> {
  const db = createServiceRoleClient()
  const featuredQuery = await db
    .from('member_badges')
    .select('badge_code, earned_at, metadata, is_featured')
    .eq('member_id', memberId)

  let data: Array<{
    badge_code?: string | null
    earned_at?: string | null
    metadata?: unknown
    is_featured?: boolean | null
  }> | null = featuredQuery.data
  let featuredReady = !featuredQuery.error
  if (featuredQuery.error) {
    if (!isMissingFeaturedColumn(featuredQuery.error) && isMissingTable(featuredQuery.error)) {
      return { ok: false, missing: true }
    }
    if (!isMissingFeaturedColumn(featuredQuery.error)) {
      return { ok: false, missing: false }
    }
    const fallback = await db
      .from('member_badges')
      .select('badge_code, earned_at, metadata')
      .eq('member_id', memberId)
    if (fallback.error) {
      return { ok: false, missing: isMissingTable(fallback.error) && !isMissingFeaturedColumn(fallback.error) }
    }
    data = fallback.data
    featuredReady = false
  }

  const rows: EarnedRunningBadge[] = []
  for (const row of data ?? []) {
    const code = String(row.badge_code ?? '')
    if (!isRunningBadgeCode(code)) continue
    rows.push({
      code,
      earnedAt: String(row.earned_at ?? ''),
      featured: Boolean((row as { is_featured?: boolean | null }).is_featured),
      metadata:
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : {},
    })
  }
  return { ok: true, rows, featuredReady }
}

async function ensureFeaturedBadge(memberId: string, rows: EarnedRunningBadge[]): Promise<EarnedRunningBadge[]> {
  if (rows.some((row) => row.featured) || rows.length === 0) return rows
  const db = createServiceRoleClient()
  const { data: member, error: memberError } = await db
    .from('members')
    .select('featured_badge_initialized')
    .eq('id', memberId)
    .maybeSingle()
  if (memberError || member?.featured_badge_initialized) return rows

  const latest = [...rows].sort((a, b) => b.earnedAt.localeCompare(a.earnedAt))[0]
  if (!latest) return rows

  const { error: clearError } = await db
    .from('member_badges')
    .update({ is_featured: false })
    .eq('member_id', memberId)
  if (clearError) return rows
  const { error: setError } = await db
    .from('member_badges')
    .update({ is_featured: true })
    .eq('member_id', memberId)
    .eq('badge_code', latest.code)
  if (setError) return rows
  await db.from('members').update({ featured_badge_initialized: true }).eq('id', memberId)
  return rows.map((row) => ({ ...row, featured: row.code === latest.code }))
}

export async function evaluateMemberBadges(memberId: string): Promise<RunningBadgeCode[]> {
  const earned = await loadEarned(memberId)
  if (!earned.ok) return []

  const owned = new Set(earned.rows.map((row) => row.code))
  const [allLogs, pbRows, garmin, battle, garminStarts, lessonDates] = await Promise.all([
    loadMileageRows(memberId),
    loadPbRows(memberId),
    garminConnected(memberId),
    battleStanding(memberId),
    loadGarminStartMinutes(memberId),
    loadAttendedLessonDates(memberId),
  ])
  const logs = allLogs.filter(isRunLog)

  const monthTotals = new Map<string, number>()
  const weekCounts = new Map<string, number>()
  const monthSessions = new Map<string, number>()
  const runDates: string[] = []
  let lifetimeKm = 0
  let bestRunKm = 0
  let earlyBird = false
  let nightRunner = false

  const bumpSession = (dateKey: string) => {
    monthSessions.set(monthKey(dateKey), (monthSessions.get(monthKey(dateKey)) ?? 0) + 1)
  }

  const todayKey = getKstDateKey()

  for (const log of logs) {
    const dateKey = String(log.logged_at ?? '').slice(0, 10)
    const km = Number(log.distance_km ?? 0)
    if (!dateKey || dateKey > todayKey || !Number.isFinite(km) || km <= 0) continue
    lifetimeKm = roundKm(lifetimeKm + km)
    if (km > bestRunKm) bestRunKm = km
    runDates.push(dateKey)
    monthTotals.set(monthKey(dateKey), roundKm((monthTotals.get(monthKey(dateKey)) ?? 0) + km))
    const week = weekStartKey(dateKey)
    weekCounts.set(week, (weekCounts.get(week) ?? 0) + 1)
    bumpSession(dateKey)

    const summaryId = garminSummaryId(log.notes)
    const minutes =
      parseActivityMinutes(log.activity_time) ??
      (summaryId ? garminStarts.get(summaryId) ?? null : null)
    if (minutes != null) {
      if (minutes >= 5 * 60 && minutes <= 7 * 60) earlyBird = true
      if (minutes >= 21 * 60 || minutes < 5 * 60) nightRunner = true
    }
  }

  const lessonDateSet = new Set(lessonDates)
  for (const dateKey of lessonDates) {
    if (dateKey > todayKey) continue
    bumpSession(dateKey)
  }
  for (const log of allLogs) {
    if ((log.notes ?? '').trim() !== OFFLINE_CLASS_ATTENDANCE_NOTE) continue
    const dateKey = String(log.logged_at ?? '').slice(0, 10)
    if (!dateKey || dateKey > todayKey || lessonDateSet.has(dateKey)) continue
    bumpSession(dateKey)
  }

  const bestMonth = Math.max(0, ...monthTotals.values())
  const bestWeek = Math.max(0, ...weekCounts.values())
  const bestSessions = Math.max(0, ...monthSessions.values())
  const bestStreak = bestConsecutiveDays(runDates)
  const candidates: Array<{ code: RunningBadgeCode; metadata: Record<string, unknown> }> = []

  if (logs.length > 0) {
    candidates.push({ code: 'FIRST_RUN', metadata: { runs: logs.length } })
  }
  if (bestMonth >= 50) candidates.push({ code: 'MONTHLY_50K', metadata: { monthKm: bestMonth } })
  if (bestMonth >= 100) candidates.push({ code: 'MONTHLY_100K', metadata: { monthKm: bestMonth } })
  if (bestMonth >= 200) candidates.push({ code: 'MONTHLY_200K', metadata: { monthKm: bestMonth } })
  if (bestMonth >= 300) candidates.push({ code: 'MONTHLY_300K', metadata: { monthKm: bestMonth } })
  if (hasBrokenPb(pbRows)) candidates.push({ code: 'PB_BREAKER', metadata: { broken: true } })
  if (bestWeek >= 3) candidates.push({ code: 'STREAK_WEEK', metadata: { weekRuns: bestWeek } })
  if (battle.rank != null && battle.rank <= 3 && battle.distanceKm > 0) {
    candidates.push({
      code: 'BATTLE_MVP',
      metadata: { rank: battle.rank, distanceKm: battle.distanceKm },
    })
  }
  if (garmin) candidates.push({ code: 'GARMIN_SYNC', metadata: { connected: true } })
  if (bestRunKm >= 21.1) candidates.push({ code: 'HALF_FINISHER', metadata: { distanceKm: bestRunKm } })
  if (bestRunKm >= 42.195) {
    candidates.push({ code: 'FULL_MARATHONER', metadata: { distanceKm: bestRunKm } })
  }
  if (earlyBird) candidates.push({ code: 'EARLY_BIRD', metadata: { window: '05:00-07:00' } })
  if (nightRunner) candidates.push({ code: 'NIGHT_RUNNER', metadata: { window: '21:00+' } })
  if (bestStreak >= 7) candidates.push({ code: 'STREAK_7DAY', metadata: { streakDays: bestStreak } })
  if (bestSessions >= 15) {
    candidates.push({ code: 'IRON_ATTENDANCE', metadata: { monthSessions: bestSessions } })
  }
  if (lifetimeKm >= 500) candidates.push({ code: 'LIFETIME_500K', metadata: { lifetimeKm } })

  const fresh = candidates.filter((item) => !owned.has(item.code))
  if (fresh.length === 0) return []

  const db = createServiceRoleClient()
  const saved: RunningBadgeCode[] = []
  for (const item of fresh) {
    const { error } = await db.from('member_badges').upsert(
      {
        member_id: memberId,
        badge_code: item.code,
        metadata: item.metadata,
      },
      { onConflict: 'member_id,badge_code', ignoreDuplicates: true },
    )
    if (error) {
      console.error('[running-badges] upsert', item.code, error)
      continue
    }
    saved.push(item.code)
  }
  if (saved.length === 0) return []
  const reloaded = await loadEarned(memberId)
  if (reloaded.ok && reloaded.featuredReady) {
    await ensureFeaturedBadge(memberId, reloaded.rows)
  }
  return saved
}

export async function backfillUnchosenFeaturedBadges(): Promise<void> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('members')
    .select('id')
    .eq('featured_badge_initialized', false)
    .limit(500)
  if (error || !data?.length) return

  for (const member of data) {
    const earned = await loadEarned(String(member.id))
    if (!earned.ok) return
    if (!earned.featuredReady) return
    if (earned.rows.length === 0) continue
    await ensureFeaturedBadge(String(member.id), earned.rows)
  }
}

export async function awardMemberBadgesQuietly(memberId: string): Promise<void> {
  try {
    await evaluateMemberBadges(memberId)
  } catch (error) {
    console.error('[running-badges] award', error)
  }
}

export async function loadRunningBadgeShelf(input: {
  memberId: string
  memberName: string
  evaluate?: boolean
  canEquip?: boolean
}): Promise<RunningBadgeShelf> {
  const newlyEarned = input.evaluate === false ? [] : await evaluateMemberBadges(input.memberId)
  const earned = await loadEarned(input.memberId)
  const tableReady = earned.ok || !earned.missing
  const featuredReady = earned.ok ? earned.featuredReady : false
  let earnedRows = earned.ok ? earned.rows : []
  if (featuredReady) {
    earnedRows = await ensureFeaturedBadge(input.memberId, earnedRows)
  }
  const featuredCode = earnedRows.find((row) => row.featured)?.code ?? null

  const [allLogs, pbRows, garmin, battle, garminStarts, lessonDates] = await Promise.all([
    loadMileageRows(input.memberId),
    loadPbRows(input.memberId),
    garminConnected(input.memberId),
    battleStanding(input.memberId),
    loadGarminStartMinutes(input.memberId),
    loadAttendedLessonDates(input.memberId),
  ])
  const logs = allLogs.filter(isRunLog)

  const today = getKstDateKey()
  const thisMonth = monthKey(today)
  const thisWeek = weekStartKey(today)
  let monthKm = 0
  let weekRuns = 0
  let monthSessions = 0
  let lifetimeKm = 0
  let bestRunKm = 0
  let earlyBird = false
  let nightRunner = false
  const runDates: string[] = []
  const lessonDateSet = new Set(lessonDates.filter((dateKey) => monthKey(dateKey) === thisMonth))
  const monthLessonCount = lessonDates.filter((dateKey) => monthKey(dateKey) === thisMonth).length

  for (const log of logs) {
    const dateKey = String(log.logged_at ?? '').slice(0, 10)
    const km = Number(log.distance_km ?? 0)
    if (!dateKey || dateKey > today || !Number.isFinite(km) || km <= 0) continue
    lifetimeKm = roundKm(lifetimeKm + km)
    if (km > bestRunKm) bestRunKm = km
    runDates.push(dateKey)
    if (monthKey(dateKey) === thisMonth) {
      monthKm = roundKm(monthKm + km)
      monthSessions += 1
    }
    if (weekStartKey(dateKey) === thisWeek) weekRuns += 1
    const summaryId = garminSummaryId(log.notes)
    const minutes =
      parseActivityMinutes(log.activity_time) ??
      (summaryId ? garminStarts.get(summaryId) ?? null : null)
    if (minutes != null) {
      if (minutes >= 5 * 60 && minutes <= 7 * 60) earlyBird = true
      if (minutes >= 21 * 60 || minutes < 5 * 60) nightRunner = true
    }
  }
  monthSessions += monthLessonCount
  for (const log of allLogs) {
    if ((log.notes ?? '').trim() !== OFFLINE_CLASS_ATTENDANCE_NOTE) continue
    const dateKey = String(log.logged_at ?? '').slice(0, 10)
    if (!dateKey || dateKey > today || monthKey(dateKey) !== thisMonth || lessonDateSet.has(dateKey)) continue
    monthSessions += 1
  }
  const streakDays = bestConsecutiveDays(runDates)

  const earnedMap = new Map(earnedRows.map((row) => [row.code, row]))
  const latest = logs.find((log) => Number(log.distance_km ?? 0) > 0) ?? null
  const hasPb = pbRows.some((row) => row.record_phase === 'other')

  const progressByCode: Record<RunningBadgeCode, RunningBadgeProgress> = {
    FIRST_RUN: progress(logs.length > 0 ? 1 : 0, 1, logs.length > 0 ? '1 / 1회' : '0 / 1회'),
    MONTHLY_50K: progress(monthKm, 50, `${monthKm.toFixed(1)} / 50 km`),
    MONTHLY_100K: progress(monthKm, 100, `${monthKm.toFixed(1)} / 100 km`),
    MONTHLY_200K: progress(monthKm, 200, `${monthKm.toFixed(1)} / 200 km`),
    MONTHLY_300K: progress(monthKm, 300, `${monthKm.toFixed(1)} / 300 km`),
    PB_BREAKER: progress(
      hasBrokenPb(pbRows) ? 1 : 0,
      1,
      hasBrokenPb(pbRows) ? '경신 완료' : hasPb ? 'PB 경신 대기' : 'PB 등록 후 도전',
    ),
    STREAK_WEEK: progress(weekRuns, 3, `${weekRuns} / 3회`),
    BATTLE_MVP: progress(
      battle.rank == null ? 0 : battle.rank <= 3 ? 3 : 3,
      battle.rank == null || battle.rank <= 3 ? 3 : battle.rank,
      battle.rank != null ? `현재 ${battle.rank}위` : '대결 기록 대기',
    ),
    GARMIN_SYNC: progress(garmin ? 1 : 0, 1, garmin ? '연동 완료' : '연동 대기'),
    HALF_FINISHER: progress(bestRunKm, 21.1, `${bestRunKm.toFixed(1)} / 21.1 km`),
    FULL_MARATHONER: progress(bestRunKm, 42.195, `${bestRunKm.toFixed(1)} / 42.2 km`),
    EARLY_BIRD: progress(earlyBird ? 1 : 0, 1, earlyBird ? '새벽 러닝 완료' : '05:00~07:00 시작 대기'),
    NIGHT_RUNNER: progress(nightRunner ? 1 : 0, 1, nightRunner ? '야간 러닝 완료' : '21:00 이후 시작 대기'),
    STREAK_7DAY: progress(streakDays, 7, `${streakDays} / 7일`),
    IRON_ATTENDANCE: progress(monthSessions, 15, `${monthSessions} / 15회`),
    LIFETIME_500K: progress(lifetimeKm, 500, `${lifetimeKm.toFixed(1)} / 500 km`),
  }

  const items: RunningBadgeShelfItem[] = RUNNING_BADGE_CATALOG.map((item) => {
    const row = earnedMap.get(item.code)
    return {
      ...item,
      earned: Boolean(row),
      earnedAt: row?.earnedAt ?? null,
      featured: Boolean(row?.featured),
      progress: progressByCode[item.code],
    }
  })

  return {
    tableReady,
    featuredReady,
    canEquip: Boolean(input.canEquip) && featuredReady,
    featuredCode,
    needsFeaturedChoice: featuredReady && !featuredCode && items.some((item) => item.earned),
    memberId: input.memberId,
    memberName: input.memberName,
    earnedCount: items.filter((item) => item.earned).length,
    items,
    newlyEarned,
    latestRun: latest
      ? {
          distanceKm: Number(latest.distance_km ?? 0),
          pace: latest.pace,
          duration: latest.duration,
          heartRate: latest.heart_rate != null ? Number(latest.heart_rate) : null,
          loggedAt: String(latest.logged_at ?? '').slice(0, 10),
        }
      : null,
  }
}

import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { getKstDateKey } from '@/lib/member-backup/kst-date'
import { OFFLINE_CLASS_ATTENDANCE_NOTE } from '@/lib/running-league/attendance-king'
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
    const { data, error } = await db
      .from('running_league_mileage_logs')
      .select('distance_km, logged_at, notes, pace, duration, heart_rate')
      .eq('member_id', memberId)
      .order('logged_at', { ascending: false })
      .range(from, from + pageSize - 1)

    if (error) {
      console.error('[running-badges] mileage', error)
      break
    }
    const page = (data ?? []) as MileageRow[]
    rows.push(...page)
    if (page.length < pageSize) break
    from += pageSize
  }

  return rows.filter((row) => (row.notes ?? '').trim() !== OFFLINE_CLASS_ATTENDANCE_NOTE)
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
    const pageSize = 1000
    let from = 0
    for (;;) {
      let query = db
        .from('running_league_mileage_logs')
        .select('member_id, distance_km, notes')
        .gte('logged_at', String(season.start_date).slice(0, 10))
        .lte('logged_at', String(season.end_date).slice(0, 10))
        .range(from, from + pageSize - 1)
      if (league?.id) query = query.eq('league_id', league.id)
      const { data, error: mileageError } = await query
      if (mileageError) break
      const page = data ?? []
      for (const row of page) {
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
  const [logs, pbRows, garmin, battle] = await Promise.all([
    loadMileageRows(memberId),
    loadPbRows(memberId),
    garminConnected(memberId),
    battleStanding(memberId),
  ])

  const monthTotals = new Map<string, number>()
  const weekCounts = new Map<string, number>()
  for (const log of logs) {
    const dateKey = String(log.logged_at ?? '').slice(0, 10)
    const km = Number(log.distance_km ?? 0)
    if (!dateKey || !Number.isFinite(km) || km <= 0) continue
    monthTotals.set(monthKey(dateKey), roundKm((monthTotals.get(monthKey(dateKey)) ?? 0) + km))
    const week = weekStartKey(dateKey)
    weekCounts.set(week, (weekCounts.get(week) ?? 0) + 1)
  }

  const bestMonth = Math.max(0, ...monthTotals.values())
  const bestWeek = Math.max(0, ...weekCounts.values())
  const candidates: Array<{ code: RunningBadgeCode; metadata: Record<string, unknown> }> = []

  if (logs.length > 0) {
    candidates.push({ code: 'FIRST_RUN', metadata: { runs: logs.length } })
  }
  if (bestMonth >= 50) candidates.push({ code: 'MONTHLY_50K', metadata: { monthKm: bestMonth } })
  if (bestMonth >= 100) candidates.push({ code: 'MONTHLY_100K', metadata: { monthKm: bestMonth } })
  if (bestMonth >= 200) candidates.push({ code: 'MONTHLY_200K', metadata: { monthKm: bestMonth } })
  if (hasBrokenPb(pbRows)) candidates.push({ code: 'PB_BREAKER', metadata: { broken: true } })
  if (bestWeek >= 3) candidates.push({ code: 'STREAK_WEEK', metadata: { weekRuns: bestWeek } })
  if (battle.rank != null && battle.rank <= 3 && battle.distanceKm > 0) {
    candidates.push({
      code: 'BATTLE_MVP',
      metadata: { rank: battle.rank, distanceKm: battle.distanceKm },
    })
  }
  if (garmin) candidates.push({ code: 'GARMIN_SYNC', metadata: { connected: true } })

  const fresh = candidates.filter((item) => !owned.has(item.code))
  if (fresh.length === 0) return []

  const db = createServiceRoleClient()
  const { error } = await db.from('member_badges').upsert(
    fresh.map((item) => ({
      member_id: memberId,
      badge_code: item.code,
      metadata: item.metadata,
    })),
    { onConflict: 'member_id,badge_code', ignoreDuplicates: true },
  )
  if (error) {
    console.error('[running-badges] upsert', error)
    return []
  }
  const reloaded = await loadEarned(memberId)
  if (reloaded.ok && reloaded.featuredReady) {
    await ensureFeaturedBadge(memberId, reloaded.rows)
  }
  return fresh.map((item) => item.code)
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

  const [logs, pbRows, garmin, battle] = await Promise.all([
    loadMileageRows(input.memberId),
    loadPbRows(input.memberId),
    garminConnected(input.memberId),
    battleStanding(input.memberId),
  ])

  const today = getKstDateKey()
  const thisMonth = monthKey(today)
  const thisWeek = weekStartKey(today)
  let monthKm = 0
  let weekRuns = 0
  for (const log of logs) {
    const dateKey = String(log.logged_at ?? '').slice(0, 10)
    const km = Number(log.distance_km ?? 0)
    if (!dateKey || !Number.isFinite(km) || km <= 0) continue
    if (monthKey(dateKey) === thisMonth) monthKm = roundKm(monthKm + km)
    if (weekStartKey(dateKey) === thisWeek) weekRuns += 1
  }

  const earnedMap = new Map(earnedRows.map((row) => [row.code, row]))
  const latest = logs.find((log) => Number(log.distance_km ?? 0) > 0) ?? null
  const hasPb = pbRows.some((row) => row.record_phase === 'other')

  const progressByCode: Record<RunningBadgeCode, RunningBadgeProgress> = {
    FIRST_RUN: progress(logs.length > 0 ? 1 : 0, 1, logs.length > 0 ? '1 / 1회' : '0 / 1회'),
    MONTHLY_50K: progress(monthKm, 50, `${monthKm.toFixed(1)} / 50 km`),
    MONTHLY_100K: progress(monthKm, 100, `${monthKm.toFixed(1)} / 100 km`),
    MONTHLY_200K: progress(monthKm, 200, `${monthKm.toFixed(1)} / 200 km`),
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

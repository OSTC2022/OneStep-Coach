'use server'

import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { loadUnmatchedGarminMileageLogs } from '@/lib/garmin/mileage-merge'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { shiftDateKey, toKstDateKey } from '@/lib/date'
import { isOfflineClassAttendanceLog } from '@/lib/running-league/attendance-king'
import {
  filterParticipantsForAdultRunningLeague,
  filterRecordsForAdultParticipants,
} from '@/lib/running-league/adult-running-eligibility'
import { ensureCenterPortalRankingLeague } from '@/lib/running-league/center-portal-ranking-league'
import {
  buildMileageDistanceLeaderboard,
  roundMileageKm,
} from '@/lib/running-league/mileage-leaderboard'
import { currentMonthDateRange, shiftKstDateKeyMonths } from '@/lib/running-league/month-range'
import { resolveAdultRunningMemberIdsFromParticipants } from '@/lib/running-league/resolve-adult-running-member-ids'
import {
  mapLeagueMileageLogRow,
  mapLeagueParticipantRow,
  runPortalParticipantSelectQuery,
} from '@/lib/running-league/league-row-mappers'
import {
  isRunningBadgeCode,
  runningBadgeDefinition,
  type RunningBadgeCode,
} from '@/lib/running-badges/catalog'
import { isMissingShoeSchema, shoeLabel } from '@/lib/member-shoes/mileage'
import { formatRecapMonthLabel, isMonthKey, parseRecapDurationSeconds } from '@/lib/running-recap/format'
import type { MonthlyRunningRecap } from '@/lib/running-recap/types'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import type { RunningLeagueMileageLog } from '@/lib/types'

const BADGE_PRIORITY = [
  'LIFETIME_500K',
  'MONTHLY_300K',
  'FULL_MARATHONER',
  'MONTHLY_200K',
  'HALF_FINISHER',
  'MONTHLY_100K',
  'MONTHLY_50K',
  'BATTLE_MVP',
  'PB_BREAKER',
  'STREAK_7DAY',
  'IRON_ATTENDANCE',
  'STREAK_WEEK',
  'EARLY_BIRD',
  'NIGHT_RUNNER',
  'FIRST_RUN',
  'GARMIN_SYNC',
] as const

async function resolveOwnMemberId(): Promise<string | null> {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

async function canViewMemberRecap(memberId: string): Promise<boolean> {
  const ownId = await resolveOwnMemberId()
  if (ownId === memberId) return true
  const profile = await getDashboardProfile()
  const role = String(profile?.role ?? '')
  return role === 'admin' || role === 'instructor' || role === 'coach'
}

function logDateKey(loggedAt: string): string | null {
  return toKstDateKey(loggedAt) ?? (loggedAt.slice(0, 10) || null)
}

function logsInMonth(
  logs: RunningLeagueMileageLog[],
  start: string,
  end: string,
): RunningLeagueMileageLog[] {
  return logs.filter((log) => {
    if (isOfflineClassAttendanceLog(log)) return false
    const key = logDateKey(log.logged_at)
    return Boolean(key && key >= start && key <= end)
  })
}

function emptyRecap(memberId: string, memberName: string, monthKey: string): MonthlyRunningRecap {
  return {
    memberId,
    memberName,
    monthKey,
    monthLabel: formatRecapMonthLabel(monthKey),
    totalKm: 0,
    previousKm: 0,
    deltaKm: 0,
    runCount: 0,
    longestKm: 0,
    totalSeconds: 0,
    avgPaceSecPerKm: null,
    rank: null,
    rankedCount: 0,
    topPercent: null,
    badgeTitle: null,
    badgeSubtitle: null,
    shoeName: null,
    tableReady: true,
  }
}

export async function getMonthlyRunningRecap(input: {
  memberId: string
  monthKey: string
}): Promise<MonthlyRunningRecap | null> {
  const memberId = input.memberId.trim()
  if (!memberId || !(await canViewMemberRecap(memberId))) return null

  const monthKey = isMonthKey(input.monthKey) ? input.monthKey : null
  if (!monthKey) return null

  const db = createServiceRoleClient()
  const { data: member } = await db.from('members').select('name').eq('id', memberId).maybeSingle()
  const memberName = String(member?.name ?? '러너')
  const recap = emptyRecap(memberId, memberName, monthKey)

  const range = currentMonthDateRange(`${monthKey}-01`)
  const previousKey = shiftKstDateKeyMonths(`${monthKey}-01`, -1).slice(0, 7)
  const previousRange = currentMonthDateRange(`${previousKey}-01`)
  const queryStart = shiftDateKey(previousRange.start, -1)
  const queryEnd = shiftDateKey(range.end, 1)

  const memberLogsRes = await db
    .from('running_league_mileage_logs')
    .select('id, participant_id, league_id, member_id, distance_km, logged_at, notes, shoe_id, duration')
    .eq('member_id', memberId)
    .gte('logged_at', queryStart)
    .lte('logged_at', queryEnd)

  let memberLogRows = (memberLogsRes.data ?? []) as Array<Record<string, unknown>>
  if (memberLogsRes.error && isMissingShoeSchema(memberLogsRes.error)) {
    const fallback = await db
      .from('running_league_mileage_logs')
      .select('id, participant_id, league_id, member_id, distance_km, logged_at, notes, duration')
      .eq('member_id', memberId)
      .gte('logged_at', queryStart)
      .lte('logged_at', queryEnd)
    if (fallback.error) {
      recap.tableReady = false
      return recap
    }
    memberLogRows = (fallback.data ?? []) as Array<Record<string, unknown>>
  } else if (memberLogsRes.error) {
    recap.tableReady = false
    return recap
  }

  const storedLogs = memberLogRows.map((row) => {
    const mapped = mapLeagueMileageLogRow(row)
    const shoeId = row.shoe_id
    return { ...mapped, shoe_id: shoeId ? String(shoeId) : null }
  })
  const garminLogs = await loadUnmatchedGarminMileageLogs(db, {
    memberIds: [memberId],
    start: queryStart,
    end: queryEnd,
    existingLogs: storedLogs,
  })
  const memberLogs = [...storedLogs, ...garminLogs]
  const monthLogs = logsInMonth(memberLogs, range.start, range.end)
  const previousLogs = logsInMonth(memberLogs, previousRange.start, previousRange.end)

  recap.totalKm = roundMileageKm(monthLogs.reduce((sum, log) => sum + Number(log.distance_km ?? 0), 0))
  recap.previousKm = roundMileageKm(
    previousLogs.reduce((sum, log) => sum + Number(log.distance_km ?? 0), 0),
  )
  recap.deltaKm = roundMileageKm(recap.totalKm - recap.previousKm)
  recap.runCount = monthLogs.length
  recap.longestKm = roundMileageKm(
    monthLogs.reduce((max, log) => Math.max(max, Number(log.distance_km ?? 0)), 0),
  )
  // 누적 시간 · 평균 페이스 — duration 이 있는 기록만 합산한다(없으면 TIME/AVG PACE 는 '—')
  let timedSeconds = 0
  let timedKm = 0
  for (const log of monthLogs) {
    const seconds = parseRecapDurationSeconds(log.duration)
    if (seconds <= 0) continue
    timedSeconds += seconds
    timedKm += Number(log.distance_km ?? 0)
  }
  recap.totalSeconds = Math.round(timedSeconds)
  recap.avgPaceSecPerKm = timedSeconds > 0 && timedKm > 0 ? Math.round(timedSeconds / timedKm) : null

  const shoeCounts = new Map<string, { count: number; km: number }>()
  for (const log of monthLogs) {
    const shoeId = log.shoe_id?.trim()
    if (!shoeId) continue
    const current = shoeCounts.get(shoeId) ?? { count: 0, km: 0 }
    current.count += 1
    current.km += Number(log.distance_km ?? 0)
    shoeCounts.set(shoeId, current)
  }
  const topShoeId = [...shoeCounts.entries()].sort((a, b) => {
    if (b[1].count !== a[1].count) return b[1].count - a[1].count
    return b[1].km - a[1].km
  })[0]?.[0]
  if (topShoeId) {
    const { data: shoe } = await db
      .from('member_shoes')
      .select('name, brand')
      .eq('id', topShoeId)
      .eq('member_id', memberId)
      .maybeSingle()
    if (shoe) recap.shoeName = shoeLabel({ name: String(shoe.name ?? ''), brand: shoe.brand ? String(shoe.brand) : null })
  }

  const badgeRes = await db
    .from('member_badges')
    .select('badge_code, earned_at, is_featured')
    .eq('member_id', memberId)
  const badgeRows = badgeRes.error
    ? (
        await db.from('member_badges').select('badge_code, earned_at').eq('member_id', memberId)
      ).data
    : badgeRes.data
  const monthBadges = (badgeRows ?? [])
    .map((row) => {
      const code = String(row.badge_code ?? '')
      if (!isRunningBadgeCode(code)) return null
      const earnedKey = toKstDateKey(String(row.earned_at ?? ''))
      if (!earnedKey || earnedKey < range.start || earnedKey > range.end) return null
      return {
        code,
        featured: Boolean((row as { is_featured?: boolean | null }).is_featured),
        earnedAt: earnedKey,
      }
    })
    .filter((row): row is { code: RunningBadgeCode; featured: boolean; earnedAt: string } =>
      Boolean(row),
    )

  const featuredThisMonth = monthBadges.find((row) => row.featured)
  const rankedBadge =
    featuredThisMonth ??
    [...monthBadges].sort((a, b) => {
      const ai = BADGE_PRIORITY.indexOf(a.code as (typeof BADGE_PRIORITY)[number])
      const bi = BADGE_PRIORITY.indexOf(b.code as (typeof BADGE_PRIORITY)[number])
      const aRank = ai === -1 ? BADGE_PRIORITY.length : ai
      const bRank = bi === -1 ? BADGE_PRIORITY.length : bi
      if (aRank !== bRank) return aRank - bRank
      return b.earnedAt.localeCompare(a.earnedAt)
    })[0]
  if (rankedBadge) {
    const def = runningBadgeDefinition(rankedBadge.code)
    recap.badgeTitle = def.title
    recap.badgeSubtitle = def.subtitle
  }

  try {
    const league = await ensureCenterPortalRankingLeague()
    if (league) {
      const participantsResult = await runPortalParticipantSelectQuery((select) =>
        db
          .from('running_league_participants')
          .select(select)
          .eq('league_id', league.id),
      )
      if (participantsResult.error) {
        console.error('[running-recap] participants', participantsResult.error)
        return recap
      }
      const participantRows = (participantsResult.data ?? []) as unknown as Record<string, unknown>[]
      const participants = participantRows.map((row) => mapLeagueParticipantRow(row))
      const adultMemberIds = await resolveAdultRunningMemberIdsFromParticipants(
        db as never,
        participantRows,
      )
      const adultParticipants = filterParticipantsForAdultRunningLeague(participants, adultMemberIds)
      const adultParticipantIds = new Set(adultParticipants.map((row) => row.id))

      const leagueLogsRes = await db
        .from('running_league_mileage_logs')
        .select('id, participant_id, league_id, member_id, distance_km, logged_at, notes')
        .eq('league_id', league.id)
        .gte('logged_at', shiftDateKey(range.start, -1))
        .lte('logged_at', shiftDateKey(range.end, 1))
      if (leagueLogsRes.error) {
        console.error('[running-recap] league logs', leagueLogsRes.error)
        return recap
      }
      const storedLeagueLogs = filterRecordsForAdultParticipants(
        logsInMonth(
          (leagueLogsRes.data ?? []).map((row) =>
            mapLeagueMileageLogRow(row as Record<string, unknown>),
          ),
          range.start,
          range.end,
        ),
        adultParticipantIds,
      )
      const garminLeagueLogs = await loadUnmatchedGarminMileageLogs(db, {
        memberIds: adultParticipants.map((row) => row.member_id),
        start: range.start,
        end: range.end,
        existingLogs: storedLeagueLogs,
        leagueId: league.id,
        participantIdByMember: new Map(adultParticipants.map((row) => [row.member_id, row.id])),
      })
      const leagueLogs = [...storedLeagueLogs, ...garminLeagueLogs]
      const board = buildMileageDistanceLeaderboard(adultParticipants, leagueLogs)
      recap.rankedCount = board.ranked.length
      const mine = board.ranked.find((row) => row.memberId === memberId)
      if (mine && board.ranked.length > 0) {
        recap.rank = mine.rank
        recap.topPercent = Math.max(1, Math.ceil((mine.rank / board.ranked.length) * 100))
      }
    }
  } catch (error) {
    console.error('[running-recap] ranking', error)
  }

  return recap
}

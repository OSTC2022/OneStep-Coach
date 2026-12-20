'use server'

import { requireRole, getCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { OFFLINE_CLASS_ATTENDANCE_NOTE } from '@/lib/running-league/attendance-king'
import { awardMemberBadgesQuietly } from '@/lib/running-badges/evaluate'
import { findNearbyDuplicateMileage } from '@/lib/mileage/near-duplicate'
import { resolveShoeIdForNewLog } from '@/lib/member-shoes/assign'
import { isMissingShoeSchema } from '@/lib/member-shoes/mileage'
import { loadUnmatchedGarminMileageLogs } from '@/lib/garmin/mileage-merge'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import {
  buildAwardSlots,
  enrichAwardSlotsWithMemberNames,
  recommendRunningLeagueAwards,
  type RunningLeagueAwardSlot,
} from '@/lib/running-league/awards'
import { buildPbDistanceLeaderboard, resolvePbTimeSeconds, type PbDistanceLeaderboard } from '@/lib/running-league/pb-leaderboard'
import {
  expandPortalPbRecordsWithNotesHistory,
  parseNoteHistoryRecordId,
  parseCurrentPortalRecordId,
  competitionNameFromPbNotes,
  normalizePbCompetitionName,
  parsePbPortalNotes,
  serializePbPortalNotes,
  buildPortalPbRecordListForDistance,
  mergePortalPbRecordLists,
  mergeAllDistancePbRecordLists,
  ALL_PB_LIST_DISTANCES,
  type PbPortalHistoryEntry,
  type PortalPbRecordListItem,
} from '@/lib/running-league/pb-portal-history'
import {
  mapPbSnapshotRow,
  pbSnapshotHistoryRecords,
  pbSnapshotsToRecordList,
  expandPbTrendRecordsWithSnapshots,
  type PbSnapshotRow,
} from '@/lib/running-league/pb-snapshots'
import {
  filterParticipantsForAdultRunningLeague,
  filterRecordsForAdultParticipants,
} from '@/lib/running-league/adult-running-eligibility'
import {
  buildMileageDistanceLeaderboard,
  sumMileageLogsKm,
  type MileageDistanceLeaderboard,
} from '@/lib/running-league/mileage-leaderboard'
import { getKstDateKey, toKstDateKey } from '@/lib/date'
import { getCenterSettingsCached } from '@/lib/data/center-settings-read'
import {
  formatRankingCycleLabel,
  portalRankingDateRange,
} from '@/lib/running-league/portal-ranking-cycle'
import { resolveAdultRunningMemberIds } from '@/lib/running-league/resolve-adult-running-member-ids'
import { normalizeMemberGender } from '@/lib/running-league/ranking-gender'
import {
  attendanceScoreFromLessonCounts,
  buildLeaderboard,
  clampScore,
  computeTotalScore,
  goalScoreFromAchievementRate,
  mileageScoreFromKm,
  parseRunningTimeToSeconds,
  recordImprovementScoreFromTimes,
  recoveryScoreFromChecks,
  type RunningLeagueRankRow,
} from '@/lib/running-league/scoring'
import {
  dailyRecoveryPoints,
  isDailyRecoveryComplete,
  monthlyRecoveryScoreFromEntries,
  type DailyRecoveryFormState,
} from '@/lib/running-league/recovery'
import {
  buildMemberRecordAnalysis,
  buildMemberReportNarrative,
  suggestNextGoal,
  summarizeRecoveryForMember,
} from '@/lib/running-league/member-portal'
import { getMemberLinkedProfileRole } from '@/lib/actions/member-account'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { requireMemberViewer } from '@/lib/auth/member-access'
import {
  ensureCenterPortalRankingLeague,
  isCenterPortalRankingLeague,
} from '@/lib/running-league/center-portal-ranking-league'
import type {
  RunningLeague,
  RunningLeagueAward,
  RunningLeagueDailyRecovery,
  RunningLeagueDistanceEvent,
  RunningLeagueGoalType,
  RunningLeagueMemberLevel,
  RunningLeagueMileageLog,
  RunningLeagueParticipant,
  RunningLeagueRecord,
  RunningLeagueRecordPhase,
  RunningLeagueRecoveryCheckType,
  RunningLeagueRecoveryLog,
  RunningLeagueReport,
  RunningLeagueStatus,
  RunningLeagueTargetGroup,
} from '@/lib/types'
import {
  CENTER_PORTAL_RANKINGS_CACHE_TAG,
  getCachedCenterPortalLeagueRankings,
  type CenterPortalRankingsSnapshot,
} from '@/lib/running-league/center-portal-rankings-data'
import {
  mapLeagueParticipantRow,
  runParticipantSelectQuery,
} from '@/lib/running-league/league-row-mappers'
import type {
  MemberRunningLeagueHome,
  MemberRunningLeagueRankingBundle,
} from '@/lib/running-league/member-ranking-types'
import { runRunningLeagueSelectQuery } from '@/lib/running-league/league-select'
import { revalidatePath, revalidateTag, updateTag } from 'next/cache'

function resolveRunningLeagueDisplayStatus(
  status: RunningLeagueStatus,
  endsAt: string,
): RunningLeagueStatus {
  if (status === 'closed') return 'closed'
  const endKey = toKstDateKey(endsAt)
  if (endKey && endKey < getKstDateKey()) return 'closed'
  return status
}

function mapLeague(row: Record<string, unknown>): RunningLeague {
  const endsAt = String(row.ends_at)
  const status = row.status as RunningLeagueStatus
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    starts_at: String(row.starts_at),
    ends_at: endsAt,
    status: resolveRunningLeagueDisplayStatus(status, endsAt),
    audience: (row.audience as RunningLeague['audience']) ?? 'adult',
    target_group: (row.target_group as RunningLeagueTargetGroup) ?? 'all',
    board_post_id: (row.board_post_id as string | null) ?? null,
    beat_rival_member_id: (row.beat_rival_member_id as string | null) ?? null,
    created_by: (row.created_by as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  }
}

export type { MemberRunningLeagueHome, MemberRunningLeagueRankingBundle } from '@/lib/running-league/member-ranking-types'

function mapParticipant(row: Record<string, unknown>): RunningLeagueParticipant {
  return mapLeagueParticipantRow(row)
}

function mapMileageLog(row: Record<string, unknown>): RunningLeagueMileageLog {
  return {
    id: String(row.id),
    participant_id: String(row.participant_id),
    league_id: String(row.league_id),
    member_id: String(row.member_id),
    distance_km: Number(row.distance_km ?? 0),
    logged_at: String(row.logged_at),
    source: row.source as RunningLeagueMileageLog['source'],
    notes: String(row.notes ?? ''),
    duration: (row.duration as string | null) ?? null,
    pace: (row.pace as string | null) ?? null,
    heart_rate: row.heart_rate != null ? Number(row.heart_rate) : null,
    calories: row.calories != null ? Number(row.calories) : null,
    activity_time: (row.activity_time as string | null) ?? null,
    source_app: (row.source_app as string | null) ?? null,
    screenshot_url: (row.screenshot_url as string | null) ?? null,
    image_hash: (row.image_hash as string | null) ?? null,
    extraction_confidence:
      row.extraction_confidence != null ? Number(row.extraction_confidence) : null,
    extraction_raw_json: (row.extraction_raw_json as Record<string, unknown> | null) ?? null,
    verification_status: (row.verification_status as string | null) ?? null,
    shoe_id: row.shoe_id ? String(row.shoe_id) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  }
}

const MILEAGE_LOG_SELECT =
  'id, participant_id, league_id, member_id, distance_km, logged_at, source, notes, duration, pace, heart_rate, calories, activity_time, source_app, screenshot_url, image_hash, extraction_confidence, extraction_raw_json, verification_status, shoe_id, created_at, updated_at'

const MILEAGE_LOG_SELECT_LEGACY =
  'id, participant_id, league_id, member_id, distance_km, logged_at, source, notes, duration, pace, heart_rate, calories, activity_time, source_app, screenshot_url, image_hash, extraction_confidence, extraction_raw_json, verification_status, created_at, updated_at'

function mapRecord(row: Record<string, unknown>): RunningLeagueRecord {
  return {
    id: String(row.id),
    participant_id: String(row.participant_id),
    league_id: String(row.league_id),
    member_id: String(row.member_id),
    distance_event: row.distance_event as RunningLeagueDistanceEvent,
    record_phase: row.record_phase as RunningLeagueRecordPhase,
    time_text: (row.time_text as string | null) ?? null,
    time_seconds: row.time_seconds != null ? Number(row.time_seconds) : null,
    measured_at: String(row.measured_at),
    notes: String(row.notes ?? ''),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  }
}

function mapRecoveryLog(row: Record<string, unknown>): RunningLeagueRecoveryLog {
  return {
    id: String(row.id),
    participant_id: String(row.participant_id),
    league_id: String(row.league_id),
    member_id: String(row.member_id),
    check_type: row.check_type as RunningLeagueRecoveryCheckType,
    completed: Boolean(row.completed),
    points: Number(row.points ?? 0),
    logged_at: String(row.logged_at),
    notes: String(row.notes ?? ''),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  }
}

function mapDailyRecovery(row: Record<string, unknown>): RunningLeagueDailyRecovery {
  return {
    id: String(row.id),
    participant_id: String(row.participant_id),
    league_id: String(row.league_id),
    member_id: String(row.member_id),
    logged_at: String(row.logged_at),
    condition: row.condition as RunningLeagueDailyRecovery['condition'],
    pain: row.pain as RunningLeagueDailyRecovery['pain'],
    stretching: row.stretching as RunningLeagueDailyRecovery['stretching'],
    intensity: row.intensity as RunningLeagueDailyRecovery['intensity'],
    coach_compliance: row.coach_compliance as RunningLeagueDailyRecovery['coach_compliance'],
    points: Number(row.points ?? 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  }
}

function mapAward(row: Record<string, unknown>): RunningLeagueAward {
  return {
    id: String(row.id),
    league_id: String(row.league_id),
    participant_id: String(row.participant_id),
    member_id: String(row.member_id),
    award_key: String(row.award_key),
    award_name: String(row.award_name),
    criteria: String(row.criteria ?? ''),
    reason: String(row.reason ?? ''),
    is_recommended: Boolean(row.is_recommended),
    is_confirmed: Boolean(row.is_confirmed),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  }
}

function mapReport(row: Record<string, unknown>): RunningLeagueReport {
  const highlights = row.highlights
  return {
    id: String(row.id),
    participant_id: String(row.participant_id),
    league_id: String(row.league_id),
    member_id: String(row.member_id),
    rank: row.rank != null ? Number(row.rank) : null,
    total_score: row.total_score != null ? Number(row.total_score) : null,
    summary: String(row.summary ?? ''),
    highlights: Array.isArray(highlights)
      ? highlights.map((item) => String(item))
      : [],
    coach_comment: String(row.coach_comment ?? ''),
    is_published: Boolean(row.is_published),
    published_at: (row.published_at as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  }
}

async function syncParticipantTotalScore(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participantId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from('running_league_participants')
    .select(
      'attendance_score, goal_score, record_score, mileage_score, recovery_score',
    )
    .eq('id', participantId)
    .single()

  if (error || !data) return 0

  // total_score는 expand-running-league-schema.sql의 GENERATED 컬럼으로 자동 계산됩니다.
  return computeTotalScore({
    attendance_score: Number(data.attendance_score ?? 0),
    goal_score: Number(data.goal_score ?? 0),
    record_score: Number(data.record_score ?? 0),
    mileage_score: Number(data.mileage_score ?? 0),
    recovery_score: Number(data.recovery_score ?? 0),
  })
}

async function loadPriorFinishMemberIds(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  leagueId: string,
  memberIds: string[],
): Promise<Set<string>> {
  if (memberIds.length === 0) return new Set()

  const { data, error } = await supabase
    .from('running_league_records')
    .select('member_id')
    .in('member_id', memberIds)
    .eq('record_phase', 'month_end')
    .in('distance_event', ['5km', '10km'])
    .neq('league_id', leagueId)

  if (error?.code === '42P01') return new Set()
  if (error) return new Set()

  return new Set((data ?? []).map((row) => String(row.member_id)))
}

async function leagueClient() {
  try {
    return createServiceRoleClient()
  } catch (error) {
    console.error(
      '[running-league] SUPABASE_SERVICE_ROLE_KEY 없음 — 세션 클라이언트로 대체 (RLS로 저장 실패 가능)',
      {
        error: error instanceof Error ? error.message : String(error),
        vercel_env: process.env.VERCEL_ENV ?? null,
      },
    )
    return createClient()
  }
}

function revalidateRunningLeaguePaths(leagueId?: string) {
  revalidateTag(CENTER_PORTAL_RANKINGS_CACHE_TAG, 'max')
  revalidatePath('/dashboard/settings/running-league')
  if (leagueId) {
    revalidatePath(`/dashboard/settings/running-league/${leagueId}`)
  }
  revalidatePath('/dashboard/settings/adult-center-board')
  revalidatePath('/dashboard/my/running-league')
  revalidatePath('/dashboard/my')
}

/** 회원 마일리지 저장 — 회원 화면만 빠르게 갱신 */
function revalidateMemberMileagePaths() {
  revalidateTag(CENTER_PORTAL_RANKINGS_CACHE_TAG, 'max')
  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/my/running-league')
  revalidatePath('/dashboard/running-portal')
  revalidatePath('/dashboard/running-portal/league')
}

function isMissingTableError(error: { code?: string } | null): boolean {
  return error?.code === '42P01'
}

async function countMemberAttendanceInLeague(
  supabase: Awaited<ReturnType<typeof createClient>>,
  memberId: string,
  startsAt: string,
  endsAt: string,
): Promise<number> {
  const { data: lessons, error } = await supabase
    .from('lessons')
    .select('lesson_date')
    .eq('member_id', memberId)
    .gte('lesson_date', startsAt)
    .lte('lesson_date', endsAt)
    .in('attendance_status', ['present', 'makeup'])

  if (error) return 0
  return lessons?.length ?? 0
}

async function resolveMemberLeague(
  supabase: Awaited<ReturnType<typeof createClient>>,
  memberId: string,
): Promise<RunningLeague | null> {
  const { data: activeLeagues, error: activeError } = await runRunningLeagueSelectQuery((select) =>
    supabase
      .from('running_leagues')
      .select(select)
      .eq('status', 'active')
      .order('starts_at', { ascending: false })
      .limit(1),
  )

  if (!activeError && activeLeagues?.[0]) {
    return mapLeague(activeLeagues[0] as Record<string, unknown>)
  }

  const { data: closedLeagues, error: closedError } = await runRunningLeagueSelectQuery((select) =>
    supabase
      .from('running_leagues')
      .select(select)
      .eq('status', 'closed')
      .order('starts_at', { ascending: false })
      .limit(6),
  )

  if (closedError) throw closedError
  if (!closedLeagues?.length) return null

  for (const row of closedLeagues) {
    const league = mapLeague(row as Record<string, unknown>)
    const { data: participant } = await supabase
      .from('running_league_participants')
      .select('id')
      .eq('league_id', league.id)
      .eq('member_id', memberId)
      .maybeSingle()
    if (participant) return league
  }

  return null
}

/** 포털 랭킹·그래프용 리그 — 센터 메인 랭킹 전용 (이벤트 시즌과 무관). */
async function resolvePortalRankingLeague(
  _supabase: Awaited<ReturnType<typeof createClient>>,
  _memberId: string,
): Promise<RunningLeague | null> {
  try {
    return await ensureCenterPortalRankingLeague()
  } catch (error) {
    if (isMissingTableError(error as { code?: string })) return null
    throw error
  }
}

/**
 * 지정 리그에 참가 행을 자동 확보합니다.
 * 성인 육상(러닝) 회원은 코치 참가 등록 없이도 참여할 수 있도록 사용합니다.
 */
export async function ensureLeagueParticipantForMember(
  memberId: string,
  leagueId: string,
): Promise<{ ok: true; participant: RunningLeagueParticipant } | { ok: false; error: string }> {
  const id = memberId.trim()
  const league = leagueId.trim()
  if (!id || !league) {
    return { ok: false, error: '회원 또는 리그 정보가 없습니다.' }
  }

  const supabase = await leagueClient()

  const { data: existing, error: existingError } = await runParticipantSelectQuery((select) =>
    supabase
      .from('running_league_participants')
      .select(select)
      .eq('league_id', league)
      .eq('member_id', id)
      .maybeSingle(),
  )

  if (existingError) {
    if (isMissingTableError(existingError)) {
      return {
        ok: false,
        error: '마일리지 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.',
      }
    }
    return { ok: false, error: existingError.message }
  }

  if (existing) {
    return { ok: true, participant: mapParticipant(existing as Record<string, unknown>) }
  }

  const { data: inserted, error: insertError } = await runParticipantSelectQuery((select) =>
    supabase
      .from('running_league_participants')
      .insert({
        league_id: league,
        member_id: id,
      })
      .select(select)
      .single(),
  )

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: retry } = await runParticipantSelectQuery((select) =>
        supabase
          .from('running_league_participants')
          .select(select)
          .eq('league_id', league)
          .eq('member_id', id)
          .maybeSingle(),
      )
      if (retry) {
        return { ok: true, participant: mapParticipant(retry as Record<string, unknown>) }
      }
    }
    console.error('[running-league] ensureLeagueParticipantForMember.insert', insertError)
    return {
      ok: false,
      error:
        insertError.message ||
        '리그 참가 등록에 실패했습니다. add-center-portal-member-mileage-rls.sql을 실행했는지 확인해주세요.',
    }
  }

  // 페이지 렌더 중(ensure 경로)에는 revalidateTag를 호출하면 안 됨.
  return { ok: true, participant: mapParticipant(inserted as Record<string, unknown>) }
}

/** 포털 기록 저장 시 센터 랭킹 리그 참가 행을 자동 확보합니다 (코치 참가 등록과 무관). */
export async function ensurePortalParticipantForMember(
  memberId: string,
): Promise<{ ok: true; participant: RunningLeagueParticipant } | { ok: false; error: string }> {
  let league: RunningLeague | null = null
  try {
    league = await ensureCenterPortalRankingLeague()
  } catch (error) {
    if (isMissingTableError(error as { code?: string })) {
      return {
        ok: false,
        error: '마일리지 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.',
      }
    }
    console.error('[running-league] ensureCenterPortalRankingLeague', error)
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : '랭킹 DB를 준비하지 못했습니다. add-center-portal-member-mileage-rls.sql을 실행해주세요.',
    }
  }

  if (!league) {
    return {
      ok: false,
      error:
        '랭킹 DB가 준비되지 않았습니다. Supabase에서 add-running-league-tables.sql과 add-center-portal-member-mileage-rls.sql을 실행해주세요.',
    }
  }

  return ensureLeagueParticipantForMember(memberId, league.id)
}

export async function getRunningLeaguesForAdmin(status?: RunningLeagueStatus | 'all'): Promise<{
  leagues: RunningLeague[]
  tableReady: boolean
}> {
  await requireRole(['admin'])
  const supabase = await leagueClient()
  const { data, error } = await runRunningLeagueSelectQuery((select) => {
    let query = supabase.from('running_leagues').select(select).order('starts_at', { ascending: false })
    if (status && status !== 'all') {
      query = query.eq('status', status)
    }
    return query
  })

  if (isMissingTableError(error)) {
    return { leagues: [], tableReady: false }
  }
  if (error) throw error

  return {
    leagues: (data ?? [])
      .map((row) => mapLeague(row as Record<string, unknown>))
      .filter((league) => !isCenterPortalRankingLeague(league)),
    tableReady: true,
  }
}

export async function getRunningLeagueDetail(leagueId: string): Promise<{
  league: RunningLeague | null
  participants: RunningLeagueParticipant[]
  leaderboard: RunningLeagueRankRow[]
  awardSlots: RunningLeagueAwardSlot[]
  savedAwards: RunningLeagueAward[]
  reports: RunningLeagueReport[]
  records: RunningLeagueRecord[]
  recoveryLogs: RunningLeagueRecoveryLog[]
  dailyRecoveries: RunningLeagueDailyRecovery[]
  tableReady: boolean
}> {
  await requireRole(['admin'])
  const supabase = await leagueClient()

  const [
    leagueResult,
    { data: participantRows, error: participantError },
    awardResult,
    reportResult,
    recordResult,
    recoveryResult,
    dailyRecoveryResult,
  ] = await Promise.all([
    runRunningLeagueSelectQuery((select) =>
      supabase.from('running_leagues').select(select).eq('id', leagueId).maybeSingle(),
    ),
    runParticipantSelectQuery((select) =>
      supabase
        .from('running_league_participants')
        .select(select)
        .eq('league_id', leagueId)
        .order('created_at', { ascending: true }),
    ),
    supabase.from('running_league_awards').select('*').eq('league_id', leagueId),
    supabase.from('running_league_reports').select('*').eq('league_id', leagueId),
    supabase.from('running_league_records').select('*').eq('league_id', leagueId),
    supabase.from('running_league_recovery_logs').select('*').eq('league_id', leagueId),
    supabase.from('running_league_daily_recovery').select('*').eq('league_id', leagueId),
  ])

  const leagueRow = leagueResult.data
  const leagueError = leagueResult.error

  function rowsOrEmpty<T>(
    result: { data: T[] | null; error: { code?: string } | null },
  ): T[] {
    if (isMissingTableError(result.error)) return []
    if (result.error) throw result.error
    return result.data ?? []
  }

  if (isMissingTableError(leagueError) || isMissingTableError(participantError)) {
    return {
      league: null,
      participants: [],
      leaderboard: [],
      awardSlots: [],
      savedAwards: [],
      reports: [],
      records: [],
      recoveryLogs: [],
      dailyRecoveries: [],
      tableReady: false,
    }
  }
  if (leagueError) throw leagueError
  if (participantError) throw participantError

  const participants = (participantRows ?? []).map((row) =>
    mapParticipant(row as Record<string, unknown>),
  )
  const leaderboard = buildLeaderboard(participants)
  const awardRows = rowsOrEmpty(awardResult)
  const reportRows = rowsOrEmpty(reportResult)
  const recordRows = rowsOrEmpty(recordResult)
  const recoveryRows = rowsOrEmpty(recoveryResult)
  const dailyRecoveryRows = rowsOrEmpty(dailyRecoveryResult)

  const records = recordRows.map((row) => mapRecord(row as Record<string, unknown>))
  const dailyRecoveries = dailyRecoveryRows.map((row) =>
    mapDailyRecovery(row as Record<string, unknown>),
  )

  const priorFinishMemberIds = await loadPriorFinishMemberIds(
    supabase,
    leagueId,
    participants.map((row) => row.member_id),
  )

  const recommendations = recommendRunningLeagueAwards({
    leaderboard,
    participants,
    records,
    dailyRecoveries,
    priorFinishMemberIds,
  })
  const savedAwards = awardRows.map((row) => mapAward(row as Record<string, unknown>))
  const awardSlots = enrichAwardSlotsWithMemberNames(
    buildAwardSlots(recommendations, savedAwards),
    participants,
  )

  return {
    league: leagueRow ? mapLeague(leagueRow as Record<string, unknown>) : null,
    participants,
    leaderboard,
    awardSlots,
    savedAwards,
    reports: reportRows.map((row) => mapReport(row as Record<string, unknown>)),
    records,
    recoveryLogs: recoveryRows.map((row) => mapRecoveryLog(row as Record<string, unknown>)),
    dailyRecoveries,
    tableReady: true,
  }
}

export async function createRunningLeague(input: {
  title: string
  description?: string
  starts_at: string
  ends_at: string
  status?: RunningLeagueStatus
  target_group?: RunningLeagueTargetGroup
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const user = await requireRole(['admin'])
  const title = input.title.trim()
  if (!title) return { ok: false, error: '리그 이름을 입력해주세요.' }
  if (!input.starts_at || !input.ends_at) {
    return { ok: false, error: '시작일과 종료일을 입력해주세요.' }
  }

  const supabase = await leagueClient()
  const { data, error } = await supabase
    .from('running_leagues')
    .insert({
      title,
      description: input.description?.trim() ?? '',
      starts_at: input.starts_at,
      ends_at: input.ends_at,
      status: input.status ?? 'draft',
      target_group: input.target_group ?? 'all',
      created_by: user.id,
    })
    .select('id')
    .single()

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, error: 'DB 테이블이 없습니다. add-running-league-tables.sql을 실행해주세요.' }
    }
    return { ok: false, error: error.message }
  }

  revalidateRunningLeaguePaths()
  return { ok: true, id: String(data.id) }
}

export async function getRunningLeagueById(leagueId: string): Promise<RunningLeague | null> {
  await requireRole(['admin'])
  const supabase = await leagueClient()
  const { data, error } = await runRunningLeagueSelectQuery((select) =>
    supabase.from('running_leagues').select(select).eq('id', leagueId).maybeSingle(),
  )
  if (error || !data) return null
  return mapLeague(data as Record<string, unknown>)
}

export async function updateRunningLeague(
  leagueId: string,
  input: {
    title?: string
    description?: string
    starts_at?: string
    ends_at?: string
    status?: RunningLeagueStatus
    target_group?: RunningLeagueTargetGroup
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (input.title != null) patch.title = input.title.trim()
  if (input.description != null) patch.description = input.description.trim()
  if (input.starts_at != null) patch.starts_at = input.starts_at
  if (input.ends_at != null) patch.ends_at = input.ends_at
  if (input.status != null) patch.status = input.status
  if (input.target_group != null) patch.target_group = input.target_group

  const supabase = await leagueClient()
  const { error } = await supabase.from('running_leagues').update(patch).eq('id', leagueId)
  if (error) return { ok: false, error: error.message }

  revalidateRunningLeaguePaths(leagueId)
  return { ok: true }
}

export async function updateRunningLeagueBeatRivalMember(
  leagueId: string,
  beatRivalMemberId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()
  const { error } = await supabase
    .from('running_leagues')
    .update({
      beat_rival_member_id: beatRivalMemberId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', leagueId)

  if (error) {
    if (error.message.includes('beat_rival_member_id')) {
      return {
        ok: false,
        error: 'beat_rival_member_id 컬럼이 없습니다. add-running-league-beat-rival.sql을 실행해주세요.',
      }
    }
    return { ok: false, error: error.message }
  }

  revalidateRunningLeaguePaths(leagueId)
  return { ok: true }
}

export async function deleteRunningLeague(
  leagueId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()
  const { error } = await supabase.from('running_leagues').delete().eq('id', leagueId)
  if (error) return { ok: false, error: error.message }

  revalidateRunningLeaguePaths()
  return { ok: true }
}

async function syncPrimaryGoalRow(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participant: {
    id: string
    league_id: string
    member_id: string
    goal_level?: string | null
    goal_type?: string | null
    personal_goal?: string | null
    goal_achievement_rate?: number | null
    goal_score?: number | null
  },
) {
  if (!participant.personal_goal?.trim() && !participant.goal_level && !participant.goal_type) {
    return
  }

  const { data: existing, error: existingError } = await supabase
    .from('running_league_goals')
    .select('id')
    .eq('participant_id', participant.id)
    .eq('is_primary', true)
    .maybeSingle()

  if (existingError?.code === '42P01') return

  const row = {
    participant_id: participant.id,
    league_id: participant.league_id,
    member_id: participant.member_id,
    goal_level: participant.goal_level ?? null,
    goal_type: participant.goal_type ?? null,
    personal_goal: participant.personal_goal?.trim() ?? '',
    achievement_rate: participant.goal_achievement_rate ?? null,
    goal_score: participant.goal_score ?? 0,
    is_primary: true,
    updated_at: new Date().toISOString(),
  }

  if (existing?.id) {
    await supabase.from('running_league_goals').update(row).eq('id', existing.id)
    return
  }

  await supabase.from('running_league_goals').insert(row)
}

export async function addRunningLeagueParticipant(input: {
  league_id: string
  member_id: string
  goal_level?: string
  goal_type?: RunningLeagueGoalType | ''
  personal_goal?: string
  goal_achievement_rate?: number
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  if (!input.member_id) return { ok: false, error: '회원을 선택해주세요.' }

  const achievementRate = input.goal_achievement_rate ?? 0
  const goalScore = goalScoreFromAchievementRate(achievementRate)

  const supabase = await leagueClient()
  const { data: inserted, error } = await supabase
    .from('running_league_participants')
    .insert({
      league_id: input.league_id,
      member_id: input.member_id,
      goal_level: input.goal_level?.trim() || null,
      goal_type: input.goal_type || null,
      personal_goal: input.personal_goal?.trim() || null,
      goal_achievement_rate: achievementRate,
      goal_score: goalScore,
    })
    .select('id, league_id, member_id, goal_level, goal_type, personal_goal, goal_achievement_rate, goal_score')
    .single()

  if (error) {
    if (error.code === '23505') return { ok: false, error: '이미 참가 등록된 회원입니다.' }
    return { ok: false, error: error.message }
  }

  await syncPrimaryGoalRow(supabase, inserted)
  await syncParticipantTotalScore(supabase, String(inserted.id))
  revalidateRunningLeaguePaths(input.league_id)
  return { ok: true }
}

export async function updateRunningLeagueParticipant(
  participantId: string,
  input: {
    goal_level?: string | null
    goal_type?: RunningLeagueGoalType | '' | null
    personal_goal?: string | null
    goal_achievement_rate?: number | null
    attendance_score?: number
    goal_score?: number
    record_score?: number
    mileage_score?: number
    recovery_score?: number
    mileage_km?: number
    record_baseline?: string | null
    record_current?: string | null
    notes?: string
    coach_comment?: string
  },
): Promise<{ ok: true; totalScore: number } | { ok: false; error: string }> {
  await requireRole(['admin'])

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (input.goal_level !== undefined) patch.goal_level = input.goal_level?.trim() || null
  if (input.goal_type !== undefined) patch.goal_type = input.goal_type || null
  if (input.personal_goal !== undefined) patch.personal_goal = input.personal_goal?.trim() || null
  if (input.goal_achievement_rate !== undefined) {
    patch.goal_achievement_rate =
      input.goal_achievement_rate == null ? null : clampScore(input.goal_achievement_rate)
    patch.goal_score = goalScoreFromAchievementRate(input.goal_achievement_rate ?? 0)
  } else if (input.goal_score !== undefined) {
    patch.goal_score = clampScore(input.goal_score)
  }
  if (input.attendance_score !== undefined) patch.attendance_score = clampScore(input.attendance_score)
  if (input.record_score !== undefined) patch.record_score = clampScore(input.record_score)
  if (input.recovery_score !== undefined) patch.recovery_score = clampScore(input.recovery_score)
  if (input.notes !== undefined) patch.notes = input.notes.trim()
  if (input.coach_comment !== undefined) patch.coach_comment = input.coach_comment.trim()
  if (input.record_baseline !== undefined) patch.record_baseline = input.record_baseline?.trim() || null
  if (input.record_current !== undefined) patch.record_current = input.record_current?.trim() || null

  if (input.mileage_km !== undefined) {
    const km = Math.max(0, Number(input.mileage_km) || 0)
    patch.mileage_km = km
    patch.mileage_score = mileageScoreFromKm(km)
  } else if (input.mileage_score !== undefined) {
    patch.mileage_score = clampScore(input.mileage_score)
  }

  const supabase = await leagueClient()
  const { data, error } = await supabase
    .from('running_league_participants')
    .update(patch)
    .eq('id', participantId)
    .select(
      'id, league_id, member_id, goal_level, goal_type, personal_goal, goal_achievement_rate, goal_score, attendance_score, record_score, mileage_score, recovery_score',
    )
    .single()

  if (error) return { ok: false, error: error.message }

  await syncPrimaryGoalRow(supabase, data)

  const totalScore = await syncParticipantTotalScore(supabase, participantId)

  revalidateRunningLeaguePaths(String(data.league_id))
  return { ok: true, totalScore }
}

export async function removeRunningLeagueParticipant(
  participantId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()
  const { error } = await supabase
    .from('running_league_participants')
    .delete()
    .eq('id', participantId)
  if (error) return { ok: false, error: error.message }

  revalidateRunningLeaguePaths()
  return { ok: true }
}

function countWeeksWithTwoPlus(dates: string[]): number {
  const weekMap = new Map<string, number>()
  for (const date of dates) {
    const d = new Date(`${date}T12:00:00`)
    const day = d.getDay()
    const mondayOffset = day === 0 ? -6 : 1 - day
    const monday = new Date(d)
    monday.setDate(d.getDate() + mondayOffset)
    const key = monday.toISOString().slice(0, 10)
    weekMap.set(key, (weekMap.get(key) ?? 0) + 1)
  }
  return [...weekMap.values()].filter((count) => count >= 2).length
}

export async function syncRunningLeagueAttendanceScore(
  participantId: string,
): Promise<{ ok: true; score: number } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()

  const { data: participant, error: participantError } = await supabase
    .from('running_league_participants')
    .select('id, member_id, league_id')
    .eq('id', participantId)
    .single()
  if (participantError || !participant) {
    return { ok: false, error: participantError?.message ?? '참가자를 찾을 수 없습니다.' }
  }

  const { data: league, error: leagueError } = await supabase
    .from('running_leagues')
    .select('starts_at, ends_at')
    .eq('id', participant.league_id)
    .single()
  if (leagueError || !league) {
    return { ok: false, error: leagueError?.message ?? '리그를 찾을 수 없습니다.' }
  }

  const { data: lessons, error: lessonsError } = await supabase
    .from('lessons')
    .select('lesson_date, attendance_status')
    .eq('member_id', participant.member_id)
    .gte('lesson_date', league.starts_at)
    .lte('lesson_date', league.ends_at)
    .in('attendance_status', ['present', 'makeup'])

  if (lessonsError) return { ok: false, error: lessonsError.message }

  const dates = (lessons ?? []).map((lesson) => String(lesson.lesson_date))
  const presentSessions = dates.length
  const weeksWithTwoPlus = countWeeksWithTwoPlus(dates)

  const { count: scheduledCount } = await supabase
    .from('lessons')
    .select('id', { count: 'exact', head: true })
    .eq('member_id', participant.member_id)
    .gte('lesson_date', league.starts_at)
    .lte('lesson_date', league.ends_at)
    .neq('attendance_status', 'cancelled')

  const perfectMonth =
    scheduledCount != null &&
    scheduledCount > 0 &&
    presentSessions >= scheduledCount

  const score = attendanceScoreFromLessonCounts({
    presentSessions,
    weeksWithTwoPlus,
    perfectMonth,
  })

  const { error: updateError } = await supabase
    .from('running_league_participants')
    .update({
      attendance_score: score,
      updated_at: new Date().toISOString(),
    })
    .eq('id', participantId)

  if (updateError) return { ok: false, error: updateError.message }

  await syncParticipantTotalScore(supabase, participantId)

  revalidateRunningLeaguePaths()
  return { ok: true, score }
}

export async function getMemberRunningLeagueView(): Promise<{
  league: RunningLeague | null
  participant: RunningLeagueParticipant | null
  records: RunningLeagueRecord[]
  dailyRecoveries: RunningLeagueDailyRecovery[]
  todayRecovery: RunningLeagueDailyRecovery | null
  memberAwards: RunningLeagueAward[]
  publishedReport: RunningLeagueReport | null
  attendanceCount: number
  myRank: number | null
  leaderboard: RunningLeagueRankRow[]
  mileageLogs: RunningLeagueMileageLog[]
  tableReady: boolean
}> {
  const member = await getRunningPortalMemberForCurrentUser()
  if (!member) {
    return {
      league: null,
      participant: null,
      records: [],
      dailyRecoveries: [],
      todayRecovery: null,
      memberAwards: [],
      publishedReport: null,
      attendanceCount: 0,
      myRank: null,
      leaderboard: [],
      mileageLogs: [],
      tableReady: true,
    }
  }
  return fetchMemberRunningLeagueView(member.id)
}

export async function getMemberRunningLeagueViewForStaff(memberId: string) {
  await assertStaffAdultRunningPortalAccess(memberId)
  return fetchMemberRunningLeagueView(memberId)
}

async function fetchMemberRunningLeagueView(memberId: string): Promise<{
  league: RunningLeague | null
  participant: RunningLeagueParticipant | null
  records: RunningLeagueRecord[]
  dailyRecoveries: RunningLeagueDailyRecovery[]
  todayRecovery: RunningLeagueDailyRecovery | null
  memberAwards: RunningLeagueAward[]
  publishedReport: RunningLeagueReport | null
  attendanceCount: number
  myRank: number | null
  leaderboard: RunningLeagueRankRow[]
  mileageLogs: RunningLeagueMileageLog[]
  tableReady: boolean
}> {
  const supabase = await createClient()

  let league: RunningLeague | null = null
  try {
    league = await resolveMemberLeague(supabase, memberId)
  } catch (error) {
    const code = (error as { code?: string })?.code
    if (code === '42P01') {
      return {
        league: null,
        participant: null,
        records: [],
        dailyRecoveries: [],
        todayRecovery: null,
        memberAwards: [],
        publishedReport: null,
        attendanceCount: 0,
        myRank: null,
        leaderboard: [],
        mileageLogs: [],
        tableReady: false,
      }
    }
    throw error
  }

  if (!league) {
    return {
      league: null,
      participant: null,
      records: [],
      dailyRecoveries: [],
      todayRecovery: null,
      memberAwards: [],
      publishedReport: null,
      attendanceCount: 0,
      myRank: null,
      leaderboard: [],
      mileageLogs: [],
      tableReady: true,
    }
  }

  const myRowResult = await runParticipantSelectQuery((select) =>
    supabase
      .from('running_league_participants')
      .select(select)
      .eq('league_id', league.id)
      .eq('member_id', memberId)
      .maybeSingle(),
  )

  let participant = myRowResult.data
    ? mapParticipant(myRowResult.data as Record<string, unknown>)
    : null

  // 성인 육상(러닝) 회원이면 코치 참가 등록 없이 자동 참가
  if (!participant && league.status === 'active') {
    const adultIds = await resolveAdultRunningMemberIds(supabase, [memberId])
    if (adultIds.has(memberId)) {
      const ensured = await ensureLeagueParticipantForMember(memberId, league.id)
      if (ensured.ok) {
        participant = ensured.participant
      } else {
        console.error(
          'fetchMemberRunningLeagueView.ensureLeagueParticipant',
          ensured.error,
        )
      }
    }
  }

  const allRowsResult = await runParticipantSelectQuery((select) =>
    supabase.from('running_league_participants').select(select).eq('league_id', league.id),
  )
  const allRows = allRowsResult.data

  const participants = (allRows ?? []).map((row) =>
    mapParticipant(row as Record<string, unknown>),
  )
  const adultMemberIds = await resolveAdultRunningMemberIds(
    supabase,
    participants.map((row) => row.member_id),
  )
  const adultParticipants = filterParticipantsForAdultRunningLeague(participants, adultMemberIds)
  const leaderboard = buildLeaderboard(adultParticipants)

  let records: RunningLeagueRecord[] = []
  let dailyRecoveries: RunningLeagueDailyRecovery[] = []
  let todayRecovery: RunningLeagueDailyRecovery | null = null
  let memberAwards: RunningLeagueAward[] = []
  let publishedReport: RunningLeagueReport | null = null
  let mileageLogs: RunningLeagueMileageLog[] = []
  let attendanceCount = 0
  const today = getKstDateKey()
  const myRankRow = participant
    ? leaderboard.find((row) => row.participantId === participant.id)
    : null

  if (participant) {
    const center = await getCenterSettingsCached()
    const { start, end } = portalRankingDateRange(center.adult_running_portal_ranking_cycle_start_date)
    const [
      { data: recordRows },
      { data: recoveryRows },
      { data: awardRows },
      { data: reportRow },
      { data: mileageRows, error: mileageError },
    ] = await Promise.all([
      supabase
        .from('running_league_records')
        .select(
          'id, league_id, participant_id, member_id, distance_event, record_phase, time_text, measured_at, created_at, updated_at',
        )
        .eq('participant_id', participant.id),
      supabase
        .from('running_league_daily_recovery')
        .select('*')
        .eq('participant_id', participant.id)
        .order('logged_at', { ascending: false }),
      supabase
        .from('running_league_awards')
        .select('*')
        .eq('league_id', league.id)
        .eq('member_id', participant.member_id)
        .eq('is_confirmed', true),
      supabase
        .from('running_league_reports')
        .select('*')
        .eq('participant_id', participant.id)
        .eq('is_published', true)
        .maybeSingle(),
      supabase
        .from('running_league_mileage_logs')
        .select(MILEAGE_LOG_SELECT)
        .eq('participant_id', participant.id)
        .gte('logged_at', start)
        .lte('logged_at', end)
        .order('logged_at', { ascending: false })
        .order('created_at', { ascending: false }),
    ])
    let mileageRowsResolved = mileageRows
    let mileageErrorResolved = mileageError
    if (mileageErrorResolved && isMissingShoeSchema(mileageErrorResolved)) {
      const fallback = await supabase
        .from('running_league_mileage_logs')
        .select(MILEAGE_LOG_SELECT_LEGACY)
        .eq('participant_id', participant.id)
        .gte('logged_at', start)
        .lte('logged_at', end)
        .order('logged_at', { ascending: false })
        .order('created_at', { ascending: false })
      mileageRowsResolved = fallback.data as typeof mileageRows
      mileageErrorResolved = fallback.error
    }
    if (mileageErrorResolved && isMissingTableError(mileageErrorResolved)) {
      return {
        league,
        participant,
        records: [],
        dailyRecoveries: [],
        todayRecovery: null,
        memberAwards: [],
        publishedReport: null,
        attendanceCount: 0,
        myRank: myRankRow?.rank ?? null,
        leaderboard,
        mileageLogs: [],
        tableReady: false,
      }
    }
    mileageLogs = (mileageRowsResolved ?? []).map((row) => mapMileageLog(row as Record<string, unknown>))
    const garminMileageLogs = await loadUnmatchedGarminMileageLogs(supabase, {
      memberIds: [participant.member_id],
      start,
      end,
      existingLogs: mileageLogs,
      leagueId: league.id,
      participantIdByMember: new Map([[participant.member_id, participant.id]]),
    })
    mileageLogs = [...mileageLogs, ...garminMileageLogs]
    records = (recordRows ?? []).map((row) => mapRecord(row as Record<string, unknown>))
    dailyRecoveries = (recoveryRows ?? []).map((row) =>
      mapDailyRecovery(row as Record<string, unknown>),
    )
    memberAwards = (awardRows ?? []).map((row) => mapAward(row as Record<string, unknown>))
    publishedReport = reportRow ? mapReport(reportRow as Record<string, unknown>) : null
    todayRecovery = dailyRecoveries.find((row) => row.logged_at === today) ?? null
    attendanceCount = await countMemberAttendanceInLeague(
      supabase,
      participant.member_id,
      league.starts_at,
      league.ends_at,
    )
  }

  return {
    league,
    participant,
    records,
    dailyRecoveries,
    todayRecovery,
    memberAwards,
    publishedReport,
    attendanceCount,
    myRank: myRankRow?.rank ?? null,
    leaderboard,
    mileageLogs,
    tableReady: true,
  }
}

export async function upsertRunningLeagueRecord(input: {
  participant_id: string
  league_id: string
  member_id: string
  distance_event: RunningLeagueDistanceEvent
  record_phase: RunningLeagueRecordPhase
  time_text: string
  measured_at?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const timeText = input.time_text.trim()
  if (!timeText) return { ok: false, error: '기록을 입력해주세요.' }
  const timeSeconds = parseRunningTimeToSeconds(timeText)

  const supabase = await leagueClient()
  const { error } = await supabase.from('running_league_records').upsert(
    {
      participant_id: input.participant_id,
      league_id: input.league_id,
      member_id: input.member_id,
      distance_event: input.distance_event,
      record_phase: input.record_phase,
      time_text: timeText,
      time_seconds: timeSeconds,
      measured_at: input.measured_at ?? getKstDateKey(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'participant_id,distance_event,record_phase' },
  )

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, error: '기록 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: error.message }
  }

  const baselineKey = input.record_phase === 'month_start' ? 'record_baseline' : 'record_current'
  const recordText = `${input.distance_event} ${timeText}`

  if (input.record_phase === 'month_start' || input.record_phase === 'month_end') {
    const { data: participant } = await supabase
      .from('running_league_participants')
      .select('record_baseline, record_current')
      .eq('id', input.participant_id)
      .single()

    const baseline =
      input.record_phase === 'month_start'
        ? recordText
        : (participant?.record_baseline as string | null)
    const current =
      input.record_phase === 'month_end'
        ? recordText
        : (participant?.record_current as string | null)

    const recordScore = recordImprovementScoreFromTimes(baseline, current)

    await supabase
      .from('running_league_participants')
      .update({
        [baselineKey]: recordText,
        record_score: recordScore,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.participant_id)

    await syncParticipantTotalScore(supabase, input.participant_id)
  }

  revalidateRunningLeaguePaths(input.league_id)
  return { ok: true }
}

export async function saveDailyRecovery(input: {
  participant_id: string
  league_id: string
  member_id: string
  form: DailyRecoveryFormState
  logged_at?: string
}): Promise<{ ok: true; recoveryScore: number } | { ok: false; error: string }> {
  if (!isDailyRecoveryComplete(input.form)) {
    return { ok: false, error: '모든 회복관리 항목을 선택해주세요.' }
  }

  const profile = await getDashboardProfile()
  const member = await getRunningPortalMemberForCurrentUser()
  const isAdmin = profile?.role === 'admin'

  if (!isAdmin) {
    if (!member || member.id !== input.member_id) {
      return { ok: false, error: '본인 회복관리만 기록할 수 있습니다.' }
    }
  }

  const loggedAt = input.logged_at ?? getKstDateKey()
  const entry = {
    condition: input.form.condition,
    pain: input.form.pain,
    stretching: input.form.stretching,
    intensity: input.form.intensity,
    coach_compliance: input.form.coach_compliance,
  }
  const points = dailyRecoveryPoints(entry)

  const supabase = await leagueClient()
  const { error } = await supabase.from('running_league_daily_recovery').upsert(
    {
      participant_id: input.participant_id,
      league_id: input.league_id,
      member_id: input.member_id,
      logged_at: loggedAt,
      condition: entry.condition,
      pain: entry.pain,
      stretching: entry.stretching,
      intensity: entry.intensity,
      coach_compliance: entry.coach_compliance,
      points,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'participant_id,logged_at' },
  )

  if (error) {
    if (isMissingTableError(error)) {
      return {
        ok: false,
        error: '회복관리 테이블이 없습니다. add-running-league-daily-recovery.sql을 실행해주세요.',
      }
    }
    return { ok: false, error: error.message }
  }

  const { data: allRows } = await supabase
    .from('running_league_daily_recovery')
    .select('points')
    .eq('participant_id', input.participant_id)

  const finalRecoveryScore = monthlyRecoveryScoreFromEntries(
    (allRows ?? []).map((row) => ({ points: Number(row.points ?? 0) })),
  )

  await supabase
    .from('running_league_participants')
    .update({
      recovery_score: finalRecoveryScore,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.participant_id)

  await syncParticipantTotalScore(supabase, input.participant_id)

  revalidateRunningLeaguePaths(input.league_id)
  return { ok: true, recoveryScore: finalRecoveryScore }
}

export async function saveParticipantRecoveryChecks(input: {
  participant_id: string
  league_id: string
  member_id: string
  checks: Array<{
    check_type: RunningLeagueRecoveryCheckType
    completed: boolean
    points: number
  }>
}): Promise<{ ok: true; recoveryScore: number } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()
  const today = getKstDateKey()

  const { error: deleteError } = await supabase
    .from('running_league_recovery_logs')
    .delete()
    .eq('participant_id', input.participant_id)
    .eq('logged_at', today)

  if (deleteError && !isMissingTableError(deleteError)) {
    return { ok: false, error: deleteError.message }
  }

  const insertRows = input.checks.map((check) => ({
    participant_id: input.participant_id,
    league_id: input.league_id,
    member_id: input.member_id,
    check_type: check.check_type,
    completed: check.completed,
    points: check.completed ? check.points : 0,
    logged_at: today,
  }))

  if (insertRows.length > 0) {
    const { error } = await supabase.from('running_league_recovery_logs').insert(insertRows)
    if (error && !isMissingTableError(error)) {
      return { ok: false, error: error.message }
    }
  }

  const { data: logs } = await supabase
    .from('running_league_recovery_logs')
    .select('points, completed')
    .eq('participant_id', input.participant_id)
    .eq('completed', true)

  const finalRecoveryScore = recoveryScoreFromChecks(
    (logs ?? []).map((row) => ({
      completed: Boolean(row.completed),
      points: Number(row.points ?? 0),
    })),
  )

  await supabase
    .from('running_league_participants')
    .update({
      recovery_score: finalRecoveryScore,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.participant_id)

  await syncParticipantTotalScore(supabase, input.participant_id)

  revalidateRunningLeaguePaths(input.league_id)
  return { ok: true, recoveryScore: finalRecoveryScore }
}

export async function saveRunningLeagueAwardSlots(input: {
  league_id: string
  slots: Array<{
    award_key: string
    award_name: string
    criteria: string
    participant_id: string
    member_id: string
    reason: string
    is_recommended?: boolean
    is_confirmed?: boolean
  }>
}): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()

  const rows = input.slots
    .filter((slot) => slot.participant_id && slot.member_id)
    .map((slot) => ({
      league_id: input.league_id,
      participant_id: slot.participant_id,
      member_id: slot.member_id,
      award_key: slot.award_key,
      award_name: slot.award_name,
      criteria: slot.criteria,
      reason: slot.reason,
      is_recommended: slot.is_recommended ?? false,
      is_confirmed: slot.is_confirmed ?? false,
      updated_at: new Date().toISOString(),
    }))

  if (rows.length === 0) return { ok: true, count: 0 }

  const awardKeys = [...new Set(rows.map((row) => row.award_key))]
  const { error: deleteError } = await supabase
    .from('running_league_awards')
    .delete()
    .eq('league_id', input.league_id)
    .in('award_key', awardKeys)

  if (deleteError && !isMissingTableError(deleteError)) {
    return { ok: false, error: deleteError.message }
  }

  const { error } = await supabase.from('running_league_awards').insert(rows)

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, error: '수상 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: error.message }
  }

  revalidateRunningLeaguePaths(input.league_id)
  return { ok: true, count: rows.length }
}

export async function confirmRunningLeagueAwards(
  leagueId: string,
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()

  const { data, error } = await supabase
    .from('running_league_awards')
    .update({
      is_confirmed: true,
      updated_at: new Date().toISOString(),
    })
    .eq('league_id', leagueId)
    .select('id')

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, error: '수상 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: error.message }
  }

  revalidateRunningLeaguePaths(leagueId)
  return { ok: true, count: data?.length ?? 0 }
}

/** @deprecated saveRunningLeagueAwardSlots 사용 */
export async function syncRunningLeagueAwards(
  leagueId: string,
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const detail = await getRunningLeagueDetail(leagueId)
  if (!detail.league) return { ok: false, error: '리그를 찾을 수 없습니다.' }

  return saveRunningLeagueAwardSlots({
    league_id: leagueId,
    slots: detail.awardSlots
      .filter((slot) => slot.participantId && slot.memberId)
      .map((slot) => ({
        award_key: slot.award_key,
        award_name: slot.award,
        criteria: slot.criteria,
        participant_id: slot.participantId,
        member_id: slot.memberId,
        reason: slot.reason,
        is_recommended: slot.is_recommended,
        is_confirmed: slot.is_confirmed,
      })),
  })
}

export async function generateRunningLeagueReport(
  participantId: string,
): Promise<{ ok: true; reportId: string } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()

  const { data: participant, error } = await runParticipantSelectQuery((select) =>
    supabase
      .from('running_league_participants')
      .select(select)
      .eq('id', participantId)
      .single(),
  )

  if (error || !participant) {
    return { ok: false, error: error?.message ?? '참가자를 찾을 수 없습니다.' }
  }

  const mapped = mapParticipant(participant as Record<string, unknown>)
  const detail = await getRunningLeagueDetail(mapped.league_id)
  const rankRow = detail.leaderboard.find((row) => row.participantId === participantId)
  const memberAwards = detail.savedAwards.filter(
    (award) => award.member_id === mapped.member_id && award.is_confirmed,
  )
  const recordInfo = buildMemberRecordAnalysis(mapped, detail.records)
  const recovery = summarizeRecoveryForMember(detail.dailyRecoveries, mapped.id)
  const attendanceCount = await countMemberAttendanceInLeague(
    supabase,
    mapped.member_id,
    detail.league?.starts_at ?? mapped.created_at.slice(0, 10),
    detail.league?.ends_at ?? mapped.updated_at.slice(0, 10),
  )
  const nextGoal = suggestNextGoal(
    mapped,
    recordInfo?.analysis ?? null,
    recordInfo?.distance ?? null,
  )
  const narrative = buildMemberReportNarrative({
    memberName: mapped.member?.name ?? '회원',
    leagueTitle: detail.league?.title ?? '러닝 리그',
    personalGoal: mapped.personal_goal,
    recordAnalysis: recordInfo?.analysis ?? null,
    recordDistance: recordInfo?.distance ?? null,
    attendanceCount,
    mileageKm: mapped.mileage_km,
    goalAchievementRate: mapped.goal_achievement_rate,
    recoverySummary: recovery.summary,
    coachComment: mapped.coach_comment || '',
    nextGoal,
  })

  const highlights = [
    mapped.personal_goal ? `개인 목표: ${mapped.personal_goal}` : null,
    `출석 ${attendanceCount}회`,
    mapped.mileage_km > 0 ? `누적 거리 ${mapped.mileage_km}km` : null,
    recordInfo?.analysis?.deltaLabel
      ? `가장 많이 향상된 기록: ${recordInfo.distance} ${recordInfo.analysis.deltaLabel}`
      : mapped.record_current
        ? `현재 기록 ${mapped.record_current}`
        : null,
    mapped.goal_achievement_rate != null ? `목표 달성률 ${mapped.goal_achievement_rate}%` : null,
    recovery.summary,
    `다음 달 추천 목표: ${nextGoal}`,
    ...memberAwards.map((award) => `🏅 ${award.award_name}: ${award.reason}`),
  ].filter(Boolean) as string[]

  const summary = narrative

  const { data: saved, error: saveError } = await supabase
    .from('running_league_reports')
    .upsert(
      {
        participant_id: participantId,
        league_id: mapped.league_id,
        member_id: mapped.member_id,
        rank: rankRow?.rank ?? null,
        total_score: mapped.total_score,
        summary,
        highlights,
        coach_comment: mapped.coach_comment || mapped.notes || '',
        is_published: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'participant_id' },
    )
    .select('id')
    .single()

  if (saveError) {
    if (isMissingTableError(saveError)) {
      return { ok: false, error: '리포트 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: saveError.message }
  }

  revalidateRunningLeaguePaths(mapped.league_id)
  return { ok: true, reportId: String(saved.id) }
}

export async function publishRunningLeagueReport(
  reportId: string,
  publish = true,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const supabase = await leagueClient()
  const { data, error } = await supabase
    .from('running_league_reports')
    .update({
      is_published: publish,
      published_at: publish ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', reportId)
    .select('league_id')
    .single()

  if (error) return { ok: false, error: error.message }
  revalidateRunningLeaguePaths(String(data.league_id))
  return { ok: true }
}

async function assertMemberOwnsParticipant(
  participantId: string,
  memberId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const profile = await getDashboardProfile()
  if (profile?.role === 'admin') return { ok: true }

  const member = await getRunningPortalMemberForCurrentUser()
  if (!member || member.id !== memberId) {
    return { ok: false, error: '본인 기록만 저장할 수 있습니다.' }
  }

  const supabase = await leagueClient()
  const { data, error } = await supabase
    .from('running_league_participants')
    .select('id, member_id')
    .eq('id', participantId)
    .maybeSingle()

  if (error || !data || data.member_id !== memberId) {
    return { ok: false, error: '참가 정보를 찾을 수 없습니다.' }
  }

  return { ok: true }
}

async function getPortalRankingDateRangeForSync(): Promise<{ start: string; end: string }> {
  const center = await getCenterSettingsCached()
  return portalRankingDateRange(center.adult_running_portal_ranking_cycle_start_date)
}

async function syncParticipantMileageFromLogs(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participantId: string,
): Promise<number> {
  const { start, end } = await getPortalRankingDateRangeForSync()
  const { data, error } = await supabase
    .from('running_league_mileage_logs')
    .select('member_id, distance_km, notes, image_hash, logged_at')
    .eq('participant_id', participantId)
    .gte('logged_at', start)
    .lte('logged_at', end)

  if (error) throw new Error(error.message)

  let memberId = String(data?.[0]?.member_id ?? '')
  if (!memberId) {
    const { data: participant } = await supabase
      .from('running_league_participants')
      .select('member_id')
      .eq('id', participantId)
      .maybeSingle()
    memberId = String(participant?.member_id ?? '')
  }
  const garminLogs = memberId
    ? await loadUnmatchedGarminMileageLogs(supabase, {
        memberIds: [memberId],
        start,
        end,
        existingLogs: data ?? [],
      })
    : []
  const mileageKm = sumMileageLogsKm([...(data ?? []), ...garminLogs])
  const mileageScore = mileageScoreFromKm(mileageKm)

  const { error: updateError } = await supabase
    .from('running_league_participants')
    .update({
      mileage_km: mileageKm,
      mileage_score: mileageScore,
      updated_at: new Date().toISOString(),
    })
    .eq('id', participantId)

  if (updateError) throw new Error(updateError.message)

  await syncParticipantTotalScore(supabase, participantId)
  return mileageKm
}

/** 관리자·강사 출석 수정 등 — 참가자 마일리지 재합산 */
export async function syncPortalParticipantMileage(
  participantId: string,
): Promise<number> {
  const supabase = await leagueClient()
  const mileageKm = await syncParticipantMileageFromLogs(supabase, participantId)
  revalidateMemberMileagePaths()
  return mileageKm
}

/** 신규 마일리지 로그 저장 — 월 합산 SELECT 없이 증분 반영 */
async function addParticipantMileageDelta(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participantId: string,
  previousKm: number,
  addedKm: number,
): Promise<number> {
  const mileageKm = Math.round((previousKm + addedKm) * 100) / 100
  const mileageScore = mileageScoreFromKm(mileageKm)

  const { error: updateError } = await supabase
    .from('running_league_participants')
    .update({
      mileage_km: mileageKm,
      mileage_score: mileageScore,
      updated_at: new Date().toISOString(),
    })
    .eq('id', participantId)

  if (updateError) throw new Error(updateError.message)

  await syncParticipantTotalScore(supabase, participantId)
  return mileageKm
}

async function assertStaffAdultRunningPortalAccess(memberId: string) {
  await requireMemberViewer()
  const linkedRole = await getMemberLinkedProfileRole(memberId)
  if (linkedRole !== 'adult_member') {
    throw new Error('성인회원으로 분류된 회원만 러닝 포털을 열 수 있습니다.')
  }
}

const EMPTY_MILEAGE_LEADERBOARD: MileageDistanceLeaderboard = { ranked: [], unranked: [] }

const EMPTY_PB_LEADERBOARD: PbDistanceLeaderboard = { ranked: [], unranked: [] }

const EMPTY_SCORE_LEADERBOARD: RunningLeagueRankRow[] = []

function emptyMemberRunningLeagueHome(
  overrides: Partial<MemberRunningLeagueHome> = {},
): MemberRunningLeagueHome {
  return {
    league: null,
    participant: null,
    pbRecords: [],
    mileageLogs: [],
    pb5kLeaderboard: EMPTY_PB_LEADERBOARD,
    pb10kLeaderboard: EMPTY_PB_LEADERBOARD,
    pbHalfLeaderboard: EMPTY_PB_LEADERBOARD,
    pbFullLeaderboard: EMPTY_PB_LEADERBOARD,
    mileageLeaderboard: EMPTY_MILEAGE_LEADERBOARD,
    scoreLeaderboard: EMPTY_SCORE_LEADERBOARD,
    rankingBundle: null,
    tableReady: true,
    rankingsError: null,
    ...overrides,
  }
}

const RANKINGS_LOAD_ERROR = '데이터를 불러오지 못했습니다. 다시 시도해주세요.'

function emptyRankingsFromCache(): CenterPortalRankingsSnapshot {
  return {
    pb5kLeaderboard: EMPTY_PB_LEADERBOARD,
    pb10kLeaderboard: EMPTY_PB_LEADERBOARD,
    pbHalfLeaderboard: EMPTY_PB_LEADERBOARD,
    pbFullLeaderboard: EMPTY_PB_LEADERBOARD,
    mileageLeaderboard: EMPTY_MILEAGE_LEADERBOARD,
    scoreLeaderboard: EMPTY_SCORE_LEADERBOARD,
    rankingBundle: null,
    rankingsError: null,
    tableReady: true,
  }
}

async function fetchMemberRunningLeagueHome(
  memberId: string | null,
  options?: { rankingsOnly?: boolean },
): Promise<MemberRunningLeagueHome> {
  const rankingsOnly = options?.rankingsOnly === true
  const supabase = await createClient()
  const center = await getCenterSettingsCached()
  const { start, end } = portalRankingDateRange(center.adult_running_portal_ranking_cycle_start_date)

  let league: RunningLeague | null = null
  try {
    league = await ensureCenterPortalRankingLeague()
  } catch (error) {
    const code = (error as { code?: string })?.code
    if (code === '42P01') {
      return emptyMemberRunningLeagueHome({ tableReady: false })
    }
    console.error('fetchMemberRunningLeagueHome.ensureCenterPortalRankingLeague', error)
    return emptyMemberRunningLeagueHome({ rankingsError: RANKINGS_LOAD_ERROR })
  }

  const enrollmentPromise =
    league && memberId && !rankingsOnly
      ? ensurePortalParticipantForMember(memberId)
      : Promise.resolve(null)

  const rankingsPromise = league
    ? getCachedCenterPortalLeagueRankings(league.id)
    : Promise.resolve(null)

  const [enrollmentResult, rankingsSnapshot] = await Promise.all([
    enrollmentPromise,
    rankingsPromise,
  ])

  let participant: RunningLeagueParticipant | null = null
  if (enrollmentResult?.ok) {
    participant = enrollmentResult.participant
  } else if (enrollmentResult && !enrollmentResult.ok) {
    console.error('fetchMemberRunningLeagueHome.ensurePortalParticipant', enrollmentResult.error)
  }

  const rankings = rankingsSnapshot ?? emptyRankingsFromCache()

  if (!participant || rankingsOnly) {
    return emptyMemberRunningLeagueHome({
      league,
      pb5kLeaderboard: rankings.pb5kLeaderboard,
      pb10kLeaderboard: rankings.pb10kLeaderboard,
      pbHalfLeaderboard: rankings.pbHalfLeaderboard,
      pbFullLeaderboard: rankings.pbFullLeaderboard,
      mileageLeaderboard: rankings.mileageLeaderboard,
      scoreLeaderboard: rankings.scoreLeaderboard,
      rankingBundle: rankings.rankingBundle,
      rankingsError: rankings.rankingsError,
      tableReady: rankings.tableReady,
    })
  }

  let pbRecords: RunningLeagueRecord[] = []
  let mileageLogs: RunningLeagueMileageLog[] = []
  let tableReady = rankings.tableReady

  try {
    const [recordResult, mileageResult] = await Promise.all([
      supabase
        .from('running_league_records')
        .select(
          'id, league_id, participant_id, member_id, distance_event, record_phase, time_text, time_seconds, measured_at, notes, created_at, updated_at',
        )
        .eq('participant_id', participant.id)
        .in('record_phase', ['other', 'pb_history']),
      supabase
        .from('running_league_mileage_logs')
        .select(MILEAGE_LOG_SELECT)
        .eq('participant_id', participant.id)
        .gte('logged_at', start)
        .lte('logged_at', end)
        .order('logged_at', { ascending: false })
        .order('created_at', { ascending: false }),
    ])

    let mileageResultResolved = mileageResult
    if (mileageResult.error && isMissingShoeSchema(mileageResult.error)) {
      mileageResultResolved = (await supabase
        .from('running_league_mileage_logs')
        .select(MILEAGE_LOG_SELECT_LEGACY)
        .eq('participant_id', participant.id)
        .gte('logged_at', start)
        .lte('logged_at', end)
        .order('logged_at', { ascending: false })
        .order('created_at', { ascending: false })) as typeof mileageResult
    }

    const { data: recordRows, error } = recordResult
    const { data: mileageRows, error: mileageError } = mileageResultResolved

    if (error && isMissingTableError(error)) {
      tableReady = false
    } else if (error) {
      console.error('fetchMemberRunningLeagueHome.memberPbRecords', error)
    } else {
      pbRecords = (recordRows ?? []).map((row) => mapRecord(row as Record<string, unknown>))
    }

    if (mileageError && isMissingTableError(mileageError)) {
      tableReady = false
    } else if (mileageError) {
      console.error('fetchMemberRunningLeagueHome.memberMileageLogs', mileageError)
    } else {
      mileageLogs = (mileageRows ?? []).map((row) => mapMileageLog(row as Record<string, unknown>))
      const garminMileageLogs = await loadUnmatchedGarminMileageLogs(supabase, {
        memberIds: [participant.member_id],
        start,
        end,
        existingLogs: mileageLogs,
        leagueId: league?.id ?? '',
        participantIdByMember: new Map([[participant.member_id, participant.id]]),
      })
      mileageLogs = [...mileageLogs, ...garminMileageLogs]
    }
  } catch (error) {
    console.error('fetchMemberRunningLeagueHome.memberRecords', error)
  }

  return {
    league,
    participant,
    pbRecords,
    mileageLogs,
    pb5kLeaderboard: rankings.pb5kLeaderboard,
    pb10kLeaderboard: rankings.pb10kLeaderboard,
    pbHalfLeaderboard: rankings.pbHalfLeaderboard,
    pbFullLeaderboard: rankings.pbFullLeaderboard,
    mileageLeaderboard: rankings.mileageLeaderboard,
    scoreLeaderboard: rankings.scoreLeaderboard,
    rankingBundle: rankings.rankingBundle,
    tableReady,
    rankingsError: rankings.rankingsError,
  }
}

export async function getMemberRunningLeagueHomeForStaff(
  memberId: string,
): Promise<MemberRunningLeagueHome> {
  await assertStaffAdultRunningPortalAccess(memberId)
  return fetchMemberRunningLeagueHome(memberId)
}

/** 설정 화면 — 성인회원 포털 미리보기(랭킹·스케줄) */
export async function getAdultRunningPortalAdminPreview(): Promise<MemberRunningLeagueHome> {
  await requireRole(['admin'])
  return fetchMemberRunningLeagueHome(null, { rankingsOnly: true })
}

export async function getMemberRunningLeagueHome(
  memberId?: string | null,
): Promise<MemberRunningLeagueHome> {
  try {
    const resolvedMemberId =
      memberId ?? (await getRunningPortalMemberForCurrentUser())?.id ?? null
    if (!resolvedMemberId) {
      return emptyMemberRunningLeagueHome()
    }
    return await fetchMemberRunningLeagueHome(resolvedMemberId)
  } catch (error) {
    console.error('getMemberRunningLeagueHome', error)
    return emptyMemberRunningLeagueHome({ rankingsError: RANKINGS_LOAD_ERROR })
  }
}

async function resolveActingMemberId(
  forMemberId?: string | null,
): Promise<{ ok: true; memberId: string } | { ok: false; error: string }> {
  const targetId = forMemberId?.trim() || null
  if (targetId) {
    const user = await getCurrentUser()
    const role = String(user?.role ?? '')
    if (!user || (role !== 'admin' && role !== 'instructor' && role !== 'coach')) {
      return {
        ok: false,
        error: '관리자 또는 강사만 다른 회원 기록을 수정할 수 있습니다.',
      }
    }
    return { ok: true, memberId: targetId }
  }

  const member = await getRunningPortalMemberForCurrentUser()
  if (!member) return { ok: false, error: '로그인이 필요합니다.' }
  return { ok: true, memberId: member.id }
}

export async function saveMemberMileageLog(input: {
  distance_km: number
  logged_at?: string
  notes?: string
  source?: 'manual' | 'import' | 'lesson' | 'other' | 'garmin' | 'strava'
  duration?: string | null
  pace?: string | null
  heart_rate?: number | null
  max_heart_rate?: number | null
  calories?: number | null
  activity_time?: string | null
  activity_type?: string | null
  source_app?: string | null
  screenshot_url?: string | null
  image_hash?: string | null
  extraction_confidence?: number | null
  extraction_raw_json?: Record<string, unknown> | null
  verification_status?: 'pending' | 'confirmed' | 'manual' | 'rejected'
  skip_duplicate_check?: boolean
  /** 관리자·강사 — 다른 회원 기록 대리 저장 */
  forMemberId?: string | null
  /** undefined면 기본 러닝화, null이면 신발 미지정 */
  shoe_id?: string | null
}): Promise<
  | { ok: true; mileageKm: number }
  | { ok: false; error: string; duplicate?: boolean }
> {
  const resolved = await resolveActingMemberId(input.forMemberId)
  if (!resolved.ok) return resolved

  const ensured = await ensurePortalParticipantForMember(resolved.memberId)
  if (!ensured.ok) return ensured

  const distanceKm = Number(input.distance_km)
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return { ok: false, error: '거리(km)를 입력해주세요.' }
  }

  const loggedAt = input.logged_at ?? getKstDateKey()
  const supabase = await leagueClient()
  const participant = ensured.participant
  const roundedDistance = Math.round(distanceKm * 100) / 100

  if (!input.skip_duplicate_check) {
    let duplicateRow: { id: string } | null = null

    if (input.image_hash?.trim()) {
      const { data } = await supabase
        .from('running_league_mileage_logs')
        .select('id')
        .eq('member_id', participant.member_id)
        .eq('league_id', participant.league_id)
        .eq('image_hash', input.image_hash.trim())
        .limit(1)
        .maybeSingle()
      duplicateRow = data
    } else {
      let query = supabase
        .from('running_league_mileage_logs')
        .select('id')
        .eq('member_id', participant.member_id)
        .eq('league_id', participant.league_id)
        .eq('logged_at', loggedAt)
        .eq('distance_km', roundedDistance)

      if (input.duration?.trim()) {
        query = query.eq('duration', input.duration.trim())
      }

      const { data } = await query.limit(1).maybeSingle()
      duplicateRow = data
    }

    if (duplicateRow) {
      return {
        ok: false,
        duplicate: true,
        error: '이미 비슷한 러닝 기록이 있습니다. 그래도 저장할까요?',
      }
    }
  }

  const shoe = await resolveShoeIdForNewLog(
    supabase,
    participant.member_id,
    input.shoe_id,
    input.notes,
  )
  if (shoe.error) return { ok: false, error: shoe.error }

  const insertPayload: Record<string, unknown> = {
    participant_id: participant.id,
    league_id: participant.league_id,
    member_id: participant.member_id,
    distance_km: roundedDistance,
    logged_at: loggedAt,
    source: input.source ?? 'manual',
    notes: input.notes?.trim() ?? '',
    duration: input.duration?.trim() || null,
    pace: input.pace?.trim() || null,
    heart_rate: input.heart_rate ?? null,
    max_heart_rate: input.max_heart_rate ?? null,
    calories: input.calories ?? null,
    activity_time: input.activity_time?.trim() || null,
    activity_type: input.activity_type?.trim() || null,
    source_app: input.source_app?.trim() || null,
    screenshot_url: input.screenshot_url?.trim() || null,
    image_hash: input.image_hash?.trim() || null,
    extraction_confidence: input.extraction_confidence ?? null,
    extraction_raw_json: {
      ...(input.extraction_raw_json ?? {}),
      ...(input.activity_type ? { activity_type: input.activity_type } : {}),
      ...(input.max_heart_rate != null ? { max_heart_rate: input.max_heart_rate } : {}),
    },
    verification_status: input.verification_status ?? (input.source === 'import' ? 'confirmed' : 'manual'),
    updated_at: new Date().toISOString(),
  }
  if (shoe.schemaReady) insertPayload.shoe_id = shoe.shoeId

  let { error } = await supabase.from('running_league_mileage_logs').insert(insertPayload)
  if (error && isMissingShoeSchema(error)) {
    delete insertPayload.shoe_id
    const retry = await supabase.from('running_league_mileage_logs').insert(insertPayload)
    error = retry.error
  }
  if (error && /activity_type|max_heart_rate/i.test(error.message ?? '')) {
    delete insertPayload.activity_type
    delete insertPayload.max_heart_rate
    const retry = await supabase.from('running_league_mileage_logs').insert(insertPayload)
    error = retry.error
  }

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, error: '마일리지 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: error.message }
  }

  try {
    const isOfflineAttendance =
      (input.notes?.trim() ?? '') === OFFLINE_CLASS_ATTENDANCE_NOTE
    const mileageKm = isOfflineAttendance
      ? await syncParticipantMileageFromLogs(supabase, participant.id)
      : await addParticipantMileageDelta(
          supabase,
          participant.id,
          Number(participant.mileage_km ?? 0),
          roundedDistance,
        )
    revalidateMemberMileagePaths()
    await awardMemberBadgesQuietly(participant.member_id)
    return { ok: true, mileageKm }
  } catch (syncError) {
    return {
      ok: false,
      error: syncError instanceof Error ? syncError.message : '마일리지 합산에 실패했습니다.',
    }
  }
}

type MileageDuplicateRow = {
  id: string
  logged_at?: string | null
  participant_id?: string | null
  member_id?: string | null
}

/** 같은 가민 summary가 이미 있으면 새 행을 만들지 않고 logged_at만 보정한다. */
async function correctExistingGarminLoggedAt(input: {
  supabase: Awaited<ReturnType<typeof leagueClient>>
  row: MileageDuplicateRow
  loggedAt: string
  imageHash: string | null
  notes?: string
}): Promise<number | null> {
  const isGarmin =
    (input.imageHash ?? '').startsWith('garmin:') ||
    String(input.notes ?? '').startsWith('garmin:')
  if (!isGarmin) return null

  const current = String(input.row.logged_at ?? '').slice(0, 10)
  if (!current || current === input.loggedAt) return null

  const { error } = await input.supabase
    .from('running_league_mileage_logs')
    .update({
      logged_at: input.loggedAt,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.row.id)

  if (error) {
    console.error('[garmin] logged_at correction failed', error.message)
    return null
  }

  console.info('[garmin] logged_at corrected', {
    id: input.row.id,
    from: current,
    to: input.loggedAt,
  })

  const participantId = input.row.participant_id ? String(input.row.participant_id) : ''
  if (!participantId) return 0

  try {
    const mileageKm = await syncParticipantMileageFromLogs(input.supabase, participantId)
    revalidateMemberMileagePaths()
    if (input.row.member_id) {
      await awardMemberBadgesQuietly(String(input.row.member_id))
    }
    return mileageKm
  } catch (syncError) {
    console.error('[garmin] mileage resync after date correction failed', syncError)
    return 0
  }
}

/**
 * 서버 시스템(웹훅 등)에서 회원 세션 없이 마일리지 로그를 적재한다.
 * Service role + ensurePortalParticipantForMember 경로.
 */
export async function saveSystemMileageLog(input: {
  memberId: string
  distance_km: number
  logged_at: string
  notes?: string
  source?: 'manual' | 'import' | 'lesson' | 'other' | 'garmin' | 'strava'
  duration?: string | null
  pace?: string | null
  heart_rate?: number | null
  max_heart_rate?: number | null
  calories?: number | null
  activity_type?: string | null
  source_app?: string | null
  image_hash?: string | null
  external_activity_id?: string | null
  verification_status?: 'pending' | 'confirmed' | 'manual' | 'rejected'
  activity_time?: string | null
  extraction_raw_json?: Record<string, unknown> | null
}): Promise<
  | { ok: true; mileageKm: number }
  | { ok: false; error: string; duplicate?: boolean }
> {
  const memberId = input.memberId?.trim()
  if (!memberId) return { ok: false, error: 'memberId가 필요합니다.' }

  const ensured = await ensurePortalParticipantForMember(memberId)
  if (!ensured.ok) return ensured

  const distanceKm = Number(input.distance_km)
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return { ok: false, error: '거리(km)를 입력해주세요.' }
  }

  const loggedAt = input.logged_at.slice(0, 10)
  const supabase = await leagueClient()
  const participant = ensured.participant
  const roundedDistance = Math.round(distanceKm * 100) / 100
  const imageHash = input.image_hash?.trim() || null

  if (imageHash) {
    const { data: duplicateRow } = await supabase
      .from('running_league_mileage_logs')
      .select('id, logged_at, participant_id, member_id')
      .eq('member_id', participant.member_id)
      .eq('league_id', participant.league_id)
      .eq('image_hash', imageHash)
      .limit(1)
      .maybeSingle()
    if (duplicateRow) {
      const correctedKm = await correctExistingGarminLoggedAt({
        supabase,
        row: duplicateRow as MileageDuplicateRow,
        loggedAt,
        imageHash,
        notes: input.notes,
      })
      if (correctedKm != null) {
        return { ok: true, mileageKm: correctedKm }
      }
      return {
        ok: false,
        duplicate: true,
        error: '이미 반영된 기록입니다.',
      }
    }
  }

  const externalActivityId = input.external_activity_id?.trim() || null
  const source = input.source ?? 'import'
  if (externalActivityId) {
    const { data: externalDuplicate } = await supabase
      .from('running_league_mileage_logs')
      .select('id, logged_at, participant_id, member_id')
      .eq('source', source)
      .eq('external_activity_id', externalActivityId)
      .limit(1)
      .maybeSingle()
    if (externalDuplicate) {
      const correctedKm = await correctExistingGarminLoggedAt({
        supabase,
        row: externalDuplicate as MileageDuplicateRow,
        loggedAt,
        imageHash,
        notes: input.notes,
      })
      if (correctedKm != null) {
        return { ok: true, mileageKm: correctedKm }
      }
      return {
        ok: false,
        duplicate: true,
        error: '이미 반영된 기록입니다.',
      }
    }
  }

  const nearbyDuplicate = await findNearbyDuplicateMileage({
    supabase,
    memberId: participant.member_id,
    loggedAt,
    distanceKm: roundedDistance,
    activityTime: input.activity_time?.trim() || null,
  })
  if (nearbyDuplicate) {
    return {
      ok: false,
      duplicate: true,
      error: '같은 시간대의 비슷한 기록이 이미 있습니다.',
    }
  }

  const shoe = await resolveShoeIdForNewLog(
    supabase,
    participant.member_id,
    undefined,
    input.notes,
  )
  if (shoe.error) return { ok: false, error: shoe.error }

  const insertPayload: Record<string, unknown> = {
    participant_id: participant.id,
    league_id: participant.league_id,
    member_id: participant.member_id,
    distance_km: roundedDistance,
    logged_at: loggedAt,
    source,
    notes: input.notes?.trim() ?? '',
    duration: input.duration?.trim() || null,
    pace: input.pace?.trim() || null,
    heart_rate: input.heart_rate ?? null,
    max_heart_rate: input.max_heart_rate ?? null,
    calories: input.calories ?? null,
    activity_time: input.activity_time?.trim() || null,
    activity_type: input.activity_type?.trim() || null,
    source_app: input.source_app?.trim() || null,
    screenshot_url: null,
    image_hash: imageHash,
    external_activity_id: externalActivityId,
    extraction_confidence: null,
    extraction_raw_json: input.extraction_raw_json ?? null,
    verification_status: input.verification_status ?? 'confirmed',
    updated_at: new Date().toISOString(),
  }
  if (shoe.schemaReady) insertPayload.shoe_id = shoe.shoeId

  let { error } = await supabase.from('running_league_mileage_logs').insert(insertPayload)
  if (error && isMissingShoeSchema(error)) {
    delete insertPayload.shoe_id
    const retry = await supabase.from('running_league_mileage_logs').insert(insertPayload)
    error = retry.error
  }
  if (error && String(error.message ?? '').includes('external_activity_id')) {
    delete insertPayload.external_activity_id
    const retry = await supabase.from('running_league_mileage_logs').insert(insertPayload)
    error = retry.error
  }
  if (error && /activity_type|max_heart_rate/i.test(error.message ?? '')) {
    delete insertPayload.activity_type
    delete insertPayload.max_heart_rate
    const retry = await supabase.from('running_league_mileage_logs').insert(insertPayload)
    error = retry.error
  }

  if (error) {
    if (error.code === '23505') {
      return { ok: false, duplicate: true, error: '이미 반영된 기록입니다.' }
    }
    if (isMissingTableError(error)) {
      return {
        ok: false,
        error: '마일리지 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.',
      }
    }
    return { ok: false, error: error.message }
  }

  try {
    const mileageKm = await addParticipantMileageDelta(
      supabase,
      participant.id,
      Number(participant.mileage_km ?? 0),
      roundedDistance,
    )
    revalidateMemberMileagePaths()
    await awardMemberBadgesQuietly(participant.member_id)
    return { ok: true, mileageKm }
  } catch (syncError) {
    return {
      ok: false,
      error: syncError instanceof Error ? syncError.message : '마일리지 합산에 실패했습니다.',
    }
  }
}

export async function saveMemberMileageLogForm(
  formData: FormData,
): Promise<
  | { ok: true; mileageKm: number }
  | { ok: false; error: string; duplicate?: boolean }
> {
  const payloadRaw = formData.get('payload')
  if (typeof payloadRaw !== 'string' || !payloadRaw.trim()) {
    return { ok: false, error: '저장 데이터가 없습니다.' }
  }

  let payload: Parameters<typeof saveMemberMileageLog>[0]
  try {
    payload = JSON.parse(payloadRaw) as Parameters<typeof saveMemberMileageLog>[0]
  } catch {
    return { ok: false, error: '저장 데이터 형식이 올바르지 않습니다.' }
  }

  // OCR은 클라이언트에서 완료됨 — 저장 시 스크린샷 재업로드 생략(속도)
  return saveMemberMileageLog(payload)
}

async function assertMemberOwnsMileageLog(
  logId: string,
  memberId: string,
): Promise<
  | { ok: true; log: { id: string; participant_id: string; league_id: string } }
  | { ok: false; error: string }
> {
  const supabase = await leagueClient()
  const { data, error } = await supabase
    .from('running_league_mileage_logs')
    .select('id, participant_id, league_id, member_id')
    .eq('id', logId)
    .maybeSingle()

  if (error || !data || data.member_id !== memberId) {
    return { ok: false, error: '기록을 찾을 수 없습니다.' }
  }

  return {
    ok: true,
    log: {
      id: String(data.id),
      participant_id: String(data.participant_id),
      league_id: String(data.league_id),
    },
  }
}

export async function updateMemberMileageLog(
  logId: string,
  input: Omit<Parameters<typeof saveMemberMileageLog>[0], 'skip_duplicate_check'> & {
    skip_duplicate_check?: boolean
  },
): Promise<
  | { ok: true; mileageKm: number }
  | { ok: false; error: string; duplicate?: boolean }
> {
  const resolved = await resolveActingMemberId(input.forMemberId)
  if (!resolved.ok) return resolved

  const access = await assertMemberOwnsMileageLog(logId, resolved.memberId)
  if (!access.ok) return access

  const distanceKm = Number(input.distance_km)
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return { ok: false, error: '거리(km)를 입력해주세요.' }
  }

  const loggedAt = input.logged_at ?? getKstDateKey()
  const supabase = await leagueClient()

  if (!input.skip_duplicate_check) {
    let duplicateQuery = supabase
      .from('running_league_mileage_logs')
      .select('id')
      .eq('member_id', resolved.memberId)
      .eq('league_id', access.log.league_id)
      .eq('logged_at', loggedAt)
      .eq('distance_km', Math.round(distanceKm * 100) / 100)
      .neq('id', logId)

    if (input.duration?.trim()) {
      duplicateQuery = duplicateQuery.eq('duration', input.duration.trim())
    }

    const { data: duplicateRow } = await duplicateQuery.limit(1).maybeSingle()
    if (duplicateRow) {
      return {
        ok: false,
        duplicate: true,
        error: '이미 비슷한 러닝 기록이 있습니다. 그래도 저장할까요?',
      }
    }
  }

  const updatePayload: Record<string, unknown> = {
    distance_km: Math.round(distanceKm * 100) / 100,
    logged_at: loggedAt,
    notes: input.notes?.trim() ?? '',
    duration: input.duration?.trim() || null,
    pace: input.pace?.trim() || null,
    heart_rate: input.heart_rate ?? null,
    calories: input.calories ?? null,
    activity_time: input.activity_time?.trim() || null,
    source_app: input.source_app?.trim() || null,
    verification_status: input.verification_status ?? 'manual',
    updated_at: new Date().toISOString(),
  }

  if (input.shoe_id !== undefined) {
    const shoe = await resolveShoeIdForNewLog(
      supabase,
      resolved.memberId,
      input.shoe_id,
      input.notes,
    )
    if (shoe.error) return { ok: false, error: shoe.error }
    if (shoe.schemaReady) updatePayload.shoe_id = shoe.shoeId
  }

  let { error } = await supabase
    .from('running_league_mileage_logs')
    .update(updatePayload)
    .eq('id', logId)

  if (error && isMissingShoeSchema(error)) {
    delete updatePayload.shoe_id
    const retry = await supabase
      .from('running_league_mileage_logs')
      .update(updatePayload)
      .eq('id', logId)
    error = retry.error
  }

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, error: '마일리지 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: error.message }
  }

  try {
    const mileageKm = await syncParticipantMileageFromLogs(supabase, access.log.participant_id)
    revalidateMemberMileagePaths()
    await awardMemberBadgesQuietly(resolved.memberId)
    return { ok: true, mileageKm }
  } catch (syncError) {
    return {
      ok: false,
      error: syncError instanceof Error ? syncError.message : '마일리지 합산에 실패했습니다.',
    }
  }
}

export async function deleteMemberMileageLog(
  logId: string,
  options?: { forMemberId?: string | null },
): Promise<{ ok: true; mileageKm: number } | { ok: false; error: string }> {
  const resolved = await resolveActingMemberId(options?.forMemberId)
  if (!resolved.ok) return resolved

  const access = await assertMemberOwnsMileageLog(logId, resolved.memberId)
  if (!access.ok) return access

  const supabase = await leagueClient()
  const { error } = await supabase.from('running_league_mileage_logs').delete().eq('id', logId)

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, error: '마일리지 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: error.message }
  }

  try {
    const mileageKm = await syncParticipantMileageFromLogs(supabase, access.log.participant_id)
    revalidateMemberMileagePaths()
    return { ok: true, mileageKm }
  } catch (syncError) {
    return {
      ok: false,
      error: syncError instanceof Error ? syncError.message : '마일리지 합산에 실패했습니다.',
    }
  }
}

/** 성인 러닝 포털 — 마일리지·출석 기간 수동 초기화 (오늘부터 새 기간) */
export async function resetPortalRankingCycle(): Promise<
  | { ok: true; deletedCount: number; cycleStartDate: string; cycleLabel: string }
  | { ok: false; error: string }
> {
  await requireRole(['admin'])

  let league: Awaited<ReturnType<typeof ensureCenterPortalRankingLeague>> | null
  try {
    league = await ensureCenterPortalRankingLeague()
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : '성인 러닝 포털 리그를 불러오지 못했습니다.',
    }
  }

  if (!league) {
    return { ok: false, error: '성인 러닝 포털 리그를 찾을 수 없습니다.' }
  }

  const supabase = await leagueClient()
  const cycleStartDate = getKstDateKey()
  const cycleLabel = formatRankingCycleLabel(cycleStartDate, cycleStartDate)

  const { data: toDelete, error: selectError } = await supabase
    .from('running_league_mileage_logs')
    .select('id')
    .eq('league_id', league.id)
    .lt('logged_at', cycleStartDate)

  if (selectError) {
    if (isMissingTableError(selectError)) {
      return {
        ok: false,
        error: '마일리지 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.',
      }
    }
    return { ok: false, error: selectError.message }
  }

  const ids = (toDelete ?? []).map((row) => String(row.id))
  if (ids.length > 0) {
    const { error: deleteError } = await supabase
      .from('running_league_mileage_logs')
      .delete()
      .in('id', ids)

    if (deleteError) {
      return { ok: false, error: deleteError.message }
    }
  }

  const center = await getCenterSettingsCached()
  let settingsSupabase: Awaited<ReturnType<typeof leagueClient>>
  try {
    settingsSupabase = createServiceRoleClient()
  } catch {
    settingsSupabase = await leagueClient()
  }
  const { error: cycleUpdateError } = await settingsSupabase.from('center_settings').upsert({
    id: 'default',
    name: center.name,
    kakao_id: center.kakao_id,
    instagram_id: center.instagram_id,
    blog_url: center.blog_url,
    center_phone: center.center_phone ?? null,
    naver_place_url: center.naver_place_url ?? null,
    center_address: center.center_address ?? null,
    business_hours: center.business_hours ?? null,
    show_instructor_contact: center.show_instructor_contact ?? false,
    adult_running_portal_league_label: center.adult_running_portal_league_label,
    adult_running_portal_title: center.adult_running_portal_title,
    adult_running_portal_notice: center.adult_running_portal_notice,
    adult_running_portal_ranking_reference_date: center.adult_running_portal_ranking_reference_date,
    adult_running_portal_ranking_cycle_start_date: cycleStartDate,
    adult_running_portal_ranking_caption: center.adult_running_portal_ranking_caption,
    adult_running_portal_header_style: center.adult_running_portal_header_style,
    adult_running_portal_ranking_caption_style: center.adult_running_portal_ranking_caption_style,
    updated_at: new Date().toISOString(),
  })

  if (cycleUpdateError && cycleUpdateError.code !== '42703') {
    return { ok: false, error: cycleUpdateError.message }
  }

  const { data: participants, error: participantsError } = await supabase
    .from('running_league_participants')
    .select('id')
    .eq('league_id', league.id)

  if (participantsError) {
    return { ok: false, error: participantsError.message }
  }

  for (const participant of participants ?? []) {
    await syncParticipantMileageFromLogs(supabase, String(participant.id))
  }

  revalidateMemberMileagePaths()
  revalidateRunningLeaguePaths(league.id)
  updateTag('center-settings')
  revalidatePath('/dashboard/settings/adult-running-portal')
  revalidatePath('/dashboard/my')

  return { ok: true, deletedCount: ids.length, cycleStartDate, cycleLabel }
}

/** @deprecated resetPortalRankingCycle 사용 */
export async function resetPreviousMonthsMileageLogs(): Promise<
  | { ok: true; deletedCount: number; keptMonthLabel: string }
  | { ok: false; error: string }
> {
  const result = await resetPortalRankingCycle()
  if (!result.ok) return result
  return {
    ok: true,
    deletedCount: result.deletedCount,
    keptMonthLabel: result.cycleLabel,
  }
}

export async function updateMemberMileageLogForm(
  logId: string,
  formData: FormData,
): Promise<
  | { ok: true; mileageKm: number }
  | { ok: false; error: string; duplicate?: boolean }
> {
  const payloadRaw = formData.get('payload')
  if (typeof payloadRaw !== 'string' || !payloadRaw.trim()) {
    return { ok: false, error: '저장 데이터가 없습니다.' }
  }

  let payload: Parameters<typeof updateMemberMileageLog>[1]
  try {
    payload = JSON.parse(payloadRaw) as Parameters<typeof updateMemberMileageLog>[1]
  } catch {
    return { ok: false, error: '저장 데이터 형식이 올바르지 않습니다.' }
  }

  return updateMemberMileageLog(logId, payload)
}

async function fetchPortalPbRecordsForParticipant(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participantId: string,
): Promise<RunningLeagueRecord[]> {
  const { data, error } = await supabase
    .from('running_league_records')
    .select(
      'id, league_id, participant_id, member_id, distance_event, record_phase, time_text, time_seconds, measured_at, notes, created_at, updated_at',
    )
    .eq('participant_id', participantId)
    .in('record_phase', ['other', 'pb_history'])
    .order('measured_at', { ascending: false })
    .order('updated_at', { ascending: false })

  if (error) {
    console.error('fetchPortalPbRecordsForParticipant', error)
    return []
  }

  return (data ?? []).map((row) => mapRecord(row as Record<string, unknown>))
}

async function fetchPortalPbSnapshotsForParticipant(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participantId: string,
): Promise<PbSnapshotRow[] | null> {
  const { data, error } = await supabase
    .from('running_league_pb_snapshots')
    .select(
      'id, participant_id, league_id, member_id, distance_event, time_text, time_seconds, measured_at, created_at',
    )
    .eq('participant_id', participantId)
    .order('created_at', { ascending: false })

  if (error) {
    if (isMissingTableError(error)) return null
    console.error('fetchPortalPbSnapshotsForParticipant', error)
    return []
  }

  return (data ?? []).map((row) => mapPbSnapshotRow(row as Record<string, unknown>))
}

async function insertPortalPbSnapshot(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  input: {
    participant_id: string
    league_id: string
    member_id: string
    distance_event: RunningLeagueDistanceEvent
    time_text: string
    time_seconds: number | null
    measured_at: string
  },
): Promise<boolean> {
  const { error } = await supabase.from('running_league_pb_snapshots').insert({
    participant_id: input.participant_id,
    league_id: input.league_id,
    member_id: input.member_id,
    distance_event: input.distance_event,
    time_text: input.time_text,
    time_seconds: input.time_seconds,
    measured_at: input.measured_at,
  })

  if (error) {
    if (isMissingTableError(error)) return false
    console.error('insertPortalPbSnapshot', error)
    return false
  }

  return true
}

async function ensurePortalPbSnapshotBackfill(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participant: RunningLeagueParticipant,
  records: RunningLeagueRecord[],
  snapshots: PbSnapshotRow[],
) {
  const portalDistances: RunningLeagueDistanceEvent[] = ['10km', 'half', 'full']

  for (const distance of portalDistances) {
    const hasSnapshot = snapshots.some((row) => row.distance_event === distance)
    if (hasSnapshot) continue

    const other = records.find(
      (row) => row.distance_event === distance && row.record_phase === 'other' && row.time_text?.trim(),
    )
    if (!other?.time_text?.trim()) continue

    const inserted = await insertPortalPbSnapshot(supabase, {
      participant_id: participant.id,
      league_id: participant.league_id,
      member_id: participant.member_id,
      distance_event: distance,
      time_text: other.time_text.trim(),
      time_seconds: other.time_seconds,
      measured_at: other.measured_at,
    })
    if (inserted) {
      snapshots.push({
        id: other.id,
        participant_id: participant.id,
        league_id: participant.league_id,
        member_id: participant.member_id,
        distance_event: distance,
        time_text: other.time_text.trim(),
        time_seconds: other.time_seconds,
        measured_at: other.measured_at,
        created_at: other.updated_at ?? other.created_at,
      })
    }
  }
}

async function buildPortalPbRecordList(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participant: RunningLeagueParticipant,
  distance: RunningLeagueDistanceEvent,
): Promise<PortalPbRecordListItem[]> {
  const records = await fetchPortalPbRecordsForParticipant(supabase, participant.id)
  const expanded = expandPortalPbRecordsWithNotesHistory(records)
  const fromRecords = buildPortalPbRecordListForDistance(expanded, distance)
  const other =
    records.find(
      (row) =>
        row.distance_event === distance &&
        row.record_phase === 'other' &&
        row.time_text?.trim(),
    ) ?? null

  let fromSnapshots: PortalPbRecordListItem[] = []
  const snapshots = await fetchPortalPbSnapshotsForParticipant(supabase, participant.id)
  if (snapshots !== null) {
    const workingSnapshots = [...snapshots]
    if (workingSnapshots.length === 0) {
      await ensurePortalPbSnapshotBackfill(supabase, participant, records, workingSnapshots)
    }
    const fresh =
      workingSnapshots.length === 0
        ? await fetchPortalPbSnapshotsForParticipant(supabase, participant.id)
        : workingSnapshots
    if (fresh && fresh.length > 0) {
      fromSnapshots = pbSnapshotsToRecordList(fresh, distance, other)
    }
  }

  const current =
    other != null
      ? {
          id: other.id,
          distance_event: other.distance_event,
          measured_at: other.measured_at,
          time_text: other.time_text ?? '',
          competition_name: competitionNameFromPbNotes(other.notes),
        }
      : (fromRecords.find((item) => item.isCurrent) ?? fromRecords[0] ?? null)

  return mergePortalPbRecordLists([fromSnapshots, fromRecords], current)
}

async function buildPortalPbRecordListAll(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participant: RunningLeagueParticipant,
): Promise<PortalPbRecordListItem[]> {
  const lists = await Promise.all(
    ALL_PB_LIST_DISTANCES.map((distance) =>
      buildPortalPbRecordList(supabase, participant, distance),
    ),
  )
  return mergeAllDistancePbRecordLists(lists)
}

async function loadPortalPbBundle(
  supabase: Awaited<ReturnType<typeof leagueClient>>,
  participant: RunningLeagueParticipant,
) {
  const records = await fetchPortalPbRecordsForParticipant(supabase, participant.id)
  const snapshots = await fetchPortalPbSnapshotsForParticipant(supabase, participant.id)

  if (snapshots !== null) {
    if (snapshots.length === 0) {
      await ensurePortalPbSnapshotBackfill(supabase, participant, records, snapshots)
    }
    const fresh = await fetchPortalPbSnapshotsForParticipant(supabase, participant.id)
    if (fresh && fresh.length > 0) {
      return {
        pbRecords: pbSnapshotHistoryRecords(fresh, null).concat(
          records.filter((row) => row.record_phase === 'other'),
        ),
        snapshots: fresh,
      }
    }
  }

  return {
    pbRecords: expandPortalPbRecordsWithNotesHistory(records),
    snapshots: snapshots ?? [],
  }
}

/** PB 수정 창 — 종목별 기록 목록 */
export async function fetchMyPortalPbRecordList(input: {
  distance_event: RunningLeagueDistanceEvent
}): Promise<
  { ok: true; items: PortalPbRecordListItem[] } | { ok: false; error: string }
> {
  const member = await getRunningPortalMemberForCurrentUser()
  if (!member) return { ok: false, error: '로그인이 필요합니다.' }

  const ensured = await ensurePortalParticipantForMember(member.id)
  if (!ensured.ok) return ensured

  const supabase = await leagueClient()
  const items = await buildPortalPbRecordList(
    supabase,
    ensured.participant,
    input.distance_event,
  )
  return { ok: true, items }
}

/** PB 수정 창 — 전체 종목 기록 목록 */
export async function fetchMyPortalPbRecordListAll(): Promise<
  { ok: true; items: PortalPbRecordListItem[] } | { ok: false; error: string }
> {
  const member = await getRunningPortalMemberForCurrentUser()
  if (!member) return { ok: false, error: '로그인이 필요합니다.' }

  const ensured = await ensurePortalParticipantForMember(member.id)
  if (!ensured.ok) return ensured

  const supabase = await leagueClient()
  const items = await buildPortalPbRecordListAll(supabase, ensured.participant)
  return { ok: true, items }
}

/** 관리자·강사 — 특정 회원 마일리지·PB 기록 목록 */
export async function fetchStaffMemberRecords(memberId: string): Promise<
  | {
      ok: true
      memberName: string
      mileageLogs: RunningLeagueMileageLog[]
      pbRecords: PortalPbRecordListItem[]
    }
  | { ok: false; error: string }
> {
  const resolved = await resolveActingMemberId(memberId)
  if (!resolved.ok) return resolved

  const ensured = await ensurePortalParticipantForMember(resolved.memberId)
  if (!ensured.ok) return ensured

  const supabase = await leagueClient()
  const center = await getCenterSettingsCached()
  const { start, end } = portalRankingDateRange(
    center.adult_running_portal_ranking_cycle_start_date,
  )

  const [mileageResult, pbItems, memberResult] = await Promise.all([
    supabase
      .from('running_league_mileage_logs')
      .select('*')
      .eq('member_id', resolved.memberId)
      .gte('logged_at', start)
      .lte('logged_at', end)
      .order('logged_at', { ascending: false }),
    buildPortalPbRecordListAll(supabase, ensured.participant),
    supabase.from('members').select('name').eq('id', resolved.memberId).maybeSingle(),
  ])

  if (mileageResult.error) {
    return { ok: false, error: mileageResult.error.message }
  }

  const storedLogs = (mileageResult.data ?? []).map((row) =>
    mapMileageLog(row as Record<string, unknown>),
  )
  const garminLogs = await loadUnmatchedGarminMileageLogs(supabase, {
    memberIds: [resolved.memberId],
    start,
    end,
    existingLogs: storedLogs,
    participantIdByMember: new Map([[resolved.memberId, ensured.participant.id]]),
  })

  return {
    ok: true,
    memberName: memberResult.data?.name?.trim() || '회원',
    mileageLogs: [...storedLogs, ...garminLogs],
    pbRecords: pbItems,
  }
}

/** PB 수정 창 열 때 최신 등록·이력 기록 조회 */
export async function fetchMyPortalPbRecords(): Promise<
  { ok: true; pbRecords: RunningLeagueRecord[] } | { ok: false; error: string }
> {
  const member = await getRunningPortalMemberForCurrentUser()
  if (!member) return { ok: false, error: '로그인이 필요합니다.' }

  const ensured = await ensurePortalParticipantForMember(member.id)
  if (!ensured.ok) return ensured

  const supabase = await leagueClient()
  const bundle = await loadPortalPbBundle(supabase, ensured.participant)
  return { ok: true, pbRecords: bundle.pbRecords }
}

export async function saveMemberRunningPb(input: {
  distance_event: RunningLeagueDistanceEvent
  time_text: string
  measured_at?: string
  competition_name?: string | null
  editing_record_id?: string
  editing_is_current?: boolean
  forMemberId?: string | null
}): Promise<
  | { ok: true; pbRecords: RunningLeagueRecord[]; recordList: PortalPbRecordListItem[] }
  | { ok: false; error: string }
> {
  if (input.editing_record_id?.trim()) {
    return updateMemberRunningPbRecord({
      record_id: input.editing_record_id,
      distance_event: input.distance_event,
      time_text: input.time_text,
      measured_at: input.measured_at,
      competition_name: input.competition_name,
      is_current: input.editing_is_current === true,
      forMemberId: input.forMemberId,
    })
  }

  return insertMemberRunningPbRecord(input)
}

async function insertMemberRunningPbRecord(input: {
  distance_event: RunningLeagueDistanceEvent
  time_text: string
  measured_at?: string
  competition_name?: string | null
  forMemberId?: string | null
}): Promise<
  | { ok: true; pbRecords: RunningLeagueRecord[]; recordList: PortalPbRecordListItem[] }
  | { ok: false; error: string }
> {
  const resolved = await resolveActingMemberId(input.forMemberId)
  if (!resolved.ok) return resolved

  const ensured = await ensurePortalParticipantForMember(resolved.memberId)
  if (!ensured.ok) return ensured

  const timeText = input.time_text.trim()
  if (!timeText) return { ok: false, error: '기록을 입력해주세요.' }
  const timeSeconds = parseRunningTimeToSeconds(timeText)
  if (timeSeconds == null) return { ok: false, error: '기록 형식이 올바르지 않습니다. (예: 21:35)' }

  const participant = ensured.participant
  const measuredAt = input.measured_at ?? getKstDateKey()
  const competitionName = normalizePbCompetitionName(input.competition_name)
  const supabase = await leagueClient()

  const { data: currentRow, error: currentError } = await supabase
    .from('running_league_records')
    .select('id, time_text, time_seconds, measured_at, notes')
    .eq('participant_id', participant.id)
    .eq('distance_event', input.distance_event)
    .eq('record_phase', 'other')
    .maybeSingle()

  if (currentError && !isMissingTableError(currentError)) {
    return { ok: false, error: currentError.message }
  }

  const currentTimeSeconds = currentRow
    ? resolvePbTimeSeconds({
        time_seconds: currentRow.time_seconds,
        time_text: currentRow.time_text,
      })
    : null
  const normalizeMeasuredDate = (value: string) => value.slice(0, 10)
  const currentCompetition = currentRow
    ? competitionNameFromPbNotes(currentRow.notes)
    : ''
  const isSameAsCurrent =
    currentRow != null &&
    currentTimeSeconds === timeSeconds &&
    normalizeMeasuredDate(currentRow.measured_at) === normalizeMeasuredDate(measuredAt) &&
    currentCompetition === competitionName

  if (isSameAsCurrent) {
    const bundle = await loadPortalPbBundle(supabase, participant)
    const recordList = await buildPortalPbRecordList(
      supabase,
      participant,
      input.distance_event,
    )
    return { ok: true, pbRecords: bundle.pbRecords, recordList }
  }

  let notesHistory: PbPortalHistoryEntry[] = currentRow
    ? parsePbPortalNotes(currentRow.notes).history
    : []

  if (currentRow && !(
    currentTimeSeconds === timeSeconds &&
    normalizeMeasuredDate(currentRow.measured_at) === normalizeMeasuredDate(measuredAt)
  )) {
    const archiveEntry: PbPortalHistoryEntry = {
      time_text: currentRow.time_text ?? '',
      time_seconds: currentTimeSeconds,
      measured_at: currentRow.measured_at,
      archived_at: new Date().toISOString(),
      ...(currentCompetition ? { competition_name: currentCompetition } : {}),
    }
    const archiveKey = `${archiveEntry.measured_at}:${archiveEntry.time_text}`
    const alreadyInNotes = notesHistory.some(
      (entry) => `${entry.measured_at}:${entry.time_text}` === archiveKey,
    )
    if (!alreadyInNotes) {
      notesHistory = [...notesHistory, archiveEntry]
    }

    const { error: archiveError } = await supabase.from('running_league_records').insert({
      participant_id: participant.id,
      league_id: participant.league_id,
      member_id: participant.member_id,
      distance_event: input.distance_event,
      record_phase: 'pb_history',
      time_text: currentRow.time_text,
      time_seconds: currentTimeSeconds,
      measured_at: currentRow.measured_at,
      notes: serializePbPortalNotes('이전 PB', [], currentCompetition),
      updated_at: new Date().toISOString(),
    })

    if (archiveError) {
      if (isMissingTableError(archiveError)) {
        return {
          ok: false,
          error: '기록 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.',
        }
      }
      if (
        archiveError.code === '23514' ||
        archiveError.message.includes('record_phase')
      ) {
        // pb_history 미지원 DB — notes 이력으로 대체
        console.warn('saveMemberRunningPb.pb_history_archive_skipped', archiveError.message)
      } else if (
        archiveError.code === '23505' ||
        archiveError.message.includes('duplicate key')
      ) {
        console.warn('saveMemberRunningPb.pb_history_duplicate_skipped', archiveError.message)
      } else {
        return { ok: false, error: archiveError.message }
      }
    }
  }

  const recordPayload = {
    participant_id: participant.id,
    league_id: participant.league_id,
    member_id: participant.member_id,
    distance_event: input.distance_event,
    record_phase: 'other' as const,
    time_text: timeText,
    time_seconds: timeSeconds,
    measured_at: measuredAt,
    notes: serializePbPortalNotes('개인 PB', notesHistory, competitionName),
    updated_at: new Date().toISOString(),
  }

  const writeError = currentRow
    ? (
        await supabase
          .from('running_league_records')
          .update(recordPayload)
          .eq('id', currentRow.id)
          .eq('participant_id', participant.id)
          .eq('record_phase', 'other')
      ).error
    : (await supabase.from('running_league_records').insert(recordPayload)).error

  if (writeError) {
    if (isMissingTableError(writeError)) {
      return { ok: false, error: '기록 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: writeError.message }
  }

  const snapshotTable = await fetchPortalPbSnapshotsForParticipant(supabase, participant.id)
  if (snapshotTable !== null) {
    if (currentRow && !isSameAsCurrent) {
      const hasOldSnapshot = snapshotTable.some(
        (row) =>
          row.distance_event === input.distance_event &&
          row.time_text.trim() === (currentRow.time_text ?? '').trim() &&
          normalizeMeasuredDate(row.measured_at) === normalizeMeasuredDate(currentRow.measured_at),
      )
      if (!hasOldSnapshot && currentRow.time_text?.trim()) {
        await insertPortalPbSnapshot(supabase, {
          participant_id: participant.id,
          league_id: participant.league_id,
          member_id: participant.member_id,
          distance_event: input.distance_event,
          time_text: currentRow.time_text.trim(),
          time_seconds: currentTimeSeconds,
          measured_at: normalizeMeasuredDate(currentRow.measured_at),
        })
      }
    }

    const hasDistanceSnapshot = snapshotTable.some(
      (row) => row.distance_event === input.distance_event,
    )
    if (!isSameAsCurrent || !hasDistanceSnapshot) {
      await insertPortalPbSnapshot(supabase, {
        participant_id: participant.id,
        league_id: participant.league_id,
        member_id: participant.member_id,
        distance_event: input.distance_event,
        time_text: timeText,
        time_seconds: timeSeconds,
        measured_at: normalizeMeasuredDate(measuredAt),
      })
    }
  }

  revalidateMemberMileagePaths()
  await awardMemberBadgesQuietly(participant.member_id)
  const bundle = await loadPortalPbBundle(supabase, participant)
  const recordList = await buildPortalPbRecordList(
    supabase,
    participant,
    input.distance_event,
  )
  return { ok: true, pbRecords: bundle.pbRecords, recordList }
}

export async function updateMemberRunningPbRecord(input: {
  record_id: string
  distance_event: RunningLeagueDistanceEvent
  time_text: string
  measured_at?: string
  competition_name?: string | null
  is_current?: boolean
  forMemberId?: string | null
}): Promise<
  | { ok: true; pbRecords: RunningLeagueRecord[]; recordList: PortalPbRecordListItem[] }
  | { ok: false; error: string }
> {
  const resolved = await resolveActingMemberId(input.forMemberId)
  if (!resolved.ok) return resolved

  const ensured = await ensurePortalParticipantForMember(resolved.memberId)
  if (!ensured.ok) return ensured

  const timeText = input.time_text.trim()
  if (!timeText) return { ok: false, error: '기록을 입력해주세요.' }
  const timeSeconds = parseRunningTimeToSeconds(timeText)
  if (timeSeconds == null) {
    return { ok: false, error: '기록 형식이 올바르지 않습니다. (예: 21:35)' }
  }

  const participant = ensured.participant
  const measuredAt = input.measured_at?.trim().slice(0, 10) || getKstDateKey()
  const competitionName = normalizePbCompetitionName(input.competition_name)
  const supabase = await leagueClient()
  let updated = false

  const { data: snapshotRow, error: snapshotUpdateError } = await supabase
    .from('running_league_pb_snapshots')
    .update({
      time_text: timeText,
      time_seconds: timeSeconds,
      measured_at: measuredAt,
    })
    .eq('id', input.record_id)
    .eq('participant_id', participant.id)
    .select('id')
    .maybeSingle()

  if (snapshotUpdateError && !isMissingTableError(snapshotUpdateError)) {
    return { ok: false, error: snapshotUpdateError.message }
  }
  if (snapshotRow) {
    updated = true
  }

  const noteRef = parseNoteHistoryRecordId(input.record_id)
  if (!updated && noteRef) {
    const { data: otherRow, error: readError } = await supabase
      .from('running_league_records')
      .select('id, notes')
      .eq('participant_id', participant.id)
      .eq('distance_event', noteRef.distance)
      .eq('record_phase', 'other')
      .maybeSingle()

    if (readError) return { ok: false, error: readError.message }
    if (!otherRow) return { ok: false, error: '수정할 기록을 찾을 수 없습니다.' }

    const payload = parsePbPortalNotes(otherRow.notes)
    const nextHistory = payload.history.map((entry) => {
      if (entry.measured_at !== noteRef.measured_at || entry.time_text !== noteRef.time_text) {
        return entry
      }
      const next: PbPortalHistoryEntry = {
        time_text: timeText,
        time_seconds: timeSeconds,
        measured_at: measuredAt,
        archived_at: entry.archived_at,
      }
      if (competitionName) next.competition_name = competitionName
      return next
    })

    const { error: updateError } = await supabase
      .from('running_league_records')
      .update({
        notes: serializePbPortalNotes(
          payload.label,
          nextHistory,
          payload.competition_name,
        ),
        updated_at: new Date().toISOString(),
      })
      .eq('id', otherRow.id)
      .eq('participant_id', participant.id)
      .eq('record_phase', 'other')

    if (updateError) return { ok: false, error: updateError.message }
    updated = true
  }

  if (!updated) {
    const { data: historyRow, error: historyUpdateError } = await supabase
      .from('running_league_records')
      .update({
        time_text: timeText,
        time_seconds: timeSeconds,
        measured_at: measuredAt,
        notes: serializePbPortalNotes('이전 PB', [], competitionName),
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.record_id)
      .eq('participant_id', participant.id)
      .eq('record_phase', 'pb_history')
      .select('id')
      .maybeSingle()

    if (historyUpdateError) {
      if (isMissingTableError(historyUpdateError)) {
        return { ok: false, error: '기록 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
      }
      return { ok: false, error: historyUpdateError.message }
    }
    if (historyRow) {
      updated = true
    }
  }

  if (!updated) {
    const { data: existingOther, error: existingOtherError } = await supabase
      .from('running_league_records')
      .select('id, notes')
      .eq('id', input.record_id)
      .eq('participant_id', participant.id)
      .eq('record_phase', 'other')
      .maybeSingle()

    if (existingOtherError) {
      return { ok: false, error: existingOtherError.message }
    }

    if (existingOther) {
      const payload = parsePbPortalNotes(existingOther.notes)
      const { data: otherUpdated, error: otherUpdateError } = await supabase
        .from('running_league_records')
        .update({
          time_text: timeText,
          time_seconds: timeSeconds,
          measured_at: measuredAt,
          notes: serializePbPortalNotes(payload.label, payload.history, competitionName),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingOther.id)
        .eq('participant_id', participant.id)
        .eq('record_phase', 'other')
        .select('id')
        .maybeSingle()

      if (otherUpdateError) {
        return { ok: false, error: otherUpdateError.message }
      }
      if (otherUpdated) {
        updated = true
      }
    }
  }

  if (!updated) {
    return { ok: false, error: '수정할 기록을 찾을 수 없습니다.' }
  }

  if (input.is_current) {
    const { data: otherRow } = await supabase
      .from('running_league_records')
      .select('id, notes')
      .eq('participant_id', participant.id)
      .eq('distance_event', input.distance_event)
      .eq('record_phase', 'other')
      .maybeSingle()

    const history = otherRow ? parsePbPortalNotes(otherRow.notes).history : []
    const { error: syncOtherError } = await supabase
      .from('running_league_records')
      .update({
        time_text: timeText,
        time_seconds: timeSeconds,
        measured_at: measuredAt,
        notes: serializePbPortalNotes('개인 PB', history, competitionName),
        updated_at: new Date().toISOString(),
      })
      .eq('participant_id', participant.id)
      .eq('distance_event', input.distance_event)
      .eq('record_phase', 'other')

    if (syncOtherError && !isMissingTableError(syncOtherError)) {
      return { ok: false, error: syncOtherError.message }
    }
  }

  revalidateMemberMileagePaths()
  await awardMemberBadgesQuietly(participant.member_id)
  const bundle = await loadPortalPbBundle(supabase, participant)
  const recordList = await buildPortalPbRecordList(supabase, participant, input.distance_event)
  return { ok: true, pbRecords: bundle.pbRecords, recordList }
}

export async function deleteMemberRunningPbRecord(input: {
  record_id: string
  forMemberId?: string | null
}): Promise<
  | {
      ok: true
      pbRecords: RunningLeagueRecord[]
      recordList: PortalPbRecordListItem[]
    }
  | { ok: false; error: string }
> {
  const resolved = await resolveActingMemberId(input.forMemberId)
  if (!resolved.ok) return resolved

  const ensured = await ensurePortalParticipantForMember(resolved.memberId)
  if (!ensured.ok) return ensured

  const supabase = await leagueClient()
  let distanceForList: RunningLeagueDistanceEvent = '10km'
  let recordId = input.record_id.trim()
  let deleted = false

  const currentRef = parseCurrentPortalRecordId(recordId)
  if (currentRef) {
    const snapshots = await fetchPortalPbSnapshotsForParticipant(supabase, ensured.participant.id)
    const snapshotMatch = snapshots?.find(
      (row) =>
        row.distance_event === currentRef.distance_event &&
        row.measured_at.slice(0, 10) === currentRef.measured_at.slice(0, 10) &&
        row.time_text.trim() === currentRef.time_text.trim(),
    )
    if (snapshotMatch) {
      recordId = snapshotMatch.id
    } else {
      const { data: otherRow } = await supabase
        .from('running_league_records')
        .select('id')
        .eq('participant_id', ensured.participant.id)
        .eq('distance_event', currentRef.distance_event)
        .eq('record_phase', 'other')
        .eq('time_text', currentRef.time_text.trim())
        .eq('measured_at', currentRef.measured_at.slice(0, 10))
        .maybeSingle()
      if (otherRow?.id) {
        recordId = otherRow.id
      } else {
        return { ok: false, error: '삭제할 기록을 찾을 수 없습니다.' }
      }
    }
  }

  const { data: deletedSnapshot, error: snapshotDeleteError } = await supabase
    .from('running_league_pb_snapshots')
    .delete()
    .eq('id', recordId)
    .eq('participant_id', ensured.participant.id)
    .select('distance_event')
    .maybeSingle()

  if (!snapshotDeleteError && deletedSnapshot) {
    deleted = true
    distanceForList = deletedSnapshot.distance_event as RunningLeagueDistanceEvent
    const remaining = await fetchPortalPbSnapshotsForParticipant(supabase, ensured.participant.id)
    const latest = remaining?.find((row) => row.distance_event === distanceForList)
    if (latest) {
      await supabase
        .from('running_league_records')
        .update({
          time_text: latest.time_text,
          time_seconds: latest.time_seconds,
          measured_at: latest.measured_at,
          updated_at: new Date().toISOString(),
        })
        .eq('participant_id', ensured.participant.id)
        .eq('distance_event', distanceForList)
        .eq('record_phase', 'other')
    } else {
      const { error: clearOtherError } = await supabase
        .from('running_league_records')
        .delete()
        .eq('participant_id', ensured.participant.id)
        .eq('distance_event', distanceForList)
        .in('record_phase', ['other', 'pb_history'])

      if (clearOtherError && !isMissingTableError(clearOtherError)) {
        return { ok: false, error: clearOtherError.message }
      }
    }
  } else if (!snapshotDeleteError || isMissingTableError(snapshotDeleteError)) {
    const noteRef = parseNoteHistoryRecordId(recordId)

    if (noteRef) {
      distanceForList = noteRef.distance
      const { data: otherRow, error: readError } = await supabase
        .from('running_league_records')
        .select('id, notes')
        .eq('participant_id', ensured.participant.id)
        .eq('distance_event', noteRef.distance)
        .eq('record_phase', 'other')
        .maybeSingle()

      if (readError) {
        return { ok: false, error: readError.message }
      }
      if (!otherRow) {
        return { ok: false, error: '삭제할 기록을 찾을 수 없습니다.' }
      }

      const payload = parsePbPortalNotes(otherRow.notes)
      const nextHistory = payload.history.filter(
        (entry) =>
          !(
            entry.measured_at === noteRef.measured_at &&
            entry.time_text === noteRef.time_text
          ),
      )

      const { error: updateError } = await supabase
        .from('running_league_records')
        .update({
          notes: serializePbPortalNotes(payload.label, nextHistory),
          updated_at: new Date().toISOString(),
        })
        .eq('id', otherRow.id)
        .eq('participant_id', ensured.participant.id)
        .eq('record_phase', 'other')

      if (updateError) {
        return { ok: false, error: updateError.message }
      }
      deleted = true
    } else {
      const { data: otherRow, error: otherReadError } = await supabase
        .from('running_league_records')
        .select('id, distance_event, notes, time_text, time_seconds, measured_at')
        .eq('id', recordId)
        .eq('participant_id', ensured.participant.id)
        .eq('record_phase', 'other')
        .maybeSingle()

      if (otherReadError) {
        return { ok: false, error: otherReadError.message }
      }

      if (otherRow) {
        distanceForList = otherRow.distance_event as RunningLeagueDistanceEvent
        const { data: historyRows } = await supabase
          .from('running_league_records')
          .select('time_text, time_seconds, measured_at')
          .eq('participant_id', ensured.participant.id)
          .eq('distance_event', otherRow.distance_event)
          .eq('record_phase', 'pb_history')
          .order('measured_at', { ascending: false })
          .order('updated_at', { ascending: false })
          .limit(1)

        const notesPayload = parsePbPortalNotes(otherRow.notes)
        const notesCandidate = [...notesPayload.history].sort((a, b) =>
          b.measured_at.localeCompare(a.measured_at),
        )[0]
        const historyCandidate = historyRows?.[0]

        const promote =
          historyCandidate &&
          (!notesCandidate ||
            historyCandidate.measured_at.localeCompare(notesCandidate.measured_at) >= 0)
            ? {
                time_text: historyCandidate.time_text ?? '',
                time_seconds: historyCandidate.time_seconds,
                measured_at: historyCandidate.measured_at,
              }
            : notesCandidate
              ? {
                  time_text: notesCandidate.time_text,
                  time_seconds: notesCandidate.time_seconds,
                  measured_at: notesCandidate.measured_at,
                }
              : null

        if (promote) {
          const { error: promoteError } = await supabase
            .from('running_league_records')
            .update({
              time_text: promote.time_text,
              time_seconds: promote.time_seconds,
              measured_at: promote.measured_at,
              notes: serializePbPortalNotes(
                notesPayload.label,
                notesPayload.history.filter(
                  (entry) =>
                    !(
                      entry.measured_at === promote.measured_at &&
                      entry.time_text === promote.time_text
                    ),
                ),
              ),
              updated_at: new Date().toISOString(),
            })
            .eq('id', otherRow.id)
            .eq('participant_id', ensured.participant.id)
            .eq('record_phase', 'other')

          if (promoteError) {
            return { ok: false, error: promoteError.message }
          }
        } else {
          const { error: deleteOtherError } = await supabase
            .from('running_league_records')
            .delete()
            .eq('id', otherRow.id)
            .eq('participant_id', ensured.participant.id)
            .eq('record_phase', 'other')

          if (deleteOtherError) {
            return { ok: false, error: deleteOtherError.message }
          }
        }
        deleted = true
      } else {
        const { data: deletedHistory, error } = await supabase
          .from('running_league_records')
          .delete()
          .eq('id', recordId)
          .eq('participant_id', ensured.participant.id)
          .eq('record_phase', 'pb_history')
          .select('distance_event')
          .maybeSingle()

        if (error) {
          if (isMissingTableError(error)) {
            return { ok: false, error: '기록 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
          }
          return { ok: false, error: error.message }
        }
        if (deletedHistory?.distance_event) {
          deleted = true
          distanceForList = deletedHistory.distance_event as RunningLeagueDistanceEvent
        }
      }
    }
  } else {
    return { ok: false, error: snapshotDeleteError.message }
  }

  if (!deleted) {
    return { ok: false, error: '삭제할 기록을 찾을 수 없습니다.' }
  }

  revalidateMemberMileagePaths()
  const bundle = await loadPortalPbBundle(supabase, ensured.participant)
  const recordList = await buildPortalPbRecordList(
    supabase,
    ensured.participant,
    distanceForList,
  )
  return { ok: true, pbRecords: bundle.pbRecords, recordList }
}

export async function deleteMemberRunningPb(input: {
  distance_event: RunningLeagueDistanceEvent
}): Promise<
  | { ok: true; pbRecords: RunningLeagueRecord[]; recordList: PortalPbRecordListItem[] }
  | { ok: false; error: string }
> {
  const member = await getRunningPortalMemberForCurrentUser()
  if (!member) return { ok: false, error: '로그인이 필요합니다.' }

  const ensured = await ensurePortalParticipantForMember(member.id)
  if (!ensured.ok) return ensured

  const supabase = await leagueClient()
  await supabase
    .from('running_league_pb_snapshots')
    .delete()
    .eq('participant_id', ensured.participant.id)
    .eq('distance_event', input.distance_event)

  const { error } = await supabase
    .from('running_league_records')
    .delete()
    .eq('participant_id', ensured.participant.id)
    .eq('distance_event', input.distance_event)
    .eq('record_phase', 'other')

  if (error) {
    if (isMissingTableError(error)) {
      return { ok: false, error: '기록 테이블이 없습니다. expand-running-league-schema.sql을 실행해주세요.' }
    }
    return { ok: false, error: error.message }
  }

  revalidateMemberMileagePaths()
  const bundle = await loadPortalPbBundle(supabase, ensured.participant)
  const recordList = await buildPortalPbRecordList(
    supabase,
    ensured.participant,
    input.distance_event,
  )
  return { ok: true, pbRecords: bundle.pbRecords, recordList }
}

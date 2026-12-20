'use server'

import { revalidatePath } from 'next/cache'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { getMemberForCurrentUser, requireRole } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { searchMembersForPicker } from '@/lib/actions/members'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { getKstDateKey } from '@/lib/member-backup/kst-date'
import { OFFLINE_CLASS_ATTENDANCE_NOTE } from '@/lib/running-league/attendance-king'
import { formatRankingMemberName } from '@/lib/running-league/mask-member-name'
import { loadUnmatchedGarminMileageLogs } from '@/lib/garmin/mileage-merge'
import { ensureCenterPortalRankingLeague } from '@/lib/running-league/center-portal-ranking-league'
import {
  achievementPercent,
  formatDday,
  leadingTeam,
} from '@/lib/team-battle/score'
import type {
  TeamBattleBoard,
  TeamBattleContributor,
  TeamBattleSeason,
  TeamBattleSeasonInput,
  TeamBattleSideSummary,
  TeamBattleStatus,
} from '@/lib/team-battle/types'

function isMissingTable(error: { code?: string } | null) {
  return error?.code === '42P01' || error?.code === 'PGRST205'
}

function mapSeason(row: Record<string, unknown>): TeamBattleSeason {
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    start_date: String(row.start_date).slice(0, 10),
    end_date: String(row.end_date).slice(0, 10),
    status: (row.status as TeamBattleStatus) ?? 'upcoming',
    coach_team_name: String(row.coach_team_name || '코치팀'),
    member_team_name: String(row.member_team_name || '회원팀'),
    coach_target_km: Number(row.coach_target_km ?? 0),
    member_target_km: Number(row.member_target_km ?? 0),
    pledge_text: String(row.pledge_text ?? ''),
    winner_team: (row.winner_team as TeamBattleSeason['winner_team']) ?? null,
    created_at: String(row.created_at ?? ''),
  }
}

function emptySide(name: string, targetKm: number): TeamBattleSideSummary {
  return { name, distanceKm: 0, targetKm, percent: 0, top: [], all: [] }
}

function emptyBoard(ready: boolean): TeamBattleBoard {
  return {
    ready,
    today: getKstDateKey(),
    season: null,
    ddayLabel: '',
    coach: emptySide('코치팀', 400),
    member: emptySide('회원팀', 1200),
    leading: null,
    my: null,
    history: { coachWins: 0, memberWins: 0, draws: 0, seasons: [] },
    coachMemberIds: [],
  }
}

async function resolveViewerMemberId(): Promise<string | null> {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

async function loadMileageByMember(
  startDate: string,
  endDate: string,
): Promise<Map<string, number>> {
  const db = createServiceRoleClient()
  const league = await ensureCenterPortalRankingLeague().catch(() => null)
  const totals = new Map<string, number>()
  const existingLogs: Array<{
    member_id: string
    notes: string | null
    image_hash: string | null
  }> = []
  const pageSize = 1000
  let from = 0

  for (;;) {
    let query = db
      .from('running_league_mileage_logs')
      .select('member_id, distance_km, notes, image_hash')
      .gte('logged_at', startDate)
      .lte('logged_at', endDate)
      .range(from, from + pageSize - 1)

    if (league?.id) query = query.eq('league_id', league.id)

    const { data, error } = await query
    if (error) {
      console.error('[team-battle] mileage', error)
      break
    }
    const rows = data ?? []
    for (const row of rows) {
      existingLogs.push({
        member_id: String(row.member_id),
        notes: row.notes ? String(row.notes) : null,
        image_hash: row.image_hash ? String(row.image_hash) : null,
      })
      if ((row.notes ?? '').trim() === OFFLINE_CLASS_ATTENDANCE_NOTE) continue
      const km = Number(row.distance_km ?? 0)
      if (!Number.isFinite(km) || km <= 0) continue
      const memberId = String(row.member_id)
      totals.set(memberId, Math.round(((totals.get(memberId) ?? 0) + km) * 100) / 100)
    }
    if (rows.length < pageSize) break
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
      start: startDate,
      end: endDate,
      existingLogs,
      leagueId: league.id,
    })
    for (const row of garminLogs) {
      const km = Number(row.distance_km ?? 0)
      if (!Number.isFinite(km) || km <= 0) continue
      totals.set(row.member_id, Math.round(((totals.get(row.member_id) ?? 0) + km) * 100) / 100)
    }
  }

  return totals
}

async function loadMemberNames(memberIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  if (memberIds.length === 0) return names
  const db = createServiceRoleClient()
  const { data } = await db.from('members').select('id, name').in('id', memberIds)
  for (const row of data ?? []) {
    names.set(String(row.id), formatRankingMemberName(row.name as string | null))
  }
  return names
}

function rankContributors(
  memberIds: string[],
  totals: Map<string, number>,
  names: Map<string, string>,
): TeamBattleContributor[] {
  return memberIds
    .map((memberId) => ({
      memberId,
      name: names.get(memberId) ?? '회원',
      distanceKm: totals.get(memberId) ?? 0,
      rank: 0,
    }))
    .filter((row) => row.distanceKm > 0)
    .sort((a, b) => b.distanceKm - a.distanceKm || a.name.localeCompare(b.name, 'ko'))
    .map((row, index) => ({ ...row, rank: index + 1 }))
}

async function summarizeSeason(
  season: TeamBattleSeason,
  coachIds: Set<string>,
  viewerMemberId: string | null,
): Promise<{
  coach: TeamBattleSideSummary
  member: TeamBattleSideSummary
  leading: 'coach' | 'member' | 'draw'
  my: TeamBattleBoard['my']
}> {
  const totals = await loadMileageByMember(season.start_date, season.end_date)
  const coachMemberIds = new Set<string>([...coachIds])
  const memberMemberIds = new Set<string>()

  for (const memberId of totals.keys()) {
    if (coachIds.has(memberId)) coachMemberIds.add(memberId)
    else memberMemberIds.add(memberId)
  }
  for (const memberId of coachIds) coachMemberIds.add(memberId)

  const names = await loadMemberNames([...coachMemberIds, ...memberMemberIds])
  const coachAll = rankContributors([...coachMemberIds], totals, names)
  const memberAll = rankContributors([...memberMemberIds], totals, names)

  const coachKm = Math.round(
    [...coachMemberIds].reduce((sum, id) => sum + (totals.get(id) ?? 0), 0) * 100,
  ) / 100
  const memberKm = Math.round(
    [...memberMemberIds].reduce((sum, id) => sum + (totals.get(id) ?? 0), 0) * 100,
  ) / 100

  const coachPercent = achievementPercent(coachKm, season.coach_target_km)
  const memberPercent = achievementPercent(memberKm, season.member_target_km)

  let my: TeamBattleBoard['my'] = null
  if (viewerMemberId) {
    const side = coachIds.has(viewerMemberId) ? 'coach' : 'member'
    const list = side === 'coach' ? coachAll : memberAll
    const mine = list.find((row) => row.memberId === viewerMemberId)
    my = {
      side,
      distanceKm: totals.get(viewerMemberId) ?? 0,
      rank: mine?.rank ?? null,
    }
  }

  return {
    coach: {
      name: season.coach_team_name,
      distanceKm: coachKm,
      targetKm: season.coach_target_km,
      percent: coachPercent,
      top: coachAll.slice(0, 3),
      all: coachAll,
    },
    member: {
      name: season.member_team_name,
      distanceKm: memberKm,
      targetKm: season.member_target_km,
      percent: memberPercent,
      top: memberAll.slice(0, 3),
      all: memberAll,
    },
    leading: leadingTeam(coachPercent, memberPercent),
    my,
  }
}

export async function getTeamBattleBoard(): Promise<TeamBattleBoard> {
  const profile = await getDashboardProfile()
  if (!profile) return emptyBoard(false)

  try {
    const db = createServiceRoleClient()
    const { data, error } = await db
      .from('team_battle_seasons')
      .select('*')
      .order('start_date', { ascending: false })

    if (error) {
      if (isMissingTable(error)) return emptyBoard(false)
      console.error('[team-battle] seasons', error)
      return emptyBoard(false)
    }

    const seasons = (data ?? []).map((row) => mapSeason(row as Record<string, unknown>))
    const active =
      seasons.find((season) => season.status === 'active') ??
      seasons.find((season) => season.status === 'upcoming') ??
      null

    const viewerMemberId = await resolveViewerMemberId()
    const board = emptyBoard(true)

    const ended = seasons.filter((season) => season.status === 'ended').slice(0, 12)
    for (const season of ended) {
      const { data: coachRows } = await db
        .from('team_battle_coach_members')
        .select('member_id')
        .eq('season_id', season.id)
      const coachIds = new Set((coachRows ?? []).map((row) => String(row.member_id)))
      const summary = await summarizeSeason(season, coachIds, null)
      board.history.seasons.push({
        ...season,
        coachKm: summary.coach.distanceKm,
        memberKm: summary.member.distanceKm,
        coachPercent: summary.coach.percent,
        memberPercent: summary.member.percent,
      })
      if (season.winner_team === 'coach') board.history.coachWins += 1
      else if (season.winner_team === 'member') board.history.memberWins += 1
      else if (season.winner_team === 'draw') board.history.draws += 1
    }

    if (!active) return board

    const { data: coachRows } = await db
      .from('team_battle_coach_members')
      .select('member_id')
      .eq('season_id', active.id)
    const coachIds = new Set((coachRows ?? []).map((row) => String(row.member_id)))
    const summary = await summarizeSeason(active, coachIds, viewerMemberId)

    return {
      ...board,
      season: active,
      ddayLabel: formatDday(active.end_date, board.today, active.status),
      coach: summary.coach,
      member: summary.member,
      leading: summary.leading,
      my: summary.my,
      coachMemberIds: [...coachIds],
    }
  } catch (error) {
    console.error('[team-battle] getTeamBattleBoard', error)
    return emptyBoard(false)
  }
}

function revalidateTeamBattle() {
  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/running-portal')
  revalidatePath('/dashboard/running-portal/league')
}

export async function listTeamBattleSeasonsForAdmin(): Promise<TeamBattleSeason[]> {
  await requireRole(['admin'])
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('team_battle_seasons')
    .select('*')
    .order('start_date', { ascending: false })
  if (error) {
    if (isMissingTable(error)) return []
    throw new Error(error.message)
  }
  return (data ?? []).map((row) => mapSeason(row as Record<string, unknown>))
}

export async function saveTeamBattleSeason(
  input: TeamBattleSeasonInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const title = input.title.trim()
  if (!title) return { ok: false, error: '회차명을 입력해 주세요.' }
  if (!input.startDate || !input.endDate) return { ok: false, error: '기간을 입력해 주세요.' }
  if (input.endDate < input.startDate) return { ok: false, error: '종료일이 시작일보다 빠릅니다.' }
  if (!(input.coachTargetKm > 0) || !(input.memberTargetKm > 0)) {
    return { ok: false, error: '목표 거리는 0보다 커야 합니다.' }
  }

  const db = createServiceRoleClient()
  const row: Record<string, unknown> = {
    title,
    start_date: input.startDate,
    end_date: input.endDate,
    status: input.status,
    coach_team_name: input.coachTeamName.trim() || '코치팀',
    member_team_name: input.memberTeamName.trim() || '회원팀',
    coach_target_km: input.coachTargetKm,
    member_target_km: input.memberTargetKm,
    pledge_text: input.pledgeText.trim(),
    updated_at: new Date().toISOString(),
  }
  if (input.status !== 'ended') row.winner_team = null

  if (input.status === 'active') {
    let deactivate = db
      .from('team_battle_seasons')
      .update({ status: 'ended', updated_at: new Date().toISOString() })
      .eq('status', 'active')
    if (input.id) deactivate = deactivate.neq('id', input.id)
    await deactivate
  }

  if (input.id) {
    const { error } = await db.from('team_battle_seasons').update(row).eq('id', input.id)
    if (error) return { ok: false, error: error.message }
    if (input.status === 'ended') {
      const closed = await closeTeamBattleSeason(input.id)
      if (!closed.ok) return closed
    }
    revalidateTeamBattle()
    return { ok: true, id: input.id }
  }

  const { data, error } = await db.from('team_battle_seasons').insert(row).select('id').single()
  if (error || !data) return { ok: false, error: error?.message || '저장에 실패했습니다.' }
  if (input.status === 'ended') {
    const closed = await closeTeamBattleSeason(String(data.id))
    if (!closed.ok) return closed
  }
  revalidateTeamBattle()
  return { ok: true, id: String(data.id) }
}

export async function deleteTeamBattleSeason(
  seasonId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  if (!seasonId) return { ok: false, error: '회차를 찾을 수 없습니다.' }
  const db = createServiceRoleClient()
  const { error } = await db.from('team_battle_seasons').delete().eq('id', seasonId)
  if (error) return { ok: false, error: error.message }
  revalidateTeamBattle()
  return { ok: true }
}

export async function closeTeamBattleSeason(
  seasonId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const db = createServiceRoleClient()
  const { data, error } = await db.from('team_battle_seasons').select('*').eq('id', seasonId).maybeSingle()
  if (error || !data) return { ok: false, error: '회차를 찾을 수 없습니다.' }
  const season = mapSeason(data as Record<string, unknown>)
  const { data: coachRows } = await db
    .from('team_battle_coach_members')
    .select('member_id')
    .eq('season_id', seasonId)
  const coachIds = new Set((coachRows ?? []).map((row) => String(row.member_id)))
  const summary = await summarizeSeason(season, coachIds, null)
  const winner = summary.leading

  const { error: updateError } = await db
    .from('team_battle_seasons')
    .update({
      status: 'ended',
      winner_team: winner,
      updated_at: new Date().toISOString(),
    })
    .eq('id', seasonId)

  if (updateError) return { ok: false, error: updateError.message }
  revalidateTeamBattle()
  return { ok: true }
}

export async function setTeamBattleCoachMember(
  seasonId: string,
  memberId: string,
  included: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const db = createServiceRoleClient()
  if (included) {
    const { error } = await db.from('team_battle_coach_members').upsert(
      { season_id: seasonId, member_id: memberId },
      { onConflict: 'season_id,member_id' },
    )
    if (error) return { ok: false, error: error.message }
  } else {
    const { error } = await db
      .from('team_battle_coach_members')
      .delete()
      .eq('season_id', seasonId)
      .eq('member_id', memberId)
    if (error) return { ok: false, error: error.message }
  }
  revalidateTeamBattle()
  return { ok: true }
}

export async function listTeamBattleCoachMembers(
  seasonId: string,
): Promise<Array<{ memberId: string; name: string }>> {
  await requireRole(['admin'])
  const db = createServiceRoleClient()
  const { data } = await db
    .from('team_battle_coach_members')
    .select('member_id')
    .eq('season_id', seasonId)
  const ids = (data ?? []).map((row) => String(row.member_id))
  const names = await loadMemberNames(ids)
  return ids.map((memberId) => ({ memberId, name: names.get(memberId) ?? '회원' }))
}

export async function searchTeamBattleMembers(query: string) {
  await requireRole(['admin'])
  const rows = await searchMembersForPicker(query)
  return rows.map((row) => ({ memberId: row.id, name: row.name }))
}

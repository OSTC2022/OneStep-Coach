import 'server-only'

import { getKstDateKey } from '@/lib/date'
import {
  garminActivityDistanceMeters,
  garminActivityLocalDateKey,
  garminActivityStartUtcIso,
} from '@/lib/garmin/activity-parse'
import type { GarminWebhookActivity } from '@/lib/garmin/types'
import { createServiceRoleClient } from '@/lib/supabase/admin'

/**
 * 크루허브(CrewHub, crewhub-kr.vercel.app · 기존 osa-booster.vercel.app) 가민 브릿지 — 원스텝 가민 연동과 완전히 분리된
 * crew_* 테이블만 읽고 쓴다.
 *
 * 흐름
 *  · [가민 자동 연동] → /api/garmin/connect?mode=booster&bm=<crew_members.id>&bt=<link token>
 *    → 가민 OAuth 승인 → /api/garmin/callback 이 crew_garmin_connections 에 저장 후
 *      크루허브(/me?garmin=connected)로 복귀
 *  · 가민 활동 웹훅 → 같은 garmin_user_id 가 원스텝 garmin_connections 와
 *    crew_garmin_connections 양쪽에 있으면 각자의 룰로 동시에 업로드한다.
 *    (원스텝: 기존 applyGarminRunToMileage / 크루허브: 아래 applyGarminActivityToCrewBattle)
 *
 * ⚠️ 아래 룰 엔진(종목 분류·평가)은 크루허브 앱의 lib/rules.ts 와 같은 규칙을 미러링한다.
 *    한쪽을 고치면 다른 쪽도 함께 고칠 것.
 */

const CREW_ACTIVITY_CATEGORIES = [
  'OUTDOOR_RUN',
  'TREADMILL_RUN',
  'TRAIL_RUN',
  'TRACK_RUN',
] as const
type CrewActivityCategory = (typeof CREW_ACTIVITY_CATEGORIES)[number]

const CREW_CATEGORY_LABEL: Record<CrewActivityCategory, string> = {
  OUTDOOR_RUN: '야외 러닝',
  TREADMILL_RUN: '트레드밀',
  TRAIL_RUN: '트레일 러닝',
  TRACK_RUN: '트랙 러닝',
}

type CrewRuleConfig = {
  allowedTypes: string[]
  minDistanceKm: number
  dailyMaxKm: number
  weekendBonusMultiplier: number
}

type CrewEvaluation = {
  accepted: boolean
  creditedKm: number
  reason: string | null
  note: string
}

export type CrewMemberRow = {
  id: string
  crew_id: string
  name: string
  team_id: string | null
  garmin_link_token: string
}

export type CrewGarminConnectionRow = {
  id: string
  crew_id: string
  member_id: string
  garmin_user_id: string
  access_token: string
  refresh_token: string
  token_expires_at: string
  refresh_token_expires_at: string | null
  permissions: string[]
  connected_at: string
  updated_at: string
}

type CrewSeasonRow = {
  id: string
  name: string
  start_date: string
  end_date: string
  starts_at?: string | null
  ends_at?: string | null
  status?: string | null
  allowed_types: string[]
  min_distance_km: number | string
  daily_max_km: number | string
  weekend_bonus_multiplier: number | string
  is_active: boolean
}

// ─────────────────────────────────────────────────────────────
// 시즌 시작/종료 시각 — 시작 전(scheduled)·종료 후(ended)에는 가민 기록을 집계하지 않는다.
// (크루허브 앱 lib/season.ts 와 같은 규칙을 미러링)
// ─────────────────────────────────────────────────────────────
function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.slice(0, 10).split('-').map(Number)
  const shifted = new Date(Date.UTC(y, m - 1, d + days))
  const yyyy = shifted.getUTCFullYear()
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(shifted.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function kstDateKeyOf(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

function kstTimeKeyOf(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  const hour = get('hour') === '24' ? '00' : get('hour')
  return `${hour}:${get('minute')}:${get('second')}`
}

function crewSeasonWindow(season: CrewSeasonRow): { startsAt: Date; endsAt: Date } {
  const startIso =
    season.starts_at && !Number.isNaN(new Date(season.starts_at).getTime())
      ? season.starts_at
      : `${season.start_date}T00:00:00+09:00`
  const endIso =
    season.ends_at && !Number.isNaN(new Date(season.ends_at).getTime())
      ? season.ends_at
      : `${addDaysToDateKey(season.end_date, 1)}T00:00:00+09:00`
  const startsAt = new Date(startIso)
  let endsAt = new Date(endIso)
  if (endsAt.getTime() <= startsAt.getTime()) {
    endsAt = new Date(startsAt.getTime() + 86_400_000)
  }
  return { startsAt, endsAt }
}

function crewSeasonPhase(season: CrewSeasonRow, now: Date): 'scheduled' | 'active' | 'ended' {
  if (season.is_active === false) return 'ended'
  const { startsAt, endsAt } = crewSeasonWindow(season)
  const t = now.getTime()
  if (t < startsAt.getTime()) return 'scheduled'
  if (t >= endsAt.getTime()) return 'ended'
  return 'active'
}

function crewSeasonDateKeys(season: CrewSeasonRow): { startKey: string; endKey: string } {
  const { startsAt, endsAt } = crewSeasonWindow(season)
  const startKey = kstDateKeyOf(startsAt)
  const endDateKey = kstDateKeyOf(endsAt)
  const endKey = kstTimeKeyOf(endsAt) === '00:00:00' ? addDaysToDateKey(endDateKey, -1) : endDateKey
  return { startKey, endKey: endKey < startKey ? startKey : endKey }
}

type CrewSeasonEntryRow = {
  id: string
  season_id: string
  crew_id: string
  team_target_km: number | string
  allowed_types: string[] | null
  min_distance_km: number | string | null
  daily_max_km: number | string | null
  weekend_bonus_multiplier: number | string | null
}

export function isMissingCrewTable(error: { code?: string; message?: string } | null): boolean {
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    Boolean(error?.message?.includes('crew_'))
  )
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function isCrewCategory(value: unknown): value is CrewActivityCategory {
  return (
    typeof value === 'string' &&
    (CREW_ACTIVITY_CATEGORIES as readonly string[]).includes(value)
  )
}

function isWeekendDateKey(dateKey: string): boolean {
  const [y, m, d] = dateKey.slice(0, 10).split('-').map(Number)
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return wd === 0 || wd === 6
}

function normalizeToken(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
}

/** Garmin 활동 종목 → 크루허브 4개 분류 (크루허브 lib/rules.ts 미러) */
export function classifyCrewGarminActivity(
  activityType: string | null | undefined,
  activityName?: string | null,
): CrewActivityCategory | null {
  const raw = normalizeToken(activityType)
  const rawUpper = `${activityType ?? ''} ${activityName ?? ''}`.toUpperCase()

  if (raw) {
    if (/WHEELCHAIR|CYCLING|BIKE|SWIM|WALK|HIKING|YOGA|STRENGTH/.test(raw) && !raw.includes('RUN')) {
      return null
    }
    if (/TREADMILL|INDOOR|VIRTUAL/.test(raw)) return 'TREADMILL_RUN'
    if (/TRAIL/.test(raw)) return 'TRAIL_RUN'
    if (/TRACK/.test(raw)) return 'TRACK_RUN'
    if (
      raw === 'RUN' ||
      raw === 'RUNNING' ||
      /(^|_)RUN(NING)?($|_)/.test(raw) ||
      /ROAD_RUNNING|ULTRA_RUN|INTERVAL_RUNNING/.test(raw)
    ) {
      return 'OUTDOOR_RUN'
    }
  }

  if (/트레드밀|실내\s*러닝|TREADMILL|INDOOR/i.test(rawUpper)) return 'TREADMILL_RUN'
  if (/트레일|TRAIL/i.test(rawUpper)) return 'TRAIL_RUN'
  if (/트랙|TRACK\s*RUN/i.test(rawUpper)) return 'TRACK_RUN'
  if (
    /러닝|달리기|RUNNING|\bRUN\b/i.test(rawUpper) &&
    !/WALK|BIKE|CYCLE|SWIM|걷기|수영|사이클/i.test(rawUpper)
  ) {
    return 'OUTDOOR_RUN'
  }
  return null
}

function resolveCrewRules(season: CrewSeasonRow, entry: CrewSeasonEntryRow | null): CrewRuleConfig {
  const seasonAllowed = Array.isArray(season.allowed_types)
    ? season.allowed_types.filter(isCrewCategory)
    : [...CREW_ACTIVITY_CATEGORIES]
  const entryAllowed = Array.isArray(entry?.allowed_types)
    ? entry!.allowed_types.filter(isCrewCategory)
    : []
  return {
    allowedTypes: entryAllowed.length > 0 ? entryAllowed : seasonAllowed,
    minDistanceKm: Number(entry?.min_distance_km ?? season.min_distance_km ?? 1),
    dailyMaxKm: Number(entry?.daily_max_km ?? season.daily_max_km ?? 20),
    weekendBonusMultiplier: Number(
      entry?.weekend_bonus_multiplier ?? season.weekend_bonus_multiplier ?? 1,
    ),
  }
}

const DEFAULT_CREW_RULES: CrewRuleConfig = {
  allowedTypes: [...CREW_ACTIVITY_CATEGORIES],
  minDistanceKm: 1,
  dailyMaxKm: 20,
  weekendBonusMultiplier: 1.2,
}

function evaluateCrewRules(input: {
  category: CrewActivityCategory
  distanceKm: number
  dateKey: string
  rules: CrewRuleConfig
  creditedSoFarKm: number
}): CrewEvaluation {
  const { category, distanceKm, dateKey, rules } = input
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return { accepted: false, creditedKm: 0, reason: '거리 없음', note: '' }
  }
  if (!rules.allowedTypes.includes(category)) {
    return {
      accepted: false,
      creditedKm: 0,
      reason: `${CREW_CATEGORY_LABEL[category]} 미인정 종목`,
      note: '',
    }
  }
  if (distanceKm < rules.minDistanceKm) {
    return {
      accepted: false,
      creditedKm: 0,
      reason: `최소 거리(${rules.minDistanceKm}km) 미달`,
      note: '',
    }
  }

  const weekend = isWeekendDateKey(dateKey)
  const multiplier = weekend ? Math.max(1, rules.weekendBonusMultiplier) : 1
  const baseKm = round2(distanceKm * multiplier)
  const remaining = round2(Math.max(0, rules.dailyMaxKm - input.creditedSoFarKm))
  if (remaining <= 0) {
    return {
      accepted: false,
      creditedKm: 0,
      reason: `일일 인정 상한(${rules.dailyMaxKm}km) 도달`,
      note: '',
    }
  }
  const capped = baseKm > remaining
  const creditedKm = round2(Math.min(baseKm, remaining))
  const parts: string[] = []
  if (weekend && multiplier > 1) parts.push(`주말 ${multiplier}배 적용`)
  if (capped) parts.push(`일일 상한 ${rules.dailyMaxKm}km까지만 인정`)

  return { accepted: true, creditedKm, reason: null, note: parts.join(' · ') }
}

// ─────────────────────────────────────────────────────────────
// 크루허브 연결 조회/저장 (크루허브 앱의 /api/garmin/... 브릿지 용)
// ─────────────────────────────────────────────────────────────

/** [가민 자동 연동] 링크 검증 — crew_members.id + garmin_link_token 이 맞는지 */
export async function getCrewMemberForBoosterLink(
  memberId: string,
  linkToken: string,
): Promise<CrewMemberRow | null> {
  const id = memberId.trim()
  const token = linkToken.trim()
  if (!id || !token) return null
  try {
    const db = createServiceRoleClient()
    const { data, error } = await db
      .from('crew_members')
      .select('id, crew_id, name, team_id, garmin_link_token')
      .eq('id', id)
      .eq('garmin_link_token', token)
      .maybeSingle()
    if (error) {
      if (isMissingCrewTable(error)) return null
      console.error('[garmin] getCrewMemberForBoosterLink', error)
      return null
    }
    return (data as CrewMemberRow | null) ?? null
  } catch (error) {
    console.error('[garmin] getCrewMemberForBoosterLink failed', error)
    return null
  }
}

export async function getCrewMemberById(memberId: string): Promise<CrewMemberRow | null> {
  if (!memberId) return null
  try {
    const db = createServiceRoleClient()
    const { data, error } = await db
      .from('crew_members')
      .select('id, crew_id, name, team_id, garmin_link_token')
      .eq('id', memberId)
      .maybeSingle()
    if (error) {
      if (isMissingCrewTable(error)) return null
      return null
    }
    return (data as CrewMemberRow | null) ?? null
  } catch {
    return null
  }
}

export async function upsertCrewGarminConnection(input: {
  memberId: string
  crewId: string
  garminUserId: string
  accessToken: string
  refreshToken: string
  tokenExpiresAt: string
  refreshTokenExpiresAt: string | null
  permissions: string[]
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = createServiceRoleClient()
  const now = new Date().toISOString()
  const row = {
    crew_id: input.crewId,
    member_id: input.memberId,
    garmin_user_id: input.garminUserId,
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
    token_expires_at: input.tokenExpiresAt,
    refresh_token_expires_at: input.refreshTokenExpiresAt,
    permissions: input.permissions,
    updated_at: now,
  }

  const { error } = await db
    .from('crew_garmin_connections')
    .upsert(row, { onConflict: 'member_id' })

  if (error) {
    if (isMissingCrewTable(error)) {
      return { ok: false, error: 'crew_tables_missing' }
    }
    if (error.code === '23505') {
      // 같은 가민 계정이 다른 크루원에게 이미 연결된 경우
      return { ok: false, error: 'garmin_already_linked' }
    }
    console.error('[garmin] upsertCrewGarminConnection', error)
    return { ok: false, error: 'crew_connection_failed' }
  }
  return { ok: true }
}

/** 크루원 id(crew_members.id)로 크루허브 가민 연결 조회 — 과거 기록 백필(수동 동기화)용 */
export async function getCrewGarminConnectionByMemberId(
  memberId: string,
): Promise<CrewGarminConnectionRow | null> {
  const id = String(memberId ?? '').trim()
  if (!id) return null
  try {
    const db = createServiceRoleClient()
    const { data, error } = await db
      .from('crew_garmin_connections')
      .select('*')
      .eq('member_id', id)
      .maybeSingle()
    if (error) {
      if (isMissingCrewTable(error)) return null
      console.error('[garmin] getCrewGarminConnectionByMemberId', error)
      return null
    }
    return (data as CrewGarminConnectionRow | null) ?? null
  } catch (error) {
    console.error('[garmin] getCrewGarminConnectionByMemberId failed', error)
    return null
  }
}

/** 크루허브 가민 연결 토큰 갱신 저장 (백필 요청 전 access_token 만료 시) */
export async function updateCrewGarminConnectionTokens(
  memberId: string,
  input: {
    accessToken: string
    refreshToken: string
    tokenExpiresAt: string
    refreshTokenExpiresAt: string | null
  },
): Promise<void> {
  try {
    const db = createServiceRoleClient()
    const { error } = await db
      .from('crew_garmin_connections')
      .update({
        access_token: input.accessToken,
        refresh_token: input.refreshToken,
        token_expires_at: input.tokenExpiresAt,
        refresh_token_expires_at: input.refreshTokenExpiresAt,
        updated_at: new Date().toISOString(),
      })
      .eq('member_id', memberId)
    if (error && !isMissingCrewTable(error)) {
      console.error('[garmin] updateCrewGarminConnectionTokens', error)
    }
  } catch (error) {
    console.error('[garmin] updateCrewGarminConnectionTokens failed', error)
  }
}

async function getCrewGarminConnectionByGarminUserId(
  garminUserId: string,
): Promise<CrewGarminConnectionRow | null> {
  try {
    const db = createServiceRoleClient()
    const { data, error } = await db
      .from('crew_garmin_connections')
      .select('*')
      .eq('garmin_user_id', garminUserId)
      .maybeSingle()
    if (error) {
      if (isMissingCrewTable(error)) return null
      console.error('[garmin] getCrewGarminConnectionByGarminUserId', error)
      return null
    }
    return (data as CrewGarminConnectionRow | null) ?? null
  } catch (error) {
    console.error('[garmin] getCrewGarminConnectionByGarminUserId failed', error)
    return null
  }
}

export async function deleteCrewGarminConnectionByGarminUserId(
  garminUserId: string,
): Promise<void> {
  try {
    const db = createServiceRoleClient()
    const { error } = await db
      .from('crew_garmin_connections')
      .delete()
      .eq('garmin_user_id', garminUserId)
    if (error && !isMissingCrewTable(error)) {
      console.error('[garmin] deleteCrewGarminConnectionByGarminUserId', error)
    }
  } catch (error) {
    console.error('[garmin] deleteCrewGarminConnectionByGarminUserId failed', error)
  }
}

export async function updateCrewGarminPermissions(
  garminUserId: string,
  permissions: string[],
): Promise<void> {
  try {
    const db = createServiceRoleClient()
    const { error } = await db
      .from('crew_garmin_connections')
      .update({ permissions, updated_at: new Date().toISOString() })
      .eq('garmin_user_id', garminUserId)
    if (error && !isMissingCrewTable(error)) {
      console.error('[garmin] updateCrewGarminPermissions', error)
    }
  } catch (error) {
    console.error('[garmin] updateCrewGarminPermissions failed', error)
  }
}

/**
 * 지금(now) 활성(active) 구간에 있고, 활동 시각(activityAt)과 활동 날짜(dateKey)가
 * 시즌 기간 안에 들어오는 시즌만 돌려준다.
 *  · 아직 시작 전(scheduled) 이거나 종료 시각이 지난(ended) 시즌은 null.
 *  · 이 결과는 '대항전 시즌 점수(season_id)'에만 쓴다. 활동 로그 적재(개인 월간 마일리지·크루 마일리지)는
 *    시즌 상태와 무관하게 항상 한다.
 */
async function findActiveCrewSeasonForDate(
  dateKey: string,
  now: Date,
  activityAt: Date | null,
): Promise<CrewSeasonRow | null> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('crew_seasons')
    .select('*')
    .eq('is_active', true)
    .order('start_date', { ascending: false })
  if (error) {
    if (!isMissingCrewTable(error)) console.error('[garmin] findActiveCrewSeasonForDate', error)
    return null
  }
  const rows = (data as CrewSeasonRow[]) ?? []
  for (const season of rows) {
    if (crewSeasonPhase(season, now) !== 'active') continue
    const { startsAt, endsAt } = crewSeasonWindow(season)
    if (
      activityAt &&
      (activityAt.getTime() < startsAt.getTime() || activityAt.getTime() >= endsAt.getTime())
    ) {
      continue
    }
    const { startKey, endKey } = crewSeasonDateKeys(season)
    if (dateKey >= startKey && dateKey <= endKey) return season
  }
  return null
}

async function getCrewSeasonEntry(
  seasonId: string,
  crewId: string,
): Promise<CrewSeasonEntryRow | null> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('crew_season_entries')
    .select('*')
    .eq('season_id', seasonId)
    .eq('crew_id', crewId)
    .maybeSingle()
  if (error) {
    if (!isMissingCrewTable(error)) console.error('[garmin] getCrewSeasonEntry', error)
    return null
  }
  return (data as CrewSeasonEntryRow | null) ?? null
}

/**
 * 진행 중 시즌이 없거나 활동이 시즌 기간 밖일 때, 개인 월간 마일리지 적재에 쓸 룰.
 * 가장 최근 시즌(크루 오버라이드 포함)의 종목·최소 거리·일일 상한·주말 배수를 그대로 쓰고,
 * 시즌이 하나도 없으면 기본 룰(4개 러닝 종목 · 최소 1km · 일일 20km · 주말 1.2배)을 쓴다.
 */
async function getLatestCrewRules(member: { crew_id: string }): Promise<CrewRuleConfig> {
  try {
    const db = createServiceRoleClient()
    const { data, error } = await db
      .from('crew_seasons')
      .select('*')
      .order('start_date', { ascending: false })
      .limit(1)
    if (error) {
      if (!isMissingCrewTable(error)) console.error('[garmin] getLatestCrewRules', error)
      return DEFAULT_CREW_RULES
    }
    const season = ((data as CrewSeasonRow[] | null) ?? [])[0] ?? null
    if (!season) return DEFAULT_CREW_RULES
    const entry = await getCrewSeasonEntry(season.id, member.crew_id)
    return resolveCrewRules(season, entry)
  } catch (error) {
    console.error('[garmin] getLatestCrewRules failed', error)
    return DEFAULT_CREW_RULES
  }
}

export type CrewBattleFanoutResult = {
  /** garmin_user_id 가 크루허브에 연결된 크루원인지 */
  known: boolean
  /** crew_mileage_logs 에 실제로 적재됐는지 */
  applied: boolean
  creditedKm?: number
  skipped?: string
}

/**
 * 크루허브(CrewHub) 팬아웃 — 가민 웹훅 활동을 crew_mileage_logs 에 자동 업로드.
 * 원스텝 회원 테이블(members / mileage_logs)과는 아무것도 공유하지 않는다.
 */
export async function applyGarminActivityToCrewBattle(input: {
  garminUserId: string
  summaryId: string
  activity: GarminWebhookActivity
}): Promise<CrewBattleFanoutResult> {
  const connection = await getCrewGarminConnectionByGarminUserId(input.garminUserId)
  if (!connection) return { known: false, applied: false }

  const db = createServiceRoleClient()
  const { data: memberData, error: memberError } = await db
    .from('crew_members')
    .select('id, crew_id, name, team_id')
    .eq('id', connection.member_id)
    .maybeSingle()
  if (memberError || !memberData) {
    return { known: false, applied: false, skipped: 'member_not_found' }
  }
  const member = memberData as Pick<CrewMemberRow, 'id' | 'crew_id' | 'name' | 'team_id'>

  // 다중 크루(최대 2개) — 대항전·챌린지 실적은 회원당 '대항전 대표 크루(is_competition_crew)' 1곳에만 적재한다.
  //  (crew_members.crew_id 는 주 크루일 뿐이므로, 대표 크루가 따로 있으면 그 크루로 기록한다 — 이중 집계 방지)
  let competitionCrewId: string | null = member.crew_id ?? null
  let competitionTeamId: string | null = member.team_id ?? null
  try {
    const { data: compData, error: compError } = await db
      .from('crew_memberships')
      .select('crew_id, team_id, join_status')
      .eq('member_id', member.id)
      .eq('is_competition_crew', true)
      .maybeSingle()
    if (!compError && compData) {
      const comp = compData as { crew_id: string; team_id: string | null; join_status: string | null }
      if (comp.crew_id && (comp.join_status ?? 'approved') === 'approved') {
        competitionCrewId = comp.crew_id
        competitionTeamId = comp.team_id ?? null
      }
    } else if (compError && !isMissingCrewTable(compError)) {
      console.error('[garmin] crewhub competition membership', compError)
    }
  } catch (error) {
    console.error('[garmin] crewhub competition membership failed', error)
  }
  if (!competitionCrewId) {
    return { known: true, applied: false, skipped: 'no_crew' }
  }

  const activity = input.activity
  const category = classifyCrewGarminActivity(
    String(activity.activityType ?? ''),
    String(activity.activityName ?? ''),
  )
  if (!category) return { known: true, applied: false, skipped: 'not_running' }

  const distanceMeters = garminActivityDistanceMeters(activity)
  if (distanceMeters == null || distanceMeters <= 0) {
    return { known: true, applied: false, skipped: 'distance_missing' }
  }
  const distanceKm = round2(distanceMeters / 1000)
  if (distanceKm <= 0) return { known: true, applied: false, skipped: 'distance_too_small' }

  const today = getKstDateKey()
  let activityDate = garminActivityLocalDateKey(activity)
  if (activityDate > today) {
    console.warn('[garmin] crewhub future activity_date clamped to today', {
      summaryId: input.summaryId,
      activityDate,
      today,
    })
    activityDate = today
  }

  const activityStartIso = garminActivityStartUtcIso(activity)
  const activityAt = activityStartIso ? new Date(activityStartIso) : null

  // 중복 웹훅 방지 (idempotency): 같은 garmin summaryId 는 한 번만
  const { data: existing, error: existingError } = await db
    .from('crew_mileage_logs')
    .select('id')
    .eq('garmin_summary_id', input.summaryId)
    .maybeSingle()
  if (existingError && !isMissingCrewTable(existingError)) {
    console.error('[garmin] crewhub duplicate check', existingError)
  }
  if (existing) return { known: true, applied: false, skipped: 'duplicate' }

  // 대항전 시즌 매칭(시즌 점수용) — 지금 진행 중(active)이고 활동 시각·날짜가 시즌 기간 안일 때만 season_id 를 붙인다.
  // 시즌이 종료됐거나 시작 전이어도 활동 로그 적재(개인 월간 마일리지·크루 마일리지)는 절대 막지 않는다.
  const season = await findActiveCrewSeasonForDate(activityDate, new Date(), activityAt)
  const entry = season ? await getCrewSeasonEntry(season.id, competitionCrewId) : null
  const inSeason = Boolean(season && entry)

  // 가민 마일리지 집계 기준: 연동 설정 시점(connected_at)과 무관하게 모든 러닝 활동(야외·트레드밀·트레일·트랙)을 반영한다.
  // 시즌 기간 밖 활동은 season_id = null 로 두어 대항전 점수에는 들어가지 않고 개인 월간 마일리지에만 합산된다.
  const rules = season ? resolveCrewRules(season, entry) : await getLatestCrewRules({ crew_id: competitionCrewId })

  // 같은 날 이미 인정된 거리(일일 상한 계산용)
  const { data: todayLogs, error: todayError } = await db
    .from('crew_mileage_logs')
    .select('credited_km')
    .eq('member_id', member.id)
    .eq('activity_date', activityDate)
    .eq('mileage_counted', true)
  if (todayError && !isMissingCrewTable(todayError)) {
    console.error('[garmin] crewhub daily sum', todayError)
  }
  const creditedSoFarKm = ((todayLogs as { credited_km: number | string }[]) ?? []).reduce(
    (sum, row) => sum + Number(row.credited_km ?? 0),
    0,
  )

  const evaluation = evaluateCrewRules({
    category,
    distanceKm,
    dateKey: activityDate,
    rules,
    creditedSoFarKm,
  })

  const durationRaw = Number(activity.durationInSeconds)
  const activityName =
    String(activity.activityName ?? activity.activityType ?? 'Garmin Run').trim() || 'Garmin Run'

  // 룰상 인정되지 않는 기록(최소 거리 미달·미인정 종목·일일 상한 초과)도 활동 로그로는 남긴다(훈련 분석용 · 마일리지 미반영).
  const ruleNote = evaluation.accepted
    ? [evaluation.note, inSeason ? null : '월간 마일리지 반영'].filter(Boolean).join(' · ') || null
    : `${evaluation.reason ?? '룰 미달'} · 훈련 분석용`

  const row = {
    crew_id: competitionCrewId,
    member_id: member.id,
    season_id: inSeason ? (season?.id ?? null) : null,
    team_id: competitionTeamId,
    activity_date: activityDate,
    distance_km: distanceKm,
    credited_km: evaluation.accepted ? evaluation.creditedKm : 0,
    duration_seconds: Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : null,
    activity_type: category,
    raw_activity_type: activity.activityType != null ? String(activity.activityType) : null,
    memo: activityName.slice(0, 120),
    source: 'garmin',
    garmin_summary_id: input.summaryId,
    verification_status: 'garmin_verified',
    rule_note: ruleNote,
    raw_payload: activity as unknown as Record<string, unknown>,
    mileage_counted: evaluation.accepted,
  }

  const { error: insertError } = await db.from('crew_mileage_logs').insert(row)
  if (insertError) {
    if (insertError.code === '23505') {
      return { known: true, applied: false, skipped: 'duplicate' }
    }
    if (isMissingCrewTable(insertError)) {
      return { known: true, applied: false, skipped: 'crew_tables_missing' }
    }
    throw new Error(insertError.message)
  }

  if (!evaluation.accepted) {
    console.info('[garmin] crewhub rule skip', {
      summaryId: input.summaryId,
      memberId: member.id,
      reason: evaluation.reason,
    })
    return { known: true, applied: false, creditedKm: 0, skipped: evaluation.reason ?? 'rule_rejected' }
  }

  return { known: true, applied: true, creditedKm: evaluation.creditedKm }
}

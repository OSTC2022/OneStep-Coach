import 'server-only'

import { getKstDateKey } from '@/lib/date'
import {
  garminActivityDistanceMeters,
  garminActivityLocalDateKey,
  garminActivityStartUtcIso,
} from '@/lib/garmin/activity-parse'
import type { GarminWebhookActivity } from '@/lib/garmin/types'
import type { CrewGarminLinkState } from '@/lib/garmin/protection'
import {
  matchOneStepMemberToCrewMember,
  type CrewMemberIdentity,
  type OneStepMemberIdentity,
} from '@/lib/garmin/crew-identity'
import {
  computeCrewSeasonCredit,
  type CrewActivityCategory,
  type CrewRuleSource,
} from '@/lib/garmin/crew-rules'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import {
  hasActivityDetailsData,
  mergeActivityDetailsIntoRaw,
  type GarminActivityDetailsRawFragment,
} from '@/lib/garmin/activity-details'
import { getStoredActivityDetailsFragment } from '@/lib/garmin/activity-details-store'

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
 * ⚠️ 룰 엔진(종목 분류·시즌 점수 평가)은 크루원 앱의 lib/rules-core.ts 와 같은 규칙을 미러링한다.
 *    · 개인 마일리지(credited_km)는 실제 원거리 100% — 어떤 룰도 적용하지 않는다.
 *    · 최소 거리·일일 상한·주말 배수는 진행 중 시즌에 참전한 크루의 시즌 점수(season_counted_km)에만 적용.
 *    한쪽을 고치면 다른 쪽도 함께 고칠 것.
 */

export type CrewMemberRow = {
  id: string
  /** 대표 크루 id — NULL 이면 무소속 회원 (개인 기록만 적재) */
  crew_id: string | null
  name: string
  team_id: string | null
  garmin_link_token: string
}

export type CrewGarminConnectionRow = {
  id: string
  /** 연동 당시 대표 크루 id — NULL 이면 무소속 회원의 개인 가민 연동 */
  crew_id: string | null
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
  min_distance_km: number | string | null
  daily_max_km: number | string | null
  weekend_bonus_multiplier: number | string | null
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
  /** NULL 허용 — 무소속 회원도 개인 가민 연동을 저장한다 (crew_id NULL) */
  crewId: string | null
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

export async function getCrewGarminConnectionByGarminUserId(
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

/**
 * 원스텝 가민 연동 해제 시 "같은 가민 계정으로 크루원 연결이 살아 있는지" 판단 (읽기 전용).
 *  · 'exists'  : crew_garmin_connections 에 같은 garmin_user_id 행이 있음 → 가민 전역 해제 금지
 *  · 'none'    : 없음(crew 테이블 미설치 포함) → 원스텝 단독 사용자
 *  · 'unknown' : garminUserId 없음·조회 실패 → 크루원 연결을 잃지 않도록 fail-safe 로 해제 금지
 */
export async function getCrewGarminLinkState(
  garminUserId: string,
): Promise<CrewGarminLinkState> {
  const id = String(garminUserId ?? '').trim()
  if (!id) return 'unknown'
  try {
    const db = createServiceRoleClient()
    const { data, error } = await db
      .from('crew_garmin_connections')
      .select('id')
      .eq('garmin_user_id', id)
      .limit(1)
      .maybeSingle()
    if (error) {
      if (isMissingCrewTable(error)) return 'none'
      console.error('[garmin] getCrewGarminLinkState', error)
      return 'unknown'
    }
    return data ? 'exists' : 'none'
  } catch (error) {
    console.error('[garmin] getCrewGarminLinkState failed', error)
    return 'unknown'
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

export type CrewBattleFanoutResult = {
  /** garmin_user_id 가 크루허브에 연결된 크루원인지 */
  known: boolean
  /** crew_mileage_logs 에 실제로 적재됐는지 */
  applied: boolean
  creditedKm?: number
  skipped?: string
  /** 어느 경로로 크루원 회원을 찾았는지 — crew_link(크루원 직접 연동) | identity(원스텝 전용 연동 → 동일인 확인) */
  matchedVia?: CrewFanoutTarget['via']
}

export type CrewFanoutTarget = {
  memberId: string
  via: 'crew_link' | 'identity'
  matchMethod?: 'email+name' | 'phone+name'
}

/** 실패 기록 보관 키 (crew_site_settings.key) — 관리자 카드에서 자동 동기화 상태로 표시 */
export const CREW_FANOUT_HEALTH_KEY = 'garmin_fanout_health'

/**
 * 가민 웹훅 활동을 받을 크루원 회원을 찾는다.
 *  ① 크루원에서 직접 가민 연동한 회원(crew_garmin_connections.garmin_user_id) — 기존 경로
 *  ② 원스텝에만 가민이 연동된 회원(garmin_connections) — 원스텝 회원 ↔ 승인된 크루원 회원이
 *     이메일+이름 또는 전화번호+이름으로 동일인 확인될 때만 자동 팬아웃한다.
 *     · 애매·불일치·크루원 계정 없음 → null (기록하지 않음)
 *     · 같은 크루원이 다른 가민 계정으로 이미 연동돼 있으면 → null (이중 계정 집계 방지)
 */
export async function resolveCrewFanoutTargetByGarminUserId(
  garminUserId: string,
  options: { oneStepMemberId?: string | null } = {},
): Promise<CrewFanoutTarget | null> {
  const guid = String(garminUserId ?? '').trim()
  if (!guid) return null

  // ① 크루원 직접 가민 연동
  const connection = await getCrewGarminConnectionByGarminUserId(guid)
  if (connection) return { memberId: connection.member_id, via: 'crew_link' }

  // ② 원스텝에만 가민 연동된 회원 — 동일인 확인 후 자동 팬아웃
  try {
    const db = createServiceRoleClient()
    let oneStepMemberId = options.oneStepMemberId ? String(options.oneStepMemberId).trim() : ''
    if (!oneStepMemberId) {
      const { data: osConn, error: osConnError } = await db
        .from('garmin_connections')
        .select('member_id')
        .eq('garmin_user_id', guid)
        .maybeSingle()
      if (osConnError) {
        if (osConnError.code !== '42P01' && osConnError.code !== 'PGRST205') {
          console.error('[garmin] crewhub identity garmin_connections', osConnError)
        }
        return null
      }
      oneStepMemberId = (osConn as { member_id: string | null } | null)?.member_id ?? ''
    }
    if (!oneStepMemberId) return null

    const { data: osMember, error: osMemberError } = await db
      .from('members')
      .select('id, name, phone, invite_email')
      .eq('id', oneStepMemberId)
      .maybeSingle()
    if (osMemberError || !osMember) return null

    const { data: crewMemberRows, error: crewMemberError } = await db
      .from('crew_members')
      .select('id, name, email, phone, join_status')
      .eq('join_status', 'approved')
      .limit(5000)
    if (crewMemberError) {
      if (!isMissingCrewTable(crewMemberError)) console.error('[garmin] crewhub identity crew_members', crewMemberError)
      return null
    }

    const match = matchOneStepMemberToCrewMember({
      oneStep: osMember as OneStepMemberIdentity,
      crewMembers: (crewMemberRows as CrewMemberIdentity[] | null) ?? [],
    })
    if (match.status !== 'matched') {
      if (match.status === 'ambiguous' || match.status === 'mismatch') {
        console.warn('[garmin] crewhub identity match held', {
          garminUserId: guid,
          status: match.status,
          reason: match.reason,
        })
      }
      return null
    }

    // 같은 크루원이 다른 가민 계정으로 이미 연동돼 있으면 자동 팬아웃하지 않는다 (이중 계정 집계 방지)
    const { data: existingLink } = await db
      .from('crew_garmin_connections')
      .select('garmin_user_id')
      .eq('member_id', match.crewMemberId)
      .maybeSingle()
    if (existingLink) {
      const linkedGuid = (existingLink as { garmin_user_id?: string | null }).garmin_user_id ?? ''
      if (linkedGuid && linkedGuid !== guid) {
        console.warn('[garmin] crewhub identity skip — crew member linked to another garmin account', {
          garminUserId: guid,
          crewMemberId: match.crewMemberId,
        })
        return null
      }
    }

    return { memberId: match.crewMemberId, via: 'identity', matchMethod: match.method }
  } catch (error) {
    console.error('[garmin] crewhub identity resolve failed', error)
    return null
  }
}

/**
 * 크루원 자동 팬아웃 실패를 crew_site_settings.garmin_fanout_health 에 남긴다 (최근 20건).
 *  · 재시도까지 실패한 경우에만 호출 · 기록 실패는 조용히 무시(웹훅 처리에 영향 없음)
 */
export async function recordCrewFanoutFailure(input: {
  summaryId: string
  garminUserId: string
  message: string
}): Promise<void> {
  try {
    const db = createServiceRoleClient()
    const now = new Date().toISOString()
    const entry = { at: now, summaryId: input.summaryId, garminUserId: input.garminUserId, message: input.message.slice(0, 300) }
    const { data: existing } = await db
      .from('crew_site_settings')
      .select('value')
      .eq('key', CREW_FANOUT_HEALTH_KEY)
      .maybeSingle()
    const prev = (existing as { value?: Record<string, unknown> } | null)?.value ?? {}
    const prevFailures = Array.isArray(prev.failures) ? (prev.failures as unknown[]) : []
    const failures = [...prevFailures, entry].slice(-20)
    const value = {
      ...prev,
      lastFailureAt: now,
      lastSummaryId: input.summaryId,
      lastGarminUserId: input.garminUserId,
      lastMessage: entry.message,
      failures,
    }
    const { error } = await db
      .from('crew_site_settings')
      .upsert({ key: CREW_FANOUT_HEALTH_KEY, value, updated_at: now }, { onConflict: 'key' })
    if (error) console.warn('[garmin] crewhub fanout failure record skipped', error.message)
  } catch (error) {
    console.warn('[garmin] crewhub fanout failure record failed', error)
  }
}

/**
 * 크루허브(CrewHub) 팬아웃 — 가민 웹훅 활동을 crew_mileage_logs 에 자동 업로드.
 * 원스텝 회원 테이블(members / mileage_logs)과는 아무것도 공유하지 않는다.
 *  · 크루원 직접 가민 연동이 없어도 원스텝에만 연동된 동일인 회원이면 자동으로 적재한다.
 */
export async function applyGarminActivityToCrewBattle(input: {
  garminUserId: string
  summaryId: string
  activity: GarminWebhookActivity
  /** 원스텝 garmin_connections 에서 이미 확인한 원스텝 회원 id (있으면 재조회 생략) */
  oneStepMemberId?: string | null
}): Promise<CrewBattleFanoutResult> {
  const target = await resolveCrewFanoutTargetByGarminUserId(input.garminUserId, {
    oneStepMemberId: input.oneStepMemberId,
  })
  if (!target) return { known: false, applied: false }

  const db = createServiceRoleClient()
  const { data: memberData, error: memberError } = await db
    .from('crew_members')
    .select('id, crew_id, name, team_id')
    .eq('id', target.memberId)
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
  // 무소속 회원(대표 크루 없음)도 가민 러닝을 개인 기록으로 적재한다 — crew_id NULL · 시즌 점수 없음.
  //  · 어느 크루 집계에도 섞이지 않도록 crew_id·season_id·team_id 를 모두 NULL 로 둔다.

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

  // activityDetails(구간/랩)가 Summary 보다 먼저 보관돼 있으면 새 행·기존 행 raw_payload 에 함께 붙인다
  const activityIdStr = activity.activityId != null ? String(activity.activityId) : ''
  const storedDetails = await getStoredActivityDetailsFragment({
    garminUserId: input.garminUserId,
    candidateSummaryIds: [input.summaryId, activityIdStr].filter(Boolean),
    activityId: activityIdStr || null,
  })
  const detailsFragment: GarminActivityDetailsRawFragment | null = hasActivityDetailsData(storedDetails)
    ? storedDetails
    : null

  // 중복 웹훅 방지 (idempotency): 같은 garmin summaryId 는 한 번만
  const { data: existing, error: existingError } = await db
    .from('crew_mileage_logs')
    .select('id, raw_payload')
    .eq('garmin_summary_id', input.summaryId)
    .maybeSingle()
  if (existingError && !isMissingCrewTable(existingError)) {
    console.error('[garmin] crewhub duplicate check', existingError)
  }
  if (existing) {
    // 요약만 저장된 기존 행에 뒤늦게 보관된 랩을 병합 (이미 같은 랩이 있으면 건드리지 않는다)
    if (detailsFragment) {
      const existingRow = existing as { id: string; raw_payload?: unknown }
      const merged = mergeActivityDetailsIntoRaw(existingRow.raw_payload, detailsFragment)
      if (JSON.stringify(existingRow.raw_payload ?? {}) !== JSON.stringify(merged)) {
        const { error: mergeError } = await db
          .from('crew_mileage_logs')
          .update({ raw_payload: merged })
          .eq('id', existingRow.id)
        if (mergeError) console.error('[garmin] crewhub detail merge on duplicate', mergeError)
      }
    }
    return { known: true, applied: false, skipped: 'duplicate' }
  }

  // 대항전 시즌 매칭(시즌 점수용) — 지금 진행 중(active)이고 활동 시각·날짜가 시즌 기간 안일 때만 season_id 를 붙인다.
  // 시즌이 종료됐거나 시작 전이어도 활동 로그 적재(개인 월간 마일리지)는 절대 막지 않는다.
  const season = competitionCrewId ? await findActiveCrewSeasonForDate(activityDate, new Date(), activityAt) : null
  const entry = season && competitionCrewId ? await getCrewSeasonEntry(season.id, competitionCrewId) : null

  // 개인 마일리지 = 실제 원거리 100% (어떤 룰도 적용하지 않는다).
  // 시즌/대항전 점수(season_counted_km)만 "진행 중 시즌 + 참전 크루(entry)"일 때, 그 시즌/크루가 설정한 룰로 계산한다.
  let seasonCountedSoFarKm = 0
  if (season && entry) {
    const { data: todaySeasonLogs, error: todaySeasonError } = await db
      .from('crew_mileage_logs')
      .select('season_counted_km')
      .eq('member_id', member.id)
      .eq('activity_date', activityDate)
      .eq('season_id', season.id)
      .not('season_counted_km', 'is', null)
    if (todaySeasonError && !isMissingCrewTable(todaySeasonError)) {
      console.error('[garmin] crewhub season daily sum', todaySeasonError)
    }
    seasonCountedSoFarKm = ((todaySeasonLogs as { season_counted_km: number | string | null }[]) ?? []).reduce(
      (sum, row) => sum + Number(row.season_counted_km ?? 0),
      0,
    )
  }
  const seasonCredit = computeCrewSeasonCredit({
    category,
    distanceKm,
    dateKey: activityDate,
    seasonId: season?.id ?? null,
    season: season as CrewRuleSource | null,
    entry: entry as CrewRuleSource | null,
    seasonCountedSoFarKm,
  })

  const durationRaw = Number(activity.durationInSeconds)
  const activityName =
    String(activity.activityName ?? activity.activityType ?? 'Garmin Run').trim() || 'Garmin Run'

  const row = {
    crew_id: competitionCrewId,
    member_id: member.id,
    season_id: seasonCredit.seasonId,
    team_id: competitionTeamId,
    activity_date: activityDate,
    distance_km: distanceKm,
    credited_km: distanceKm,
    season_counted_km: seasonCredit.seasonCountedKm,
    duration_seconds: Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : null,
    activity_type: category,
    raw_activity_type: activity.activityType != null ? String(activity.activityType) : null,
    memo: activityName.slice(0, 120),
    source: 'garmin',
    garmin_summary_id: input.summaryId,
    verification_status: 'garmin_verified',
    rule_note: null,
    raw_payload: (() => {
      const raw = detailsFragment
        ? mergeActivityDetailsIntoRaw(activity as unknown as Record<string, unknown>, detailsFragment)
        : (activity as unknown as Record<string, unknown>)
      // 원스텝 전용 연동 → 동일인 자동 팬아웃으로 적재된 행 표시 (감사·추적용, 계산에는 쓰지 않는다)
      return target.via === 'identity' ? { ...raw, crewOneFanoutMatch: 'onestep_identity' } : raw
    })(),
    mileage_counted: true,
  }

  const { error: insertError } = await db.from('crew_mileage_logs').insert(row)
  if (insertError) {
    if (insertError.code === '23505') {
      return { known: true, applied: false, skipped: 'duplicate', matchedVia: target.via }
    }
    if (isMissingCrewTable(insertError)) {
      return { known: true, applied: false, skipped: 'crew_tables_missing', matchedVia: target.via }
    }
    throw new Error(insertError.message)
  }

  return { known: true, applied: true, creditedKm: distanceKm, matchedVia: target.via }
}

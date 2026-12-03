'use server'

/**
 * ONE STEP ADAPTIVE COACHING — DB 저장 계층 (관리자 전용)
 *
 * - 새 테이블(ac_*)만 읽고 쓴다. 기존 members 테이블은 "읽기"만 한다.
 * - 로그인한 관리자 세션으로 접근하므로 RLS(public.is_admin()) 가 그대로 적용된다.
 * - ac_* 테이블이 아직 없으면 { ok:false, reason:'not_ready' } 를 돌려주고,
 *   화면은 기존 연습(로컬) 모드로 동작한다.
 */

import { requireRole } from '@/lib/actions/auth'
import { createClient } from '@/lib/supabase/server'
import type { AdminSettings } from '@/lib/adaptive-coaching/config'
import { buildMockTemplates, buildMockWeeklyTemplate } from '@/lib/adaptive-coaching/mock-data'
import type { WeeklyTemplate } from '@/lib/adaptive-coaching/schedule'
import type {
  DayIndex,
  MemberProfile,
  MemberWeeklySchedule,
  TrainingLog,
  WorkoutTemplate,
} from '@/lib/adaptive-coaching/types'

type Json = Record<string, unknown>

export type AcLoaded = {
  members: MemberProfile[]
  templates: WorkoutTemplate[]
  weeklyTemplate: WeeklyTemplate
  schedules: MemberWeeklySchedule[]
  logs: TrainingLog[]
  settings: AdminSettings | null
}

export type AcLoadResult =
  | { ok: true; data: AcLoaded }
  | { ok: false; reason: 'not_ready' | 'error'; message: string }

export type AcResult = { ok: true } | { ok: false; error: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /relation .* does not exist|Could not find the table/i.test(error.message ?? '')
  )
}

const num = (v: unknown): number | undefined => {
  if (v === null || v === undefined || v === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}
const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v !== '' ? v : undefined

// ───────────────────────── 매핑 ─────────────────────────

type MemberRow = {
  id: string
  name: string
  age: number | null
  birth_date: string | null
  height_cm: number | null
  weight_kg: number | null
  injury_history: string | null
}

function ageFromBirth(birth: string | null): number | undefined {
  if (!birth) return undefined
  const b = new Date(birth)
  if (Number.isNaN(b.getTime())) return undefined
  const now = new Date()
  let age = now.getFullYear() - b.getFullYear()
  const m = now.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) age -= 1
  return age
}

function toProfile(member: MemberRow, p: Json): MemberProfile {
  const condition = ((p.condition as Json | null) ?? {}) as MemberProfile['condition']
  const overrideRecord = str(p.override_record_level)
  const overrideVolume = str(p.override_volume_level)
  const locked = Boolean(p.override_locked)
  return {
    id: member.id,
    name: member.name,
    group: str(p.group_name),
    age: member.age ?? ageFromBirth(member.birth_date),
    gender: (str(p.gender) as MemberProfile['gender']) ?? undefined,
    heightCm: num(member.height_cm),
    weightKg: num(member.weight_kg),
    runningYears: num(p.running_years),
    sessionsPerWeek: num(p.sessions_per_week),
    availableDays: Array.isArray(p.available_days)
      ? ((p.available_days as number[]).map(Number) as DayIndex[])
      : undefined,
    minutesPerDay: num(p.minutes_per_day),
    records: ((p.records as Json | null) ?? {}) as MemberProfile['records'],
    recentRace: (p.recent_race as MemberProfile['recentRace'] | null) ?? undefined,
    avgWeeklyKm4w: num(p.avg_weekly_km_4w),
    longestRunKm: num(p.longest_run_km),
    avgHr: num(p.avg_hr),
    maxHr: num(p.max_hr),
    vo2max: num(p.vo2max),
    goal: ((p.goal as Json | null) ?? {}) as MemberProfile['goal'],
    condition: {
      ...condition,
      injuryHistory: condition.injuryHistory ?? member.injury_history ?? undefined,
    },
    override:
      overrideRecord || overrideVolume || locked
        ? {
            recordLevel: overrideRecord as NonNullable<MemberProfile['override']>['recordLevel'],
            volumeLevel: overrideVolume as NonNullable<MemberProfile['override']>['volumeLevel'],
            locked,
          }
        : undefined,
  }
}

function toProfileRow(m: MemberProfile) {
  return {
    member_id: m.id,
    group_name: m.group ?? null,
    gender: m.gender ?? null,
    running_years: m.runningYears ?? null,
    sessions_per_week: m.sessionsPerWeek ?? null,
    available_days: m.availableDays ?? [],
    minutes_per_day: m.minutesPerDay ?? null,
    records: m.records ?? {},
    recent_race: m.recentRace ?? null,
    avg_weekly_km_4w: m.avgWeeklyKm4w ?? null,
    longest_run_km: m.longestRunKm ?? null,
    avg_hr: m.avgHr ?? null,
    max_hr: m.maxHr ?? null,
    vo2max: m.vo2max ?? null,
    goal: m.goal ?? {},
    condition: m.condition ?? {},
    override_record_level: m.override?.recordLevel ?? null,
    override_volume_level: m.override?.volumeLevel ?? null,
    override_locked: Boolean(m.override?.locked),
    updated_at: new Date().toISOString(),
  }
}

function toTemplate(r: Json): WorkoutTemplate {
  const body = (r.body as Json | null) ?? {}
  return {
    id: String(r.id),
    name: String(r.name),
    purpose: str(r.purpose) ?? '',
    type: r.workout_type as WorkoutTemplate['type'],
    intervalKind: (str(r.interval_kind) as WorkoutTemplate['intervalKind']) ?? undefined,
    warmup: (body.warmup as string) ?? '',
    main: (body.main as WorkoutTemplate['main']) ?? { repRecoveryMode: 'jog' },
    zone: body.zone as WorkoutTemplate['zone'],
    hrPctRange: body.hrPctRange as WorkoutTemplate['hrPctRange'],
    rpe: Number(body.rpe ?? 0),
    maxVolumeKm: num(body.maxVolumeKm),
    minVolumeKm: num(body.minVolumeKm),
    cooldown: (body.cooldown as string) ?? '',
    coachComment: (body.coachComment as string) ?? '',
    applicableLevels: (r.applicable_levels as WorkoutTemplate['applicableLevels']) ?? [],
    applicableGoals: (r.applicable_goals as WorkoutTemplate['applicableGoals']) ?? [],
    applicablePhases: (r.applicable_phases as WorkoutTemplate['applicablePhases']) ?? [],
    active: r.is_active !== false,
  }
}

function toTemplateRow(t: WorkoutTemplate) {
  return {
    id: t.id,
    name: t.name,
    purpose: t.purpose,
    workout_type: t.type,
    interval_kind: t.intervalKind ?? null,
    body: {
      warmup: t.warmup,
      main: t.main,
      zone: t.zone ?? null,
      hrPctRange: t.hrPctRange ?? null,
      rpe: t.rpe,
      maxVolumeKm: t.maxVolumeKm ?? null,
      minVolumeKm: t.minVolumeKm ?? null,
      cooldown: t.cooldown,
      coachComment: t.coachComment,
    },
    applicable_levels: t.applicableLevels,
    applicable_goals: t.applicableGoals,
    applicable_phases: t.applicablePhases,
    is_active: t.active,
    updated_at: new Date().toISOString(),
  }
}

function toLog(r: Json): TrainingLog {
  return {
    id: String(r.id),
    memberId: String(r.member_id),
    date: String(r.log_date),
    planned: (r.planned_type as TrainingLog['planned']) ?? 'EASY RUN',
    completed: Boolean(r.completed),
    rpe: num(r.rpe),
    distanceKm: num(r.distance_km),
    durationMin: num(r.duration_min),
    avgPaceSecPerKm: num(r.avg_pace_sec_per_km),
    avgHr: num(r.avg_hr),
    fatigue: num(r.fatigue),
    soreness: num(r.soreness),
    pain: r.pain == null ? undefined : Boolean(r.pain),
    sleepHours: num(r.sleep_hours),
  }
}

function toLogRow(l: TrainingLog) {
  return {
    id: l.id,
    member_id: l.memberId,
    log_date: l.date,
    planned_type: l.planned,
    completed: l.completed,
    rpe: l.rpe ?? null,
    distance_km: l.distanceKm ?? null,
    duration_min: l.durationMin ?? null,
    avg_pace_sec_per_km: l.avgPaceSecPerKm ?? null,
    avg_hr: l.avgHr ?? null,
    fatigue: l.fatigue ?? null,
    soreness: l.soreness ?? null,
    pain: l.pain ?? null,
    sleep_hours: l.sleepHours ?? null,
  }
}

type SupabaseClient = Awaited<ReturnType<typeof createClient>>

const MEMBER_COLS = 'id, name, age, birth_date, height_cm, weight_kg, injury_history'

/** members 조회. deleted_at 컬럼이 없는 DB 에서도 동작하도록 한 번 더 시도한다. */
async function fetchMembers(
  supabase: SupabaseClient,
  ids: string[],
): Promise<{ rows: (MemberRow & { deleted_at?: string | null })[]; error?: string }> {
  const first = await supabase.from('members').select(`${MEMBER_COLS}, deleted_at`).in('id', ids)
  if (!first.error) return { rows: (first.data ?? []) as never }
  if (first.error.code !== '42703') return { rows: [], error: first.error.message }
  const second = await supabase.from('members').select(MEMBER_COLS).in('id', ids)
  if (second.error) return { rows: [], error: second.error.message }
  return { rows: (second.data ?? []) as never }
}
// ───────────────────────── 읽기 ─────────────────────────

export async function acLoadAll(): Promise<AcLoadResult> {
  await requireRole(['admin'])
  const supabase = await createClient()

  const profiles = await supabase.from('ac_member_profiles').select('*')
  if (profiles.error) {
    if (isMissingTable(profiles.error)) {
      return { ok: false, reason: 'not_ready', message: 'ac_* 테이블이 아직 없습니다.' }
    }
    return { ok: false, reason: 'error', message: profiles.error.message }
  }
  const profileRows = (profiles.data ?? []) as Json[]
  const ids = profileRows.map((p) => String(p.member_id))

  let members: MemberProfile[] = []
  if (ids.length > 0) {
    const memberRes = await fetchMembers(supabase, ids)
    if (memberRes.error) return { ok: false, reason: 'error', message: memberRes.error }
    const byId = new Map(memberRes.rows.filter((m) => !m.deleted_at).map((m) => [m.id, m]))
    members = profileRows
      .map((p) => {
        const m = byId.get(String(p.member_id))
        return m ? toProfile(m, p) : null
      })
      .filter((x): x is MemberProfile => x !== null)
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  }
  const activeIds = members.map((m) => m.id)

  // 템플릿: 비어 있으면 기본 템플릿을 한 번 채워 넣는다.
  let tplRes = await supabase.from('ac_workout_templates').select('*').order('created_at')
  if (tplRes.error) return { ok: false, reason: 'error', message: tplRes.error.message }
  if ((tplRes.data ?? []).length === 0) {
    const seed = await supabase
      .from('ac_workout_templates')
      .upsert(buildMockTemplates().map(toTemplateRow), { onConflict: 'id' })
    if (seed.error) return { ok: false, reason: 'error', message: seed.error.message }
    tplRes = await supabase.from('ac_workout_templates').select('*').order('created_at')
    if (tplRes.error) return { ok: false, reason: 'error', message: tplRes.error.message }
  }
  const templates = ((tplRes.data ?? []) as Json[]).map(toTemplate)

  let weekRes = await supabase
    .from('ac_weekly_templates')
    .select('*')
    .order('created_at')
    .limit(1)
  if (weekRes.error) return { ok: false, reason: 'error', message: weekRes.error.message }
  if ((weekRes.data ?? []).length === 0) {
    const w = buildMockWeeklyTemplate()
    const ins = await supabase
      .from('ac_weekly_templates')
      .upsert({ id: w.id, name: w.name, days: w.days }, { onConflict: 'id' })
    if (ins.error) return { ok: false, reason: 'error', message: ins.error.message }
    weekRes = await supabase.from('ac_weekly_templates').select('*').order('created_at').limit(1)
  }
  const wr = ((weekRes.data ?? [])[0] ?? null) as Json | null
  const weeklyTemplate: WeeklyTemplate = wr
    ? { id: String(wr.id), name: String(wr.name), days: wr.days as WeeklyTemplate['days'] }
    : buildMockWeeklyTemplate()

  let schedules: MemberWeeklySchedule[] = []
  let logs: TrainingLog[] = []
  if (activeIds.length > 0) {
    const sRes = await supabase.from('ac_member_schedules').select('*').in('member_id', activeIds)
    if (sRes.error) return { ok: false, reason: 'error', message: sRes.error.message }
    schedules = ((sRes.data ?? []) as Json[]).map((r) => ({
      memberId: String(r.member_id),
      weekStart: String(r.week_start),
      status: (r.status as MemberWeeklySchedule['status']) ?? 'draft',
      days: (r.days as MemberWeeklySchedule['days']) ?? [],
      warnings: (r.warnings as string[]) ?? [],
    }))

    const lRes = await supabase
      .from('ac_training_logs')
      .select('*')
      .in('member_id', activeIds)
      .order('log_date', { ascending: false })
      .limit(5000)
    if (lRes.error) return { ok: false, reason: 'error', message: lRes.error.message }
    logs = ((lRes.data ?? []) as Json[]).map(toLog)
  }

  const setRes = await supabase
    .from('ac_settings')
    .select('settings')
    .eq('name', 'default')
    .maybeSingle()
  if (setRes.error) return { ok: false, reason: 'error', message: setRes.error.message }

  return {
    ok: true,
    data: {
      members,
      templates,
      weeklyTemplate,
      schedules,
      logs,
      settings: (setRes.data?.settings as AdminSettings | undefined) ?? null,
    },
  }
}

export type AcMemberSearchItem = {
  id: string
  name: string
  age: number | null
  sport: string | null
  registered: boolean
}

/** 실제 회원 검색 (이름 일부). 이미 코칭 대상인지도 함께 알려 준다. */
export async function acSearchMembers(query: string): Promise<AcMemberSearchItem[]> {
  await requireRole(['admin'])
  const q = query.trim().slice(0, 40)
  if (q.length < 1) return []
  const supabase = await createClient()
  const pattern = `%${q.replace(/[%_]/g, '')}%`
  let res = await supabase
    .from('members')
    .select('id, name, age, sport')
    .ilike('name', pattern)
    .is('deleted_at', null)
    .eq('is_active', true)
    .order('name')
    .limit(20)
  if (res.error?.code === '42703') {
    res = await supabase
      .from('members')
      .select('id, name, age, sport')
      .ilike('name', pattern)
      .order('name')
      .limit(20)
  }
  const { data, error } = res
  if (error || !data) return []
  const ids = data.map((m) => m.id as string)
  const reg = ids.length
    ? await supabase.from('ac_member_profiles').select('member_id').in('member_id', ids)
    : { data: [] as { member_id: string }[] }
  const registered = new Set((reg.data ?? []).map((r) => r.member_id))
  return data.map((m) => ({
    id: m.id as string,
    name: m.name as string,
    age: (m.age as number | null) ?? null,
    sport: (m.sport as string | null) ?? null,
    registered: registered.has(m.id as string),
  }))
}

// ───────────────────────── 쓰기 ─────────────────────────

/** 실제 회원을 코칭 대상으로 등록(빈 프로필 생성). */
export async function acRegisterMember(
  memberId: string,
): Promise<{ ok: true; member: MemberProfile } | { ok: false; error: string }> {
  await requireRole(['admin'])
  if (!UUID_RE.test(memberId)) return { ok: false, error: '잘못된 회원 ID' }
  const supabase = await createClient()
  const found = await fetchMembers(supabase, [memberId])
  const memberRow = found.rows.find((m) => !m.deleted_at)
  if (found.error || !memberRow) return { ok: false, error: '회원을 찾을 수 없습니다.' }

  const blank: MemberProfile = { id: memberId, name: '', records: {}, goal: {}, condition: {} }
  const { error } = await supabase
    .from('ac_member_profiles')
    .upsert(toProfileRow(blank), { onConflict: 'member_id', ignoreDuplicates: true })
  if (error) return { ok: false, error: error.message }

  const row = await supabase.from('ac_member_profiles').select('*').eq('member_id', memberId).single()
  if (row.error) return { ok: false, error: row.error.message }
  return { ok: true, member: toProfile(memberRow, row.data as Json) }
}

/** 코칭 대상에서 해제(프로필만 삭제. 스케줄·기록 등은 보존). */
export async function acUnregisterMember(memberId: string): Promise<AcResult> {
  await requireRole(['admin'])
  if (!UUID_RE.test(memberId)) return { ok: false, error: '잘못된 회원 ID' }
  const supabase = await createClient()
  const { error } = await supabase.from('ac_member_profiles').delete().eq('member_id', memberId)
  return error ? { ok: false, error: error.message } : { ok: true }
}

export async function acSaveMembers(list: MemberProfile[]): Promise<AcResult> {
  await requireRole(['admin'])
  if (!Array.isArray(list) || list.length === 0) return { ok: true }
  if (list.length > 200 || list.some((m) => !UUID_RE.test(m.id))) {
    return { ok: false, error: '잘못된 회원 데이터' }
  }
  const supabase = await createClient()
  const { error } = await supabase
    .from('ac_member_profiles')
    .upsert(list.map(toProfileRow), { onConflict: 'member_id' })
  return error ? { ok: false, error: error.message } : { ok: true }
}

export async function acSaveTemplates(list: WorkoutTemplate[], deleteIds: string[]): Promise<AcResult> {
  await requireRole(['admin'])
  const supabase = await createClient()
  if (list.length > 0) {
    const { error } = await supabase
      .from('ac_workout_templates')
      .upsert(list.map(toTemplateRow), { onConflict: 'id' })
    if (error) return { ok: false, error: error.message }
  }
  if (deleteIds.length > 0) {
    const { error } = await supabase.from('ac_workout_templates').delete().in('id', deleteIds)
    if (error) return { ok: false, error: error.message }
  }
  return { ok: true }
}

export async function acSaveWeeklyTemplate(w: WeeklyTemplate): Promise<AcResult> {
  await requireRole(['admin'])
  const supabase = await createClient()
  const { error } = await supabase
    .from('ac_weekly_templates')
    .upsert(
      { id: w.id, name: w.name, days: w.days, updated_at: new Date().toISOString() },
      { onConflict: 'id' },
    )
  return error ? { ok: false, error: error.message } : { ok: true }
}

export async function acSaveSchedules(list: MemberWeeklySchedule[]): Promise<AcResult> {
  await requireRole(['admin'])
  if (list.length === 0) return { ok: true }
  if (list.some((s) => !UUID_RE.test(s.memberId))) return { ok: false, error: '잘못된 회원 ID' }
  const supabase = await createClient()
  const { error } = await supabase.from('ac_member_schedules').upsert(
    list.map((s) => ({
      member_id: s.memberId,
      week_start: s.weekStart,
      status: s.status,
      days: s.days,
      warnings: s.warnings,
      approved_at: s.status === 'approved' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })),
    { onConflict: 'member_id,week_start' },
  )
  return error ? { ok: false, error: error.message } : { ok: true }
}

export async function acSaveLogs(list: TrainingLog[]): Promise<AcResult> {
  await requireRole(['admin'])
  if (list.length === 0) return { ok: true }
  if (list.length > 2000 || list.some((l) => !UUID_RE.test(l.memberId))) {
    return { ok: false, error: '잘못된 기록 데이터' }
  }
  const supabase = await createClient()
  const { error } = await supabase
    .from('ac_training_logs')
    .upsert(list.map(toLogRow), { onConflict: 'id' })
  return error ? { ok: false, error: error.message } : { ok: true }
}

export async function acSaveSettings(settings: AdminSettings): Promise<AcResult> {
  await requireRole(['admin'])
  const supabase = await createClient()
  const { error } = await supabase
    .from('ac_settings')
    .upsert(
      { name: 'default', settings, is_active: true, updated_at: new Date().toISOString() },
      { onConflict: 'name' },
    )
  return error ? { ok: false, error: error.message } : { ok: true }
}



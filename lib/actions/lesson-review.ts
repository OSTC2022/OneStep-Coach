'use server'

import { revalidatePath } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireRole } from '@/lib/actions/auth'
import {
  resolveLessonOccurrenceContext,
  type LessonOccurrenceContext,
} from '@/lib/actions/attendance-records'
import { getLessonsForStatusView } from '@/lib/actions/lessons'
import { getSolapiKakaoTemplateStatus } from '@/lib/brand-site/solapi-kakao'
import { isAttendanceMarked } from '@/lib/lesson-record-utils'
import {
  CENTER_ID,
  getDb,
  isDateKey,
  isMissingTable,
  loadCatalog,
  NOT_READY_MESSAGE,
  shiftDateKey,
  UUID_RE,
} from '@/lib/lesson-review/db'
import { isMemberLevel, resolveMemberLevel, type ResolvedLevel } from '@/lib/lesson-review/levels'
import {
  buildNotifyIdempotencyKey,
  renderLessonReviewPreview,
} from '@/lib/lesson-review/messaging'
import { buildLessonReport } from '@/lib/lesson-review/report'
import { deliverReviewMember, getSendModeFromEnv } from '@/lib/lesson-review/sender'
import {
  FOCUS_KEYS,
  isFocusKey,
  isIntensity,
  isTrainingTypeKey,
  type FocusKey,
  type LessonIntensity,
  type LessonReportData,
  type NotifyStatus,
  type TrainingTypeKey,
} from '@/lib/lesson-review/types'

/* ───────────────────────── 공용 타입 ───────────────────────── */

export type LessonCloseInput = {
  lessonDate: string
  startTime: string | null
  instructorId: string | null
  lessonIds: string[]
  trainingType: string
  intensity: string
  focusPoints: string[]
  actualContent: string
  coachComment: string
  selfTrainingOverride: string
}

export type LessonCloseCandidate = {
  lessonId: string
  memberId: string | null
  memberName: string
  /** 리포트 대상(실제 출석) 여부 */
  attended: boolean
  /** 제외 사유 */
  excludedReason?: string
  /** 같은 레슨의 리포트가 이미 만들어졌는지 */
  alreadyClosed: boolean
  existingNotifyStatus?: NotifyStatus
  levelLabel: string
  hasPhone: boolean
}

export type SendModeInfo = { mode: 'live' | 'mock'; reason: string }

export type LessonClosePreview =
  | {
      ok: true
      candidates: LessonCloseCandidate[]
      /** 새로 리포트를 만들(또는 갱신할) 인원 */
      targetCount: number
      autoSendEnabled: boolean
      sendMode: SendModeInfo
      sampleMessage: string | null
      sampleReport: LessonReportData | null
    }
  | { ok: false; error: string; notReady?: boolean }

export type DeliverySummary = {
  attempted: number
  sent: number
  mock: number
  failed: number
  skipped: number
  already: number
  items: Array<{ reviewMemberId: string; memberName: string; status: string; error?: string }>
}

export type LessonCloseResult =
  | {
      ok: true
      reviewId: string
      created: number
      refreshed: number
      keptExisting: number
      excluded: number
      autoSendEnabled: boolean
      sendMode: SendModeInfo
      delivery: DeliverySummary | null
    }
  | { ok: false; error: string; notReady?: boolean }

/* ───────────────────────── 내부 도우미 ───────────────────────── */

const EMPTY_DELIVERY: DeliverySummary = {
  attempted: 0,
  sent: 0,
  mock: 0,
  failed: 0,
  skipped: 0,
  already: 0,
  items: [],
}

type MemberInfo = {
  id: string
  name: string
  age: number | null
  gender: string | null
  phone: string | null
  parent_phone: string | null
  injury_history: string | null
}

type Candidate = LessonCloseCandidate & {
  context: LessonOccurrenceContext | null
  member: MemberInfo | null
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function validateInput(
  input: LessonCloseInput,
):
  | {
      ok: true
      trainingType: TrainingTypeKey
      intensity: LessonIntensity
      focusKeys: FocusKey[]
      lessonIds: string[]
    }
  | { ok: false; error: string } {
  if (!isDateKey(input.lessonDate)) return { ok: false, error: '레슨 날짜가 올바르지 않습니다.' }
  if (!isTrainingTypeKey(input.trainingType)) return { ok: false, error: '훈련 유형을 선택해 주세요.' }
  if (!isIntensity(input.intensity)) return { ok: false, error: '훈련 강도를 선택해 주세요.' }
  const focusKeys = Array.from(new Set((input.focusPoints ?? []).filter(isFocusKey))) as FocusKey[]
  const lessonIds = Array.from(
    new Set((input.lessonIds ?? []).filter((id) => typeof id === 'string' && id.length > 0)),
  ).slice(0, 40)
  if (lessonIds.length === 0) return { ok: false, error: '대상 수업이 없습니다.' }
  return {
    ok: true,
    trainingType: input.trainingType,
    intensity: input.intensity,
    focusKeys,
    lessonIds,
  }
}

async function tablesReady(db: SupabaseClient): Promise<boolean | 'error'> {
  const { error } = await db.from('lesson_reviews').select('id').limit(1)
  if (!error) return true
  if (isMissingTable(error)) return false
  return 'error'
}

async function readAutoSend(db: SupabaseClient): Promise<boolean> {
  const { data, error } = await db
    .from('lesson_review_settings')
    .select('auto_send_enabled')
    .eq('id', 'default')
    .maybeSingle()
  if (error || !data) return false
  return Boolean(data.auto_send_enabled)
}

async function fetchMembers(db: SupabaseClient, ids: string[]): Promise<Map<string, MemberInfo>> {
  if (ids.length === 0) return new Map()
  const withGender = await db
    .from('members')
    .select('id, name, age, gender, phone, parent_phone, injury_history')
    .in('id', ids)
  let rows = withGender.data as MemberInfo[] | null
  if (withGender.error) {
    const fallback = await db
      .from('members')
      .select('id, name, age, phone, parent_phone, injury_history')
      .in('id', ids)
    rows = ((fallback.data ?? []) as Omit<MemberInfo, 'gender'>[]).map((row) => ({
      ...row,
      gender: null,
    }))
  }
  return new Map((rows ?? []).map((row) => [row.id, row]))
}

/** 수업(lessonId) → 회원·출석 판정 */
async function loadCandidates(db: SupabaseClient, lessonIds: string[]): Promise<Candidate[]> {
  const resolved = await Promise.all(
    lessonIds.map(async (lessonId) => {
      const result = await resolveLessonOccurrenceContext(db, lessonId)
      return { lessonId, context: result.context ?? null, error: result.error }
    }),
  )

  const contexts = resolved.filter((row) => row.context?.member_id)
  const memberIds = Array.from(new Set(contexts.map((row) => row.context!.member_id as string)))
  const members = await fetchMembers(db, memberIds)

  const keys = contexts.map((row) => row.context!.lesson_occurrence_key)
  const recordByKey = new Map<string, { status: string; checked_in_at: string | null; member_id: string }>()
  if (keys.length > 0) {
    const { data } = await db
      .from('attendance_records')
      .select('lesson_occurrence_key, member_id, status, checked_in_at')
      .eq('center_id', CENTER_ID)
      .in('lesson_occurrence_key', keys)
    for (const row of data ?? []) {
      recordByKey.set(`${row.member_id}|${row.lesson_occurrence_key}`, row as never)
    }
  }

  const persistedIds = contexts
    .map((row) => row.context!.persisted_lesson_id)
    .filter((id): id is string => Boolean(id))
  const lessonById = new Map<string, Record<string, unknown>>()
  if (persistedIds.length > 0) {
    const { data } = await db
      .from('lessons')
      .select('id, attendance_status, session_deducted, end_time, signature_id, lesson_date, start_time, lesson_sessions(checked_in_at)')
      .in('id', persistedIds)
    for (const row of data ?? []) lessonById.set(row.id as string, row as Record<string, unknown>)
  }

  const existing = new Map<string, { notify_status: NotifyStatus }>()
  if (keys.length > 0) {
    const { data } = await db
      .from('lesson_review_members')
      .select('member_id, lesson_occurrence_key, notify_status')
      .in('lesson_occurrence_key', keys)
    for (const row of data ?? []) {
      existing.set(`${row.member_id}|${row.lesson_occurrence_key}`, row as never)
    }
  }

  return resolved.map((row): Candidate => {
    const ctx = row.context
    if (!ctx || !ctx.member_id) {
      return {
        lessonId: row.lessonId,
        memberId: null,
        memberName: '(회원 미연결)',
        attended: false,
        excludedReason: row.error ?? '회원이 연결되지 않은 수업입니다.',
        alreadyClosed: false,
        levelLabel: '-',
        hasPhone: false,
        context: ctx,
        member: null,
      }
    }
    const member = members.get(ctx.member_id) ?? null
    const lookup = `${ctx.member_id}|${ctx.lesson_occurrence_key}`
    const record = recordByKey.get(lookup)

    let attended = false
    let excludedReason: string | undefined
    if (record) {
      if (record.status === 'present' || record.status === 'makeup') attended = true
      else if (record.status === 'cancelled') excludedReason = '예약 취소'
      else if (record.status === 'absent') excludedReason = '미출석(결석)'
      else excludedReason = '출석 상태 확인 필요'
    } else if (ctx.persisted_lesson_id && lessonById.has(ctx.persisted_lesson_id)) {
      const lesson = lessonById.get(ctx.persisted_lesson_id)!
      const status = String(lesson.attendance_status ?? '')
      if (status === 'cancelled') excludedReason = '예약 취소'
      else if (status === 'absent') excludedReason = '미출석(결석)'
      else if (
        isAttendanceMarked({
          lesson_date: String(lesson.lesson_date ?? ctx.lesson_date),
          start_time: (lesson.start_time as string | null) ?? null,
          attendance_status: status,
          session_deducted: Boolean(lesson.session_deducted),
          end_time: (lesson.end_time as string | null) ?? null,
          signature_id: (lesson.signature_id as string | null) ?? null,
          lesson_sessions: (lesson.lesson_sessions as Array<{ checked_in_at?: string | null }> | null) ?? null,
        }) &&
        (status === 'present' || status === 'makeup')
      ) {
        attended = true
      } else {
        excludedReason = '출석 체크 전'
      }
    } else {
      excludedReason = '출석 체크 전'
    }

    const prior = existing.get(lookup)
    return {
      lessonId: row.lessonId,
      memberId: ctx.member_id,
      memberName: member?.name ?? '(이름 없음)',
      attended,
      excludedReason,
      alreadyClosed: Boolean(prior),
      existingNotifyStatus: prior?.notify_status,
      levelLabel: '-',
      hasPhone: Boolean(
        member && ((member.phone ?? '').replace(/\D/g, '').length >= 10 || (member.parent_phone ?? '').replace(/\D/g, '').length >= 10),
      ),
      context: ctx,
      member,
    }
  })
}

type MemberSignals = {
  level: ResolvedLevel
  recentWeeklyKm: number | null
  recentHighIntensityCount: number
  restSignal: 'pain' | 'tired' | null
  hasInjuryHistory: boolean
  nextLessonDate: string | null
}

function hasRealInjury(text: string | null | undefined): boolean {
  const value = (text ?? '').trim()
  if (!value) return false
  return !/^(없음|없다|무|해당 ?없음|-|x|n\/a)$/i.test(value)
}

async function loadSignals(
  db: SupabaseClient,
  members: MemberInfo[],
  lessonDate: string,
): Promise<Map<string, MemberSignals>> {
  const ids = members.map((m) => m.id)
  const result = new Map<string, MemberSignals>()
  if (ids.length === 0) return result

  const since14 = shiftDateKey(lessonDate, -14)
  const since6 = shiftDateKey(lessonDate, -6)
  const sinceRest = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()

  const [manual, records, mileage, recentReviews, restRows, nextByMember] = await Promise.all([
    db.from('lesson_member_levels').select('member_id, level').in('member_id', ids),
    db.from('running_league_records').select('member_id, distance_event, time_seconds').in('member_id', ids),
    db.from('running_league_mileage_logs').select('member_id, distance_km, logged_at').in('member_id', ids).gte('logged_at', since14),
    db
      .from('lesson_review_members')
      .select('member_id, lesson_date, report')
      .in('member_id', ids)
      .gte('lesson_date', since6)
      .lt('lesson_date', lessonDate),
    db
      .from('lesson_review_members')
      .select('member_id, condition, condition_at')
      .in('member_id', ids)
      .in('condition', ['tired', 'pain'])
      .gte('condition_at', sinceRest)
      .order('condition_at', { ascending: false }),
    loadNextLessonDates(ids, lessonDate),
  ])

  const manualBy = new Map<string, number>(
    (manual.data ?? []).map((row) => [row.member_id as string, Number(row.level)]),
  )
  const recordsBy = new Map<string, Array<{ distanceEvent: string; timeSeconds: number | null }>>()
  for (const row of records.data ?? []) {
    const list = recordsBy.get(row.member_id as string) ?? []
    list.push({ distanceEvent: String(row.distance_event), timeSeconds: row.time_seconds as number | null })
    recordsBy.set(row.member_id as string, list)
  }
  const kmBy = new Map<string, number>()
  for (const row of mileage.data ?? []) {
    kmBy.set(row.member_id as string, (kmBy.get(row.member_id as string) ?? 0) + Number(row.distance_km || 0))
  }
  const highBy = new Map<string, number>()
  for (const row of recentReviews.data ?? []) {
    const intensity = (row.report as LessonReportData | null)?.intensity
    if (intensity === 'high') highBy.set(row.member_id as string, (highBy.get(row.member_id as string) ?? 0) + 1)
  }
  const restBy = new Map<string, 'pain' | 'tired'>()
  for (const row of restRows.data ?? []) {
    const memberId = row.member_id as string
    if (restBy.has(memberId)) continue // 최신 1건만
    restBy.set(memberId, row.condition === 'pain' ? 'pain' : 'tired')
  }

  for (const member of members) {
    const km = kmBy.has(member.id) ? Math.round(((kmBy.get(member.id) ?? 0) / 2) * 10) / 10 : null
    result.set(member.id, {
      level: resolveMemberLevel({
        manualLevel: manualBy.get(member.id),
        gender: member.gender,
        records: recordsBy.get(member.id),
      }),
      recentWeeklyKm: km,
      recentHighIntensityCount: highBy.get(member.id) ?? 0,
      restSignal: restBy.get(member.id) ?? null,
      hasInjuryHistory: hasRealInjury(member.injury_history),
      nextLessonDate: nextByMember.get(member.id) ?? null,
    })
  }
  return result
}

/** 오늘 이후 14일 안의 다음 레슨 예약일 (반복 일정 확장 포함, 취소 제외) */
async function loadNextLessonDates(memberIds: string[], lessonDate: string): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  try {
    const lessons = await getLessonsForStatusView({
      dateFrom: shiftDateKey(lessonDate, 1),
      dateTo: shiftDateKey(lessonDate, 14),
      limit: 600,
    })
    const wanted = new Set(memberIds)
    for (const lesson of lessons) {
      if (!lesson.member_id || !wanted.has(lesson.member_id)) continue
      if (lesson.attendance_status === 'cancelled') continue
      if (lesson.event_status === 'cancelled') continue
      const current = map.get(lesson.member_id)
      if (!current || lesson.lesson_date < current) map.set(lesson.member_id, lesson.lesson_date)
    }
  } catch (error) {
    console.warn('[lesson-review] next lesson lookup failed:', error)
  }
  return map
}

type Prepared = {
  db: SupabaseClient
  trainingType: TrainingTypeKey
  intensity: LessonIntensity
  focusKeys: FocusKey[]
  candidates: Candidate[]
  /** 리포트를 새로 만들거나 갱신할 대상 */
  targets: Array<{ candidate: Candidate; report: LessonReportData; level: number | null; nextLessonDate: string | null }>
  autoSendEnabled: boolean
}

async function prepare(input: LessonCloseInput): Promise<{ ok: true; data: Prepared } | { ok: false; error: string; notReady?: boolean }> {
  const valid = validateInput(input)
  if (!valid.ok) return valid

  const db = await getDb()
  const ready = await tablesReady(db)
  if (ready === false) return { ok: false, error: NOT_READY_MESSAGE, notReady: true }
  if (ready === 'error') return { ok: false, error: '레슨 리포트 데이터를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' }

  const [candidates, catalog, autoSendEnabled] = await Promise.all([
    loadCandidates(db, valid.lessonIds),
    loadCatalog(db),
    readAutoSend(db),
  ])

  const attendedMembers = candidates
    .filter((c) => c.attended && c.member)
    .map((c) => c.member as MemberInfo)
  const signals = await loadSignals(db, attendedMembers, input.lessonDate)

  const targets: Prepared['targets'] = []
  for (const candidate of candidates) {
    const signal = candidate.member ? signals.get(candidate.member.id) : undefined
    if (signal) candidate.levelLabel = signal.level.label
    if (!candidate.attended || !candidate.member || !signal) continue
    const report = buildLessonReport({
      catalog,
      lessonDate: input.lessonDate,
      startTime: input.startTime,
      trainingType: valid.trainingType,
      intensity: valid.intensity,
      focusKeys: valid.focusKeys,
      actualContent: cleanText(input.actualContent, 1000),
      coachComment: cleanText(input.coachComment, 1000),
      selfTrainingOverride: cleanText(input.selfTrainingOverride, 1500),
      level: signal.level.level,
      nextLessonDate: signal.nextLessonDate,
      recentWeeklyKm: signal.recentWeeklyKm,
      recentHighIntensityCount: signal.recentHighIntensityCount,
      restSignal: signal.restSignal,
      hasInjuryHistory: signal.hasInjuryHistory,
    })
    targets.push({ candidate, report, level: signal.level.level, nextLessonDate: signal.nextLessonDate })
  }

  return {
    ok: true,
    data: {
      db,
      trainingType: valid.trainingType,
      intensity: valid.intensity,
      focusKeys: valid.focusKeys,
      candidates,
      targets,
      autoSendEnabled,
    },
  }
}

function toPublicCandidate(candidate: Candidate): LessonCloseCandidate {
  const { context: _context, member: _member, ...rest } = candidate
  void _context
  void _member
  return rest
}

/* ───────────────────────── 레슨 종료: 미리보기 ───────────────────────── */

/** 저장 없이 대상 인원·메시지·리포트 샘플을 계산한다. */
export async function previewLessonClose(input: LessonCloseInput): Promise<LessonClosePreview> {
  await requireRole(['admin', 'instructor'])
  const prepared = await prepare(input)
  if (!prepared.ok) return prepared
  const { candidates, targets, autoSendEnabled } = prepared.data

  const first = targets[0]
  const sendMode = getSendModeFromEnv()
  return {
    ok: true,
    candidates: candidates.map(toPublicCandidate),
    targetCount: targets.length,
    autoSendEnabled,
    sendMode,
    sampleReport: first?.report ?? null,
    sampleMessage: first
      ? renderLessonReviewPreview({
          memberName: first.candidate.memberName,
          lessonDate: input.lessonDate,
          trainingLabel: first.report.trainingType.label,
          reportId: '(리포트ID)',
        })
      : null,
  }
}

/* ───────────────────────── 레슨 종료: 확정 ───────────────────────── */

export async function closeLessonAndNotify(input: LessonCloseInput): Promise<LessonCloseResult> {
  const user = await requireRole(['admin', 'instructor'])
  const prepared = await prepare(input)
  if (!prepared.ok) return prepared
  const { db, trainingType, intensity, focusKeys, candidates, targets, autoSendEnabled } = prepared.data

  if (targets.length === 0) {
    return { ok: false, error: '리포트를 보낼 출석 회원이 없습니다. 출석 체크를 먼저 확인해 주세요.' }
  }

  const groupKey = `${CENTER_ID}|${input.lessonDate}|${input.startTime ?? 'none'}|${input.instructorId ?? 'auto'}`
  const nowIso = new Date().toISOString()
  const instructorId =
    input.instructorId && UUID_RE.test(input.instructorId) ? input.instructorId : null
  const startTime = input.startTime ? `${input.startTime.slice(0, 5)}:00` : null

  const { data: review, error: reviewError } = await db
    .from('lesson_reviews')
    .upsert(
      {
        center_id: CENTER_ID,
        group_key: groupKey,
        lesson_date: input.lessonDate,
        start_time: startTime,
        instructor_id: instructorId,
        training_type: trainingType,
        intensity,
        focus_points: focusKeys,
        actual_content: cleanText(input.actualContent, 1000),
        coach_comment: cleanText(input.coachComment, 1000),
        self_training_override: cleanText(input.selfTrainingOverride, 1500),
        closed_by: user.id,
        closed_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'center_id,group_key' },
    )
    .select('id')
    .single()
  if (reviewError || !review) {
    if (isMissingTable(reviewError)) return { ok: false, error: NOT_READY_MESSAGE, notReady: true }
    return { ok: false, error: reviewError?.message ?? '레슨 종료 저장에 실패했습니다.' }
  }

  // 기존 행 조회 — 이미 열람/완료된 리포트는 덮어쓰지 않는다.
  const memberIds = targets.map((t) => t.candidate.memberId as string)
  const keys = targets.map((t) => t.candidate.context!.lesson_occurrence_key)
  const { data: existingRows } = await db
    .from('lesson_review_members')
    .select('id, member_id, lesson_occurrence_key, view_count, completed_at, review_id')
    .in('member_id', memberIds)
    .in('lesson_occurrence_key', keys)
  const existingBy = new Map(
    (existingRows ?? []).map((row) => [`${row.member_id}|${row.lesson_occurrence_key}`, row]),
  )

  let created = 0
  let refreshed = 0
  let keptExisting = 0
  const savedIds: Array<{ id: string; name: string }> = []

  for (const target of targets) {
    const ctx = target.candidate.context!
    const lookup = `${target.candidate.memberId}|${ctx.lesson_occurrence_key}`
    const prior = existingBy.get(lookup)

    if (prior && (prior.view_count > 0 || prior.completed_at)) {
      keptExisting += 1
      savedIds.push({ id: prior.id as string, name: target.candidate.memberName })
      continue
    }

    if (prior) {
      const { error } = await db
        .from('lesson_review_members')
        .update({
          review_id: review.id,
          report: target.report,
          level: target.level,
          next_lesson_date: target.nextLessonDate,
          updated_at: nowIso,
        })
        .eq('id', prior.id)
      if (error) return { ok: false, error: error.message }
      refreshed += 1
      savedIds.push({ id: prior.id as string, name: target.candidate.memberName })
      continue
    }

    const { data: inserted, error } = await db
      .from('lesson_review_members')
      .insert({
        review_id: review.id,
        member_id: target.candidate.memberId,
        lesson_id: ctx.persisted_lesson_id,
        lesson_occurrence_key: ctx.lesson_occurrence_key,
        lesson_date: input.lessonDate,
        level: target.level,
        next_lesson_date: target.nextLessonDate,
        report: target.report,
        notify_idempotency_key: buildNotifyIdempotencyKey(
          `${target.candidate.memberId}:${ctx.lesson_occurrence_key}`,
        ),
      })
      .select('id')
      .single()
    if (error || !inserted) {
      // 동시 요청으로 같은 행이 먼저 생긴 경우 → 중복 없이 기존 행 사용
      if (error?.code === '23505') {
        keptExisting += 1
        continue
      }
      return { ok: false, error: error?.message ?? '회원 리포트 저장에 실패했습니다.' }
    }
    created += 1
    savedIds.push({ id: inserted.id as string, name: target.candidate.memberName })
  }

  // 자동 발송 ON 일 때만 즉시 발송 (OFF 면 '발송 대기'로 저장되고 관리자가 직접 발송)
  let delivery: DeliverySummary | null = null
  if (autoSendEnabled) {
    delivery = await deliverMany(db, savedIds, user.id)
  }

  revalidatePath('/dashboard/lesson-reviews')
  revalidatePath('/dashboard/my/lessons')

  return {
    ok: true,
    reviewId: review.id as string,
    created,
    refreshed,
    keptExisting,
    excluded: candidates.filter((c) => !c.attended).length,
    autoSendEnabled,
    sendMode: getSendModeFromEnv(),
    delivery,
  }
}

async function deliverMany(
  db: SupabaseClient,
  rows: Array<{ id: string; name: string }>,
  userId: string,
): Promise<DeliverySummary> {
  const summary: DeliverySummary = { ...EMPTY_DELIVERY, items: [] }
  for (const row of rows) {
    const outcome = await deliverReviewMember(db, row.id, { userId })
    summary.items.push({
      reviewMemberId: row.id,
      memberName: row.name,
      status: outcome.status,
      error: outcome.error,
    })
    switch (outcome.status) {
      case 'sent':
        summary.attempted += 1
        summary.sent += 1
        break
      case 'mock_sent':
        summary.attempted += 1
        summary.mock += 1
        break
      case 'failed':
      case 'limit':
        summary.attempted += 1
        summary.failed += 1
        break
      case 'skipped':
        summary.attempted += 1
        summary.skipped += 1
        break
      case 'already':
      case 'busy':
        summary.already += 1
        break
      default:
        break
    }
  }
  return summary
}

/* ───────────────────────── 발송 / 재발송 ───────────────────────── */

/**
 * 발송 대기·실패 건 발송. reviewId 만 주면 해당 레슨의 미발송 전체,
 * reviewMemberIds 를 주면 지정한 회원만(실패 건 개별 재발송).
 */
export async function sendLessonReviewNotifications(params: {
  reviewId?: string
  reviewMemberIds?: string[]
}): Promise<{ ok: true; delivery: DeliverySummary; sendMode: SendModeInfo } | { ok: false; error: string }> {
  const user = await requireRole(['admin', 'instructor'])
  const db = await getDb()

  let query = db
    .from('lesson_review_members')
    .select('id, notify_status, member:members(name)')
  if (params.reviewMemberIds?.length) {
    const ids = params.reviewMemberIds.filter((id) => UUID_RE.test(id)).slice(0, 100)
    if (ids.length === 0) return { ok: false, error: '대상이 올바르지 않습니다.' }
    query = query.in('id', ids)
  } else if (params.reviewId && UUID_RE.test(params.reviewId)) {
    query = query.eq('review_id', params.reviewId)
  } else {
    return { ok: false, error: '대상이 없습니다.' }
  }

  const { data, error } = await query
  if (error) {
    if (isMissingTable(error)) return { ok: false, error: NOT_READY_MESSAGE }
    return { ok: false, error: error.message }
  }

  const rows = (data ?? []).map((row) => {
    const member = row.member as { name?: string } | { name?: string }[] | null
    const name = Array.isArray(member) ? member[0]?.name : member?.name
    return { id: row.id as string, name: name ?? '(이름 없음)' }
  })

  const delivery = await deliverMany(db, rows, user.id)
  revalidatePath('/dashboard/lesson-reviews')
  return { ok: true, delivery, sendMode: getSendModeFromEnv() }
}

/* ───────────────────────── 설정 ───────────────────────── */

export type LessonReviewSettingsInfo = {
  ready: boolean
  autoSendEnabled: boolean
  sendMode: SendModeInfo
  templateIdConfigured: boolean
  /** Solapi 에서 조회한 템플릿 상태 (APPROVED 등) */
  templateStatus: string | null
  templateName: string | null
  templateError: string | null
}

export async function getLessonReviewSettingsInfo(): Promise<LessonReviewSettingsInfo> {
  await requireRole(['admin'])
  const db = await getDb()
  const { error } = await db.from('lesson_review_settings').select('id').limit(1)
  const ready = !error
  const autoSendEnabled = ready ? await readAutoSend(db) : false

  const templateId = process.env.SOLAPI_KAKAO_LESSON_REVIEW_TEMPLATE_ID?.trim() || null
  let templateStatus: string | null = null
  let templateName: string | null = null
  let templateError: string | null = null
  if (templateId && process.env.SOLAPI_API_KEY?.trim()) {
    const status = await getSolapiKakaoTemplateStatus(templateId)
    if (status.ok) {
      templateStatus = status.status ?? null
      templateName = status.name ?? null
    } else {
      templateError = status.error ?? null
    }
  }

  return {
    ready,
    autoSendEnabled,
    sendMode: getSendModeFromEnv(),
    templateIdConfigured: Boolean(templateId),
    templateStatus,
    templateName,
    templateError,
  }
}

export async function setLessonReviewAutoSend(
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireRole(['admin'])
  const db = await getDb()
  const { error } = await db.from('lesson_review_settings').upsert(
    {
      id: 'default',
      auto_send_enabled: Boolean(enabled),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' },
  )
  if (error) {
    if (isMissingTable(error)) return { ok: false, error: NOT_READY_MESSAGE }
    return { ok: false, error: error.message }
  }
  revalidatePath('/dashboard/lesson-reviews')
  return { ok: true }
}

/* ───────────────────────── 회원 수준 수동 지정 ───────────────────────── */

export type MemberLevelRow = { memberId: string; memberName: string; level: number; note: string }

export async function listManualMemberLevels(): Promise<MemberLevelRow[]> {
  await requireRole(['admin'])
  const db = await getDb()
  const { data, error } = await db
    .from('lesson_member_levels')
    .select('member_id, level, note, member:members(name)')
    .order('updated_at', { ascending: false })
    .limit(200)
  if (error) return []
  return (data ?? []).map((row) => {
    const member = row.member as { name?: string } | { name?: string }[] | null
    const name = Array.isArray(member) ? member[0]?.name : member?.name
    return {
      memberId: row.member_id as string,
      memberName: name ?? '(이름 없음)',
      level: Number(row.level),
      note: (row.note as string) ?? '',
    }
  })
}

export async function searchMembersForLevel(
  query: string,
): Promise<Array<{ id: string; name: string; sport: string | null }>> {
  await requireRole(['admin'])
  const q = query.trim()
  if (q.length < 1) return []
  const db = await getDb()
  const { data } = await db
    .from('members')
    .select('id, name, sport')
    .ilike('name', `%${q.replace(/[%_]/g, '')}%`)
    .order('name')
    .limit(15)
  return (data ?? []) as Array<{ id: string; name: string; sport: string | null }>
}

export async function setManualMemberLevel(
  memberId: string,
  level: number | null,
  note = '',
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireRole(['admin'])
  if (!UUID_RE.test(memberId)) return { ok: false, error: '회원 정보가 올바르지 않습니다.' }
  const db = await getDb()
  if (level == null) {
    const { error } = await db.from('lesson_member_levels').delete().eq('member_id', memberId)
    if (error) return { ok: false, error: isMissingTable(error) ? NOT_READY_MESSAGE : error.message }
  } else {
    if (!isMemberLevel(level)) return { ok: false, error: '수준은 1~5 중 하나여야 합니다.' }
    const { error } = await db.from('lesson_member_levels').upsert(
      {
        member_id: memberId,
        level,
        note: cleanText(note, 200),
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'member_id' },
    )
    if (error) return { ok: false, error: isMissingTable(error) ? NOT_READY_MESSAGE : error.message }
  }
  revalidatePath('/dashboard/lesson-reviews')
  return { ok: true }
}

/* ───────────────────────── 관리자 통계 ───────────────────────── */

export type LessonReviewDashboardRecipient = {
  id: string
  reviewId: string
  memberId: string
  memberName: string
  lessonDate: string
  levelLabel: string
  notifyStatus: NotifyStatus
  notifyAttempts: number
  notifyMode: 'mock' | 'live' | null
  notifyLastError: string | null
  notifySentAt: string | null
  viewedAt: string | null
  viewCount: number
  completedAt: string | null
  condition: 'good' | 'normal' | 'tired' | 'pain' | null
  conditionNote: string
  conditionAt: string | null
}

export type LessonReviewDashboardReview = {
  id: string
  lessonDate: string
  startTime: string | null
  instructorName: string | null
  trainingType: string
  trainingLabel: string
  intensity: LessonIntensity
  focusLabels: string[]
  closedAt: string
  recipients: LessonReviewDashboardRecipient[]
}

export type LessonReviewDashboard =
  | {
      ok: true
      days: number
      reviews: LessonReviewDashboardReview[]
      totals: {
        lessons: number
        attendees: number
        notifyTried: number
        notifySucceeded: number
        notifyRate: number | null
        viewed: number
        viewRate: number | null
        completed: number
        completionRate: number | null
      }
      recentByMember: Array<{
        memberId: string
        memberName: string
        lessonDate: string
        trainingLabel: string
        intensity: LessonIntensity
        completed: boolean
      }>
      conditionAlerts: LessonReviewDashboardRecipient[]
      unviewed: LessonReviewDashboardRecipient[]
    }
  | { ok: false; error: string; notReady?: boolean }

function pct(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null
  return Math.round((numerator / denominator) * 1000) / 10
}

export async function getLessonReviewDashboard(days = 30): Promise<LessonReviewDashboard> {
  await requireRole(['admin'])
  const db = await getDb()
  const range = Math.min(Math.max(Math.floor(days) || 30, 1), 180)
  const today = new Date()
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const since = shiftDateKey(todayKey, -range)

  const [catalog, reviewsRes] = await Promise.all([
    loadCatalog(db),
    db
      .from('lesson_reviews')
      .select('id, lesson_date, start_time, instructor_id, training_type, intensity, focus_points, closed_at')
      .gte('lesson_date', since)
      .order('lesson_date', { ascending: false })
      .order('start_time', { ascending: true })
      .limit(300),
  ])
  if (reviewsRes.error) {
    if (isMissingTable(reviewsRes.error)) return { ok: false, error: NOT_READY_MESSAGE, notReady: true }
    return { ok: false, error: reviewsRes.error.message }
  }

  const reviewRows = reviewsRes.data ?? []
  const reviewIds = reviewRows.map((row) => row.id as string)
  const instructorIds = Array.from(
    new Set(reviewRows.map((row) => row.instructor_id).filter((id): id is string => Boolean(id))),
  )

  const [membersRes, instructorsRes] = await Promise.all([
    reviewIds.length
      ? db
          .from('lesson_review_members')
          .select(
            'id, review_id, member_id, lesson_date, level, completed_at, viewed_at, view_count, condition, condition_note, condition_at, notify_status, notify_attempts, notify_mode, notify_sent_at, notify_last_error, member:members(name)',
          )
          .in('review_id', reviewIds)
      : Promise.resolve({ data: [], error: null }),
    instructorIds.length
      ? db.from('instructors').select('id, name').in('id', instructorIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  if (membersRes.error) return { ok: false, error: membersRes.error.message }

  const instructorName = new Map((instructorsRes.data ?? []).map((row) => [row.id as string, row.name as string]))
  const levelLabel = (level: number | null) => (level ? `LEVEL ${level}` : '수준 미확인')

  const recipientsByReview = new Map<string, LessonReviewDashboardRecipient[]>()
  const allRecipients: LessonReviewDashboardRecipient[] = []
  for (const row of membersRes.data ?? []) {
    const member = row.member as { name?: string } | { name?: string }[] | null
    const name = Array.isArray(member) ? member[0]?.name : member?.name
    const recipient: LessonReviewDashboardRecipient = {
      id: row.id as string,
      reviewId: row.review_id as string,
      memberId: row.member_id as string,
      memberName: name ?? '(이름 없음)',
      lessonDate: row.lesson_date as string,
      levelLabel: levelLabel((row.level as number | null) ?? null),
      notifyStatus: row.notify_status as NotifyStatus,
      notifyAttempts: Number(row.notify_attempts) || 0,
      notifyMode: (row.notify_mode as 'mock' | 'live' | null) ?? null,
      notifyLastError: (row.notify_last_error as string | null) ?? null,
      notifySentAt: (row.notify_sent_at as string | null) ?? null,
      viewedAt: (row.viewed_at as string | null) ?? null,
      viewCount: Number(row.view_count) || 0,
      completedAt: (row.completed_at as string | null) ?? null,
      condition: (row.condition as LessonReviewDashboardRecipient['condition']) ?? null,
      conditionNote: (row.condition_note as string) ?? '',
      conditionAt: (row.condition_at as string | null) ?? null,
    }
    allRecipients.push(recipient)
    const list = recipientsByReview.get(recipient.reviewId) ?? []
    list.push(recipient)
    recipientsByReview.set(recipient.reviewId, list)
  }

  const reviews: LessonReviewDashboardReview[] = reviewRows.map((row) => {
    const type = row.training_type as TrainingTypeKey
    return {
      id: row.id as string,
      lessonDate: row.lesson_date as string,
      startTime: (row.start_time as string | null) ?? null,
      instructorName: row.instructor_id ? (instructorName.get(row.instructor_id as string) ?? null) : null,
      trainingType: type,
      trainingLabel: catalog.trainingTypes[type]?.label ?? type,
      intensity: row.intensity as LessonIntensity,
      focusLabels: ((row.focus_points as string[]) ?? [])
        .filter((key): key is FocusKey => (FOCUS_KEYS as readonly string[]).includes(key))
        .map((key) => catalog.focusPoints[key]?.label ?? key),
      closedAt: row.closed_at as string,
      recipients: (recipientsByReview.get(row.id as string) ?? []).sort((a, b) =>
        a.memberName.localeCompare(b.memberName, 'ko'),
      ),
    }
  })

  const succeeded = allRecipients.filter((r) => r.notifyStatus === 'sent' || r.notifyStatus === 'mock_sent')
  const tried = allRecipients.filter((r) =>
    ['sent', 'mock_sent', 'failed', 'skipped'].includes(r.notifyStatus),
  )
  const viewed = succeeded.filter((r) => r.viewedAt)
  const completed = allRecipients.filter((r) => r.completedAt)

  const latestByMember = new Map<string, LessonReviewDashboardRecipient>()
  for (const recipient of allRecipients) {
    const current = latestByMember.get(recipient.memberId)
    if (!current || recipient.lessonDate > current.lessonDate) latestByMember.set(recipient.memberId, recipient)
  }
  const reviewById = new Map(reviews.map((r) => [r.id, r]))
  const recentByMember = Array.from(latestByMember.values())
    .map((recipient) => {
      const review = reviewById.get(recipient.reviewId)
      return {
        memberId: recipient.memberId,
        memberName: recipient.memberName,
        lessonDate: recipient.lessonDate,
        trainingLabel: review?.trainingLabel ?? '-',
        intensity: (review?.intensity ?? 'medium') as LessonIntensity,
        completed: Boolean(recipient.completedAt),
      }
    })
    .sort((a, b) => b.lessonDate.localeCompare(a.lessonDate))
    .slice(0, 50)

  const conditionAlerts = allRecipients
    .filter((r) => r.condition === 'pain' || r.condition === 'tired')
    .sort((a, b) => (b.conditionAt ?? '').localeCompare(a.conditionAt ?? ''))
    .slice(0, 50)

  const unviewed = succeeded
    .filter((r) => !r.viewedAt)
    .sort((a, b) => b.lessonDate.localeCompare(a.lessonDate))
    .slice(0, 100)

  return {
    ok: true,
    days: range,
    reviews,
    totals: {
      lessons: reviews.length,
      attendees: allRecipients.length,
      notifyTried: tried.length,
      notifySucceeded: succeeded.length,
      notifyRate: pct(succeeded.length, tried.length),
      viewed: viewed.length,
      viewRate: pct(viewed.length, succeeded.length),
      completed: completed.length,
      completionRate: pct(completed.length, allRecipients.length),
    },
    recentByMember,
    conditionAlerts,
    unviewed,
  }
}



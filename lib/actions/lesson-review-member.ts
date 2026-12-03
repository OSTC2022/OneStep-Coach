'use server'

import { revalidatePath } from 'next/cache'
import { getMemberForCurrentUser, requireAuth } from '@/lib/actions/auth'
import {
  getDb,
  isMissingTable,
  NOT_READY_MESSAGE,
  UUID_RE,
} from '@/lib/lesson-review/db'
import {
  isConditionKey,
  type ConditionKey,
  type LessonReportData,
} from '@/lib/lesson-review/types'

/**
 * 회원 본인 리포트 전용 액션.
 * - 항상 로그인한 회원의 members.id 로 필터 → 다른 회원 리포트는 열람/수정 불가
 * - 쓰기는 서비스 롤로 수행하되, 허용 컬럼(체크리스트·완료·컨디션·열람)만 갱신
 */

export type MyLessonReportSummary = {
  id: string
  lessonDate: string
  trainingLabel: string
  intensityLabel: string
  intensity: 'low' | 'medium' | 'high'
  focusLabels: string[]
  completed: boolean
  viewed: boolean
  condition: ConditionKey | null
  checklistDone: number
  checklistTotal: number
}

export type MyLessonReportDetail = {
  id: string
  lessonDate: string
  report: LessonReportData
  checklist: Record<string, boolean>
  completedAt: string | null
  condition: ConditionKey | null
  conditionNote: string
  conditionAt: string | null
  nextLessonDate: string | null
}

type Failure = { ok: false; error: string; notReady?: boolean }

async function resolveOwner(): Promise<{ memberId: string } | Failure> {
  await requireAuth()
  const member = await getMemberForCurrentUser()
  if (!member) return { ok: false, error: '연결된 회원 정보를 찾을 수 없습니다.' }
  return { memberId: member.id }
}

function summarize(row: {
  id: string
  lesson_date: string
  report: LessonReportData
  checklist: Record<string, boolean> | null
  completed_at: string | null
  viewed_at: string | null
  condition: ConditionKey | null
}): MyLessonReportSummary {
  const items = row.report.selfTraining.items
  const required = items.filter((item) => !item.optional)
  const basis = required.length > 0 ? required : items
  const checklist = row.checklist ?? {}
  return {
    id: row.id,
    lessonDate: row.lesson_date,
    trainingLabel: row.report.trainingType.label,
    intensityLabel: row.report.intensityLabel,
    intensity: row.report.intensity,
    focusLabels: row.report.focus.map((f) => f.label),
    completed: Boolean(row.completed_at),
    viewed: Boolean(row.viewed_at),
    condition: row.condition,
    checklistDone: basis.filter((item) => checklist[item.id]).length,
    checklistTotal: basis.length,
  }
}

export async function getMyLessonReports(): Promise<
  { ok: true; reports: MyLessonReportSummary[]; unread: number } | Failure
> {
  const owner = await resolveOwner()
  if ('ok' in owner) return owner
  const db = await getDb()
  const { data, error } = await db
    .from('lesson_review_members')
    .select('id, lesson_date, report, checklist, completed_at, viewed_at, condition')
    .eq('member_id', owner.memberId)
    .order('lesson_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(60)
  if (error) {
    if (isMissingTable(error)) return { ok: false, error: NOT_READY_MESSAGE, notReady: true }
    return { ok: false, error: '레슨 기록을 불러오지 못했습니다.' }
  }
  const reports = (data ?? []).map((row) => summarize(row as never))
  return { ok: true, reports, unread: reports.filter((r) => !r.viewed).length }
}

/** 마이페이지 배너용 — 테이블이 없거나 회원이 아니면 0 */
export async function getMyLessonReportBadge(): Promise<{ total: number; unread: number }> {
  try {
    const owner = await resolveOwner()
    if ('ok' in owner) return { total: 0, unread: 0 }
    const db = await getDb()
    const [all, unread] = await Promise.all([
      db
        .from('lesson_review_members')
        .select('id', { count: 'exact', head: true })
        .eq('member_id', owner.memberId),
      db
        .from('lesson_review_members')
        .select('id', { count: 'exact', head: true })
        .eq('member_id', owner.memberId)
        .is('viewed_at', null),
    ])
    if (all.error || unread.error) return { total: 0, unread: 0 }
    return { total: all.count ?? 0, unread: unread.count ?? 0 }
  } catch {
    return { total: 0, unread: 0 }
  }
}

export async function getMyLessonReport(
  reportId: string,
): Promise<{ ok: true; detail: MyLessonReportDetail } | Failure> {
  if (!UUID_RE.test(reportId)) return { ok: false, error: '리포트를 찾을 수 없습니다.' }
  const owner = await resolveOwner()
  if ('ok' in owner) return owner
  const db = await getDb()

  const { data, error } = await db
    .from('lesson_review_members')
    .select(
      'id, lesson_date, report, checklist, completed_at, viewed_at, view_count, condition, condition_note, condition_at, next_lesson_date',
    )
    .eq('id', reportId)
    .eq('member_id', owner.memberId)
    .maybeSingle()
  if (error) {
    if (isMissingTable(error)) return { ok: false, error: NOT_READY_MESSAGE, notReady: true }
    return { ok: false, error: '리포트를 불러오지 못했습니다.' }
  }
  if (!data) return { ok: false, error: '리포트를 찾을 수 없습니다.' }

  // 열람 기록
  const nowIso = new Date().toISOString()
  await db
    .from('lesson_review_members')
    .update({
      viewed_at: data.viewed_at ?? nowIso,
      view_count: (Number(data.view_count) || 0) + 1,
    })
    .eq('id', reportId)
    .eq('member_id', owner.memberId)

  return {
    ok: true,
    detail: {
      id: data.id as string,
      lessonDate: data.lesson_date as string,
      report: data.report as LessonReportData,
      checklist: (data.checklist as Record<string, boolean>) ?? {},
      completedAt: (data.completed_at as string | null) ?? null,
      condition: (data.condition as ConditionKey | null) ?? null,
      conditionNote: (data.condition_note as string) ?? '',
      conditionAt: (data.condition_at as string | null) ?? null,
      nextLessonDate: (data.next_lesson_date as string | null) ?? null,
    },
  }
}

async function loadOwnedRow(reportId: string, memberId: string) {
  const db = await getDb()
  const { data, error } = await db
    .from('lesson_review_members')
    .select('id, report, checklist, completed_at')
    .eq('id', reportId)
    .eq('member_id', memberId)
    .maybeSingle()
  return { db, row: data, error }
}

export async function toggleLessonChecklistItem(
  reportId: string,
  itemId: string,
  checked: boolean,
): Promise<{ ok: true; checklist: Record<string, boolean> } | Failure> {
  if (!UUID_RE.test(reportId)) return { ok: false, error: '리포트를 찾을 수 없습니다.' }
  const owner = await resolveOwner()
  if ('ok' in owner) return owner
  const { db, row } = await loadOwnedRow(reportId, owner.memberId)
  if (!row) return { ok: false, error: '리포트를 찾을 수 없습니다.' }

  const report = row.report as LessonReportData
  if (!report.selfTraining.items.some((item) => item.id === itemId)) {
    return { ok: false, error: '체크할 수 없는 항목입니다.' }
  }
  const checklist = { ...((row.checklist as Record<string, boolean>) ?? {}), [itemId]: Boolean(checked) }
  const { error } = await db
    .from('lesson_review_members')
    .update({ checklist, updated_at: new Date().toISOString() })
    .eq('id', reportId)
    .eq('member_id', owner.memberId)
  if (error) return { ok: false, error: '저장하지 못했습니다. 다시 시도해 주세요.' }
  return { ok: true, checklist }
}

export async function setLessonReportCompleted(
  reportId: string,
  completed: boolean,
): Promise<{ ok: true; completedAt: string | null } | Failure> {
  if (!UUID_RE.test(reportId)) return { ok: false, error: '리포트를 찾을 수 없습니다.' }
  const owner = await resolveOwner()
  if ('ok' in owner) return owner
  const { db, row } = await loadOwnedRow(reportId, owner.memberId)
  if (!row) return { ok: false, error: '리포트를 찾을 수 없습니다.' }

  const completedAt = completed ? new Date().toISOString() : null
  const { error } = await db
    .from('lesson_review_members')
    .update({ completed_at: completedAt, updated_at: new Date().toISOString() })
    .eq('id', reportId)
    .eq('member_id', owner.memberId)
  if (error) return { ok: false, error: '저장하지 못했습니다. 다시 시도해 주세요.' }
  revalidatePath('/dashboard/my/lessons')
  return { ok: true, completedAt }
}

export async function registerLessonReportCondition(
  reportId: string,
  condition: string,
  note = '',
): Promise<{ ok: true; condition: ConditionKey; conditionAt: string } | Failure> {
  if (!UUID_RE.test(reportId)) return { ok: false, error: '리포트를 찾을 수 없습니다.' }
  if (!isConditionKey(condition)) return { ok: false, error: '컨디션을 선택해 주세요.' }
  const owner = await resolveOwner()
  if ('ok' in owner) return owner
  const { db, row } = await loadOwnedRow(reportId, owner.memberId)
  if (!row) return { ok: false, error: '리포트를 찾을 수 없습니다.' }

  const conditionAt = new Date().toISOString()
  const { error } = await db
    .from('lesson_review_members')
    .update({
      condition,
      condition_note: note.trim().slice(0, 300),
      condition_at: conditionAt,
      updated_at: conditionAt,
    })
    .eq('id', reportId)
    .eq('member_id', owner.memberId)
  if (error) return { ok: false, error: '저장하지 못했습니다. 다시 시도해 주세요.' }
  revalidatePath('/dashboard/lesson-reviews')
  return { ok: true, condition, conditionAt }
}

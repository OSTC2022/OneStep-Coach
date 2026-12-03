import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { buildDefaultCatalog, mergeCatalog } from './content'
import type {
  ContentCatalog,
  FocusPointContent,
  LessonIntensity,
  LessonReportData,
  NotifyStatus,
  TrainingTypeContent,
} from './types'

export const CENTER_ID = 'default'

/** 신규 테이블이 아직 없을 때(Postgres 42P01 / PostgREST PGRST205) */
export function isMissingTable(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /could not find the table|does not exist/i.test(error.message ?? '')
  )
}

export const NOT_READY_MESSAGE =
  '레슨 리포트 테이블이 아직 없습니다. supabase/add-lesson-review-system.sql 을 Supabase SQL Editor에서 실행해 주세요.'

/** 서비스 롤이 있으면 사용(RLS 우회 — 서버 액션에서 권한 확인 후에만 호출) */
export async function getDb(): Promise<SupabaseClient> {
  try {
    return createServiceRoleClient()
  } catch {
    return createClient()
  }
}

export function getServiceDbOrNull(): SupabaseClient | null {
  try {
    return createServiceRoleClient()
  } catch {
    return null
  }
}

export type ReviewMemberRow = {
  id: string
  review_id: string
  member_id: string
  lesson_id: string | null
  lesson_occurrence_key: string
  lesson_date: string
  level: number | null
  next_lesson_date: string | null
  report: LessonReportData
  checklist: Record<string, boolean>
  completed_at: string | null
  viewed_at: string | null
  view_count: number
  condition: 'good' | 'normal' | 'tired' | 'pain' | null
  condition_note: string
  condition_at: string | null
  notify_status: NotifyStatus
  notify_attempts: number
  notify_mode: 'mock' | 'live' | null
  notify_claimed_at: string | null
  notify_sent_at: string | null
  notify_last_error: string | null
  notify_idempotency_key: string
  created_at: string
  updated_at: string
}

export type ReviewRow = {
  id: string
  center_id: string
  group_key: string
  lesson_date: string
  start_time: string | null
  instructor_id: string | null
  training_type: string
  intensity: LessonIntensity
  focus_points: string[]
  actual_content: string
  coach_comment: string
  self_training_override: string
  closed_by: string | null
  closed_at: string
}

/** 콘텐츠 카탈로그 = 기본값 + DB 행(있을 때) */
export async function loadCatalog(db: SupabaseClient): Promise<ContentCatalog> {
  const base = buildDefaultCatalog()
  try {
    const [types, focus] = await Promise.all([
      db.from('lesson_training_types').select('*').eq('is_active', true),
      db.from('lesson_focus_points').select('*').eq('is_active', true),
    ])
    if (types.error || focus.error) return base
    return mergeCatalog(base, {
      trainingTypes: (types.data ?? []).map(
        (row): Omit<Partial<TrainingTypeContent>, 'key'> & { key: string } => ({
          key: String(row.key),
          label: row.label ?? undefined,
          description: row.description ?? undefined,
          purpose: row.purpose ?? undefined,
          effects: Array.isArray(row.effects) && row.effects.length ? row.effects : undefined,
          soloCautions:
            Array.isArray(row.solo_cautions) && row.solo_cautions.length
              ? row.solo_cautions
              : undefined,
          defaultIntensity: row.default_intensity ?? undefined,
        }),
      ),
      focusPoints: (focus.data ?? []).map(
        (row): Omit<Partial<FocusPointContent>, 'key'> & { key: string } => ({
          key: String(row.key),
          label: row.label ?? undefined,
          reviewPoint: row.review_point ?? undefined,
          soloTip: row.solo_tip ?? undefined,
          drill: row.drill_label
            ? {
                label: row.drill_label,
                detail: row.drill_detail ?? '',
                durationMin: Number(row.drill_minutes) || 5,
              }
            : undefined,
        }),
      ),
    })
  } catch {
    return base
  }
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function shiftDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export function isDateKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


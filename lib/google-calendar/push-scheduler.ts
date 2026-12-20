import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import {
  deleteLessonsFromGoogle,
  pushLessonsToGoogle,
  type GoogleLessonDeleteSnapshot,
} from '@/lib/google-calendar/push'
import { recordGoogleAppDeletions } from '@/lib/google-calendar/deleted-events'
import { isGoogleOAuthTokenRevoked } from '@/lib/google-calendar/errors'
import { recordGoogleCalendarAuthFailure } from '@/lib/google-calendar/sync'

function normalizeLessonIds(lessonIds: string | string[]): string[] {
  return (Array.isArray(lessonIds) ? lessonIds : [lessonIds]).filter(Boolean)
}

/** Supabase 저장 직후 Google에 즉시 반영하고, 실패하면 pending/failed로 남겨 재시도한다. */
export async function scheduleGoogleLessonPush(lessonIds: string | string[]) {
  const ids = normalizeLessonIds(lessonIds)
  if (!ids.length) return
  await runGoogleLessonPush(ids)
}

/** 반복·예외 수업 저장 직후 app_modified_at 갱신 + Google 즉시 푸시 */
export async function touchAndScheduleGoogleLessonPush(
  lessonIds: string | string[],
  supabase?: SupabaseClient,
) {
  const ids = normalizeLessonIds(lessonIds)
  if (!ids.length) return

  const client = supabase ?? createServiceRoleClient()
  const touchedAt = touchAppModifiedAt()

  const { error } = await client
    .from('lessons')
    .update({
      app_modified_at: touchedAt,
      sync_origin: 'app',
    })
    .in('id', ids)

  if (error && !error.message.includes('app_modified_at')) {
    console.warn('[google-calendar] touch before push failed:', error.message)
  }

  await scheduleGoogleLessonPush(ids)
}

/** @deprecated scheduleGoogleLessonPush 사용 — 동기 push가 필요한 경우만 */
export async function awaitGoogleLessonPush(lessonIds: string | string[]) {
  await runGoogleLessonPush(lessonIds)
}

export async function runGoogleLessonPush(lessonIds: string | string[]) {
  const ids = normalizeLessonIds(lessonIds)
  if (!ids.length) return
  try {
    await pushLessonsToGoogle(ids)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error)
    console.error('[google-calendar] push failed:', message)
    if (isGoogleOAuthTokenRevoked(error)) {
      await recordGoogleCalendarAuthFailure(error).catch(() => {})
    }
    if (
      message.includes('쓰기 권한') ||
      message.includes('403') ||
      message.includes('insufficient')
    ) {
      console.error(
        '[google-calendar] Google 계정을 설정에서 다시 연결해 주세요 (calendar 쓰기 권한 필요).',
      )
    }
  }
}

export async function runGoogleLessonDeletes(
  snapshots: GoogleLessonDeleteSnapshot[],
) {
  if (!snapshots.length) return
  try {
    await deleteLessonsFromGoogle(snapshots)
  } catch (error) {
    console.error(
      '[google-calendar] delete failed:',
      error instanceof Error ? error.message : error,
    )
  }
}

export async function scheduleGoogleLessonDeletes(
  snapshots: GoogleLessonDeleteSnapshot[],
) {
  if (!snapshots.length) return
  await recordGoogleAppDeletions(
    snapshots.map((snapshot) => ({
      lessonId: snapshot.id,
      googleEventId: snapshot.google_event_id,
      googleCalendarId: snapshot.google_calendar_id,
      occurrenceDate: null,
      recurringMasterId: snapshot.recurring_master_id ?? null,
    })),
  )
  await runGoogleLessonDeletes(snapshots)
}

export async function recordGoogleOccurrenceDeletion(input: {
  masterId: string
  occurrenceDate: string
  googleEventId?: string | null
  googleCalendarId?: string | null
}) {
  await recordGoogleAppDeletions([
    {
      lessonId: input.masterId,
      googleEventId: input.googleEventId ?? null,
      googleCalendarId: input.googleCalendarId ?? null,
      occurrenceDate: input.occurrenceDate,
      recurringMasterId: input.masterId,
    },
  ])
}

export function touchAppModifiedAt(): string {
  return new Date().toISOString()
}

export async function loadGoogleDeleteSnapshots(
  supabase: SupabaseClient,
  lessonIds: string[],
): Promise<GoogleLessonDeleteSnapshot[]> {
  const ids = [...new Set(lessonIds.filter(Boolean))]
  if (!ids.length) return []

  const { data, error } = await supabase
    .from('lessons')
    .select(
      'id, google_event_id, google_calendar_id, google_account_id, event_type, session_deducted, lesson_date, recurring_master_id',
    )
    .in('id', ids)

  if (error) {
    const fallback = await supabase
      .from('lessons')
      .select('id, google_event_id, google_calendar_id, google_account_id, event_type, session_deducted, lesson_date')
      .in('id', ids)
    return (fallback.data ?? []).map((row) => ({
      id: String(row.id),
      google_event_id: (row.google_event_id as string | null) ?? null,
      google_calendar_id: (row.google_calendar_id as string | null) ?? null,
      google_account_id: (row.google_account_id as string | null) ?? null,
      event_type: (row.event_type as string | null) ?? null,
      session_deducted: Boolean(row.session_deducted),
      lesson_date: (row.lesson_date as string | null) ?? null,
    }))
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    google_event_id: (row.google_event_id as string | null) ?? null,
    google_calendar_id: (row.google_calendar_id as string | null) ?? null,
    google_account_id: (row.google_account_id as string | null) ?? null,
    event_type: (row.event_type as string | null) ?? null,
    session_deducted: Boolean(row.session_deducted),
    lesson_date: (row.lesson_date as string | null) ?? null,
    recurring_master_id: (row.recurring_master_id as string | null) ?? null,
  }))
}

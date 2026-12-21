import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { isGoogleCalendarConfigured } from '@/lib/google-calendar/config'
import { getKstDateKey, shiftDateKey } from '@/lib/date'
import {
  deleteLessonFromGoogleSnapshot,
  pushLessonsToGoogle,
} from '@/lib/google-calendar/push'
import { getGoogleCalendarSyncRow } from '@/lib/google-calendar/sync'

// 오래 전 실패 행을 매번 재시도하지 않도록 최근 30일 이내 수업만 재푸시한다.
const RETRY_WINDOW_DAYS_BACK = 30

function isMissingSyncColumn(error: { message?: string } | null): boolean {
  if (!error?.message) return false
  const msg = error.message
  return (
    msg.includes('sync_origin') ||
    msg.includes('app_modified_at') ||
    msg.includes('google_event_id') ||
    msg.includes('google_push_status')
  )
}

async function retryPendingDeletes(limit: number): Promise<number> {
  const supabase = createServiceRoleClient()
  const { data, error } = await supabase
    .from('google_calendar_push_deletes')
    .select('lesson_id, google_event_id, google_calendar_id, google_account_id, last_error')
    .order('updated_at', { ascending: true })
    .limit(limit)

  if (error || !data?.length) return 0

  let retried = 0
  for (const row of data) {
    const lastError = 'last_error' in row ? String((row as { last_error?: string | null }).last_error ?? '') : ''
    if (lastError.startsWith('deleted_in_app:') && !lastError.includes('|')) continue
    try {
      await deleteLessonFromGoogleSnapshot({
        id: String(row.lesson_id),
        google_event_id: String(row.google_event_id),
        google_calendar_id: String(row.google_calendar_id),
        google_account_id: row.google_account_id ? String(row.google_account_id) : null,
      })
      retried += 1
    } catch (deleteError) {
      console.warn(
        '[google-calendar] queued delete retry failed',
        row.lesson_id,
        deleteError instanceof Error ? deleteError.message : deleteError,
      )
    }
  }
  return retried
}

/** DB에 저장됐지만 Google에 아직 반영되지 않은 앱 수업 재푸시 */
export async function pushPendingGoogleLessons(limit = 40): Promise<number> {
  if (!isGoogleCalendarConfigured()) return 0

  const row = await getGoogleCalendarSyncRow()
  if (!row?.sync_enabled || !row.refresh_token || !row.calendar_id) return 0

  const supabase = createServiceRoleClient()
  const ids = new Set<string>()
  const retrySinceDate = shiftDateKey(getKstDateKey(), -RETRY_WINDOW_DAYS_BACK)

  const failed = await supabase
    .from('lessons')
    .select('id')
    .in('google_push_status', ['pending', 'failed'])
    .eq('session_deducted', false)
    .neq('attendance_status', 'cancelled')
    .neq('event_status', 'cancelled')
    .gte('lesson_date', retrySinceDate)
    .order('google_push_attempted_at', { ascending: true })
    .limit(limit)

  if (!failed.error) {
    for (const item of failed.data ?? []) {
      if (item.id) ids.add(String(item.id))
    }
  } else if (failed.error.message.includes('event_status')) {
    const fallbackFailed = await supabase
      .from('lessons')
      .select('id')
      .in('google_push_status', ['pending', 'failed'])
      .eq('session_deducted', false)
      .gte('lesson_date', retrySinceDate)
      .order('google_push_attempted_at', { ascending: true })
      .limit(limit)
    for (const item of fallbackFailed.data ?? []) {
      if (item.id) ids.add(String(item.id))
    }
  }

  if (ids.size < limit) {
    let query = supabase
      .from('lessons')
      .select('id')
      .is('google_event_id', null)
      .eq('session_deducted', false)
      .neq('event_type', 'materialized')
      .neq('attendance_status', 'cancelled')
      .gte('lesson_date', retrySinceDate)
      .order('created_at', { ascending: false })
      .limit(limit - ids.size)

    const withOrigin = await query.eq('sync_origin', 'app')
    let rows = withOrigin.data
    if (withOrigin.error && isMissingSyncColumn(withOrigin.error)) {
      const fallback = await supabase
        .from('lessons')
        .select('id')
        .is('google_event_id', null)
        .eq('session_deducted', false)
        .gte('lesson_date', retrySinceDate)
        .order('created_at', { ascending: false })
        .limit(limit - ids.size)
      rows = fallback.data
    }
    for (const item of rows ?? []) {
      if (item.id) ids.add(String(item.id))
    }
  }

  const lessonIds = [...ids]
  if (lessonIds.length) {
    await pushLessonsToGoogle(lessonIds)
  }

  const deleted = await retryPendingDeletes(Math.max(10, limit - lessonIds.length))
  return lessonIds.length + deleted
}

export async function countPendingGooglePushes(): Promise<number> {
  const supabase = createServiceRoleClient()
  let total = 0

  const failed = await supabase
    .from('lessons')
    .select('id', { count: 'exact', head: true })
    .in('google_push_status', ['pending', 'failed'])
    .neq('attendance_status', 'cancelled')
    .neq('event_status', 'cancelled')
  if (!failed.error) total += failed.count ?? 0

  const unlinked = await supabase
    .from('lessons')
    .select('id', { count: 'exact', head: true })
    .is('google_event_id', null)
    .eq('sync_origin', 'app')
    .eq('session_deducted', false)
    .neq('attendance_status', 'cancelled')
    .neq('event_status', 'cancelled')
    .or('google_push_status.is.null,google_push_status.eq.synced')
  if (!unlinked.error) {
    total += unlinked.count ?? 0
  } else {
    const fallback = await supabase
      .from('lessons')
      .select('id', { count: 'exact', head: true })
      .is('google_event_id', null)
      .eq('sync_origin', 'app')
      .eq('session_deducted', false)
    if (!fallback.error) total += fallback.count ?? 0
  }

  const deletes = await supabase
    .from('google_calendar_push_deletes')
    .select('id', { count: 'exact', head: true })
  if (!deletes.error) total += deletes.count ?? 0

  return total
}

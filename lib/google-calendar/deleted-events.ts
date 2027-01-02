import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { GOOGLE_LESSON_ID_PROPERTY } from '@/lib/google-calendar/config'
import { parseGoogleEventDateTime } from '@/lib/google-calendar/event-mapper'
import type { GoogleCalendarEvent } from '@/lib/google-calendar/types'

const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000
export const APP_DELETE_TOMBSTONE_PREFIX = 'deleted_in_app:'

export type GoogleAppDeletionRecord = {
  lessonId: string
  googleEventId?: string | null
  googleCalendarId?: string | null
  occurrenceDate?: string | null
  recurringMasterId?: string | null
}

export type GoogleAppDeletionIndex = {
  eventIds: Set<string>
  lessonIds: Set<string>
  occurrenceKeys: Set<string>
}

function emptyIndex(): GoogleAppDeletionIndex {
  return {
    eventIds: new Set(),
    lessonIds: new Set(),
    occurrenceKeys: new Set(),
  }
}

function occurrenceKey(masterId: string, occurrenceDate: string): string {
  return `${masterId}|${occurrenceDate}`
}

function isMissingTable(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false
  const message = error.message ?? ''
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    message.includes('google_deleted_events') ||
    message.includes('does not exist') ||
    message.includes('Could not find the table')
  )
}

function fallbackLessonId(record: GoogleAppDeletionRecord): string {
  if (record.occurrenceDate && record.recurringMasterId) {
    return `occ:${record.recurringMasterId}:${record.occurrenceDate}`
  }
  if (record.occurrenceDate) {
    return `occ:${record.lessonId}:${record.occurrenceDate}`
  }
  return record.lessonId
}

function fallbackEventId(record: GoogleAppDeletionRecord): string {
  if (record.googleEventId) return record.googleEventId
  return fallbackLessonId(record)
}

async function writeFallbackTombstone(record: GoogleAppDeletionRecord): Promise<void> {
  const calendarId = record.googleCalendarId || 'app'
  const supabase = createServiceRoleClient()
  const { error } = await supabase.from('google_calendar_push_deletes').upsert(
    {
      lesson_id: fallbackLessonId(record),
      google_event_id: fallbackEventId(record),
      google_calendar_id: calendarId,
      last_error: `${APP_DELETE_TOMBSTONE_PREFIX}${record.lessonId}`,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'google_calendar_id,google_event_id' },
  )
  if (error && !error.message.includes('google_calendar_push_deletes')) {
    console.warn('[google-calendar] tombstone fallback write failed:', error.message)
  }
}

export async function recordGoogleAppDeletions(
  records: GoogleAppDeletionRecord[],
): Promise<void> {
  const unique = records.filter((record) => record.lessonId)
  if (!unique.length) return

  const supabase = createServiceRoleClient()
  const now = new Date().toISOString()
  let tableMissing = false

  for (const record of unique) {
    if (tableMissing) {
      await writeFallbackTombstone(record)
      continue
    }

    const row = {
      lesson_id: record.lessonId,
      google_event_id: record.googleEventId ?? null,
      google_calendar_id: record.googleCalendarId ?? null,
      occurrence_date: record.occurrenceDate ?? null,
      recurring_master_id: record.recurringMasterId ?? null,
      deleted_in_app_at: now,
    }

    const { error } = await supabase.from('google_deleted_events').insert(row)
    if (!error) continue
    if (isMissingTable(error)) {
      tableMissing = true
      await writeFallbackTombstone(record)
      continue
    }
    if (error.code === '23505' || error.message.includes('duplicate')) {
      continue
    }
    console.warn('[google-calendar] tombstone write failed:', error.message)
    await writeFallbackTombstone(record)
  }
}

/**
 * 앱이 스스로 지운 Google 이벤트(캘린더 이동 후 원본 삭제·중복 정리)의 에코 웹훅을 무시하기 위한 기록.
 * lesson_id 는 실제 레슨 id가 아닌 `selfdel:<eventId>` 라서 어떤 수업도 차단하지 않고,
 * event id 로만 취소 이벤트를 무시한다.
 */
export async function recordGoogleSelfDeletedEvents(
  events: Array<{ googleEventId?: string | null; googleCalendarId?: string | null }>,
): Promise<void> {
  const records = (events ?? [])
    .map((item) => {
      const googleEventId = item.googleEventId?.trim() ?? ''
      return {
        lessonId: googleEventId ? `selfdel:${googleEventId}` : '',
        googleEventId,
        googleCalendarId: item.googleCalendarId ?? null,
      }
    })
    .filter((item) => item.lessonId && item.googleEventId)
  if (!records.length) return
  try {
    await recordGoogleAppDeletions(records)
  } catch (error) {
    console.warn(
      '[google-calendar] self-delete tombstone write failed:',
      error instanceof Error ? error.message : error,
    )
  }
}

function addFallbackRow(
  index: GoogleAppDeletionIndex,
  row: { lesson_id?: string | null; google_event_id?: string | null; last_error?: string | null },
) {
  const lessonId = row.lesson_id ? String(row.lesson_id) : ''
  const eventId = row.google_event_id ? String(row.google_event_id) : ''
  if (eventId && !eventId.startsWith('occ:')) index.eventIds.add(eventId)
  if (lessonId.startsWith('occ:')) {
    const [, masterId, date] = lessonId.split(':')
    if (masterId && date) index.occurrenceKeys.add(occurrenceKey(masterId, date))
    return
  }
  if (lessonId) index.lessonIds.add(lessonId)
  const error = row.last_error ?? ''
  if (error.startsWith(APP_DELETE_TOMBSTONE_PREFIX)) {
    const deletedLessonId = error.slice(APP_DELETE_TOMBSTONE_PREFIX.length)
    if (deletedLessonId) index.lessonIds.add(deletedLessonId)
  }
}

export async function loadGoogleAppDeletionIndex(): Promise<GoogleAppDeletionIndex> {
  const index = emptyIndex()
  const supabase = createServiceRoleClient()
  const since = new Date(Date.now() - TOMBSTONE_TTL_MS).toISOString()

  const deleted = await supabase
    .from('google_deleted_events')
    .select('lesson_id, google_event_id, occurrence_date, recurring_master_id')
    .gte('deleted_in_app_at', since)

  if (!deleted.error) {
    for (const row of deleted.data ?? []) {
      if (row.google_event_id) index.eventIds.add(String(row.google_event_id))
      const lessonId = row.lesson_id ? String(row.lesson_id) : ''
      const masterId = row.recurring_master_id ? String(row.recurring_master_id) : ''
      if (row.occurrence_date && masterId) {
        index.occurrenceKeys.add(occurrenceKey(masterId, String(row.occurrence_date)))
        continue
      }
      if (lessonId) index.lessonIds.add(lessonId)
    }
  } else if (!isMissingTable(deleted.error)) {
    console.warn('[google-calendar] tombstone read failed:', deleted.error.message)
  }

  const fallback = await supabase
    .from('google_calendar_push_deletes')
    .select('lesson_id, google_event_id, last_error')
    .gte('updated_at', since)

  if (!fallback.error) {
    for (const row of fallback.data ?? []) {
      addFallbackRow(index, row)
    }
  }

  return index
}

export function googleEventLessonId(event: GoogleCalendarEvent): string | null {
  const value = event.extendedProperties?.private?.[GOOGLE_LESSON_ID_PROPERTY]
  return value?.trim() ? value.trim() : null
}

export function googleEventOccurrenceDate(event: GoogleCalendarEvent): string | null {
  const schedule = parseGoogleEventDateTime({
    ...event,
    start: event.originalStartTime ?? event.start,
  })
  return schedule?.lessonDate ?? null
}

export function isGoogleEventBlockedByAppDeletion(
  event: GoogleCalendarEvent,
  index: GoogleAppDeletionIndex,
  masterLessonId?: string | null,
): boolean {
  if (event.id && index.eventIds.has(event.id)) return true

  const lessonId = googleEventLessonId(event)
  if (lessonId && index.lessonIds.has(lessonId)) return true
  if (masterLessonId && index.lessonIds.has(masterLessonId)) return true

  const occurrenceDate = googleEventOccurrenceDate(event)
  if (!occurrenceDate) return false

  if (lessonId && index.occurrenceKeys.has(occurrenceKey(lessonId, occurrenceDate))) {
    return true
  }
  if (
    masterLessonId &&
    index.occurrenceKeys.has(occurrenceKey(masterLessonId, occurrenceDate))
  ) {
    return true
  }
  return false
}

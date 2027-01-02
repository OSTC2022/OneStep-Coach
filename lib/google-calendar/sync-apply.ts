import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import type { MemberLookup } from '@/lib/google-calendar/member-matcher'
import { googleRecurrenceGroupId } from '@/lib/lesson-slot-utils'
import {
  googleRecurrenceToPattern,
  isGoogleRecurrenceException,
  isGoogleRecurringMaster,
  parseGoogleOriginalStartIso,
  shouldSkipGoogleExpandedInstance,
} from '@/lib/calendar-recurrence/google-sync-mapper'
import { addExdateToRecurrence } from '@/lib/calendar-recurrence/expand-lessons'
import {
  filterOccurrenceRowsForGoogleCancel,
  findActiveSlotSiblingRows,
  isCancelledEventStaleByLessonId,
  isRowOwnedByOtherGoogleEvent,
} from '@/lib/google-calendar/cancel-guard'
import {
  isGoogleEventCancelled,
  normalizeGoogleEventTitle,
  parseGoogleEventDateTime,
} from '@/lib/google-calendar/event-mapper'
import {
  googleEventUpdatedAt,
  preserveInstructorOnGoogleSync,
  shouldApplyGoogleEvent,
} from '@/lib/google-calendar/sync-conflict'
import { logGoogleSyncConsolidationStart } from '@/lib/google-calendar/sync-consolidation-log'
import {
  buildGoogleMirrorPayload,
  shouldApplyGoogleContentFromGoogle,
  shouldUpdateGoogleMirror,
} from '@/lib/google-calendar/sync-mirror'
import { GOOGLE_LESSON_ID_PROPERTY } from '@/lib/google-calendar/config'
import {
  googleEventLessonId,
  isGoogleEventBlockedByAppDeletion,
  loadGoogleAppDeletionIndex,
  type GoogleAppDeletionIndex,
} from '@/lib/google-calendar/deleted-events'
import type { GoogleCalendarEvent, GoogleCalendarSyncResult } from '@/lib/google-calendar/types'

export const MAX_EVENTS_PER_SYNC = 100
const BULK_UPSERT_SIZE = 50
const APPLY_BATCH_SIZE = 100

const GOOGLE_PENDING_MEMBER_NOTE =
  '[구글 캘린더] 회원 자동 연결 실패 — 캘린더에서 회원을 지정해 주세요.'

export function preserveLinkedMemberOnGoogleSync(
  payload: Record<string, unknown>,
  existingMemberId?: string | null,
): Record<string, unknown> {
  if (!existingMemberId) return payload

  const next: Record<string, unknown> = {
    ...payload,
    member_id: existingMemberId,
    title: null,
    google_sync_status: null,
  }

  if (next.special_note === GOOGLE_PENDING_MEMBER_NOTE) {
    next.special_note = null
  }

  return next
}

async function bulkUpsertLessonRows(
  supabase: ReturnType<typeof createServiceRoleClient>,
  rows: Record<string, unknown>[],
  options?: {
    googleAccountId?: string
    googleCalendarId?: string
  },
): Promise<void> {
  if (rows.length === 0) return

  let rowsToWrite = rows
  if (options?.googleAccountId && options.googleCalendarId) {
    const eventIds = rows
      .map((row) => row.google_event_id as string | undefined)
      .filter(Boolean) as string[]
    if (eventIds.length) {
      const linked = await loadExistingByGoogleEventId(supabase, eventIds, {
        googleAccountId: options.googleAccountId,
        googleCalendarId: options.googleCalendarId,
      })
      rowsToWrite = rows.map((row) => {
        const googleEventId = row.google_event_id as string | undefined
        if (!googleEventId) return row
        return preserveLinkedMemberOnGoogleSync(row, linked.get(googleEventId)?.member_id)
      })
    }
  }

  for (let offset = 0; offset < rowsToWrite.length; offset += BULK_UPSERT_SIZE) {
    const chunk = rowsToWrite.slice(offset, offset + BULK_UPSERT_SIZE)
    const { error } = await supabase.from('lessons').upsert(chunk, {
      onConflict: 'google_account_id,google_calendar_id,google_event_id',
    })

    if (error) {
      if (
        error.message.includes('google_account_id') ||
        error.message.includes('on_conflict') ||
        error.code === '42P10'
      ) {
        for (const row of chunk) {
          await upsertGoogleLessonRow(
            supabase,
            row,
            row.google_account_id as string,
            row.google_calendar_id as string,
          )
        }
        continue
      }
      throw new Error(error.message)
    }
  }
}

type ExistingLesson = {
  id: string
  session_deducted: boolean
  google_event_id?: string | null
  google_calendar_id?: string | null
  event_type?: string | null
  member_id?: string | null
  instructor_id?: string | null
  app_modified_at?: string | null
  google_event_updated_at?: string | null
  sync_origin?: string | null
  attendance_status?: string | null
  event_status?: string | null
  lesson_sessions?: Array<{ checked_in_at?: string | null }> | null
}

const EXISTING_LESSON_SELECT =
  'id, google_event_id, google_calendar_id, google_account_id, session_deducted, event_type, member_id, instructor_id, app_modified_at, google_event_updated_at, sync_origin, attendance_status, event_status, lesson_sessions(checked_in_at)'

function mapExistingLesson(row: {
  id: string
  google_event_id?: string | null
  google_calendar_id?: string | null
  session_deducted?: boolean | null
  event_type?: string | null
  member_id?: string | null
  instructor_id?: string | null
  app_modified_at?: string | null
  google_event_updated_at?: string | null
  sync_origin?: string | null
  attendance_status?: string | null
  event_status?: string | null
  lesson_sessions?: Array<{ checked_in_at?: string | null }> | null
}): ExistingLesson {
  return {
    id: row.id,
    session_deducted: Boolean(row.session_deducted),
    google_event_id: row.google_event_id,
    google_calendar_id: row.google_calendar_id,
    event_type: row.event_type,
    member_id: row.member_id,
    instructor_id: row.instructor_id,
    app_modified_at: row.app_modified_at,
    google_event_updated_at: row.google_event_updated_at,
    sync_origin: row.sync_origin,
    attendance_status: row.attendance_status,
    event_status: row.event_status,
    lesson_sessions: row.lesson_sessions,
  }
}

function lessonCalendarMatches(
  rowCalendarId: string | null | undefined,
  requestedCalendarId: string | null | undefined,
): boolean {
  if (!requestedCalendarId) return true
  if (!rowCalendarId) return true
  return rowCalendarId === requestedCalendarId
}

export async function loadExistingByGoogleEventId(
  supabase: ReturnType<typeof createServiceRoleClient>,
  googleEventIds: string[],
  options?: {
    googleAccountId?: string | null
    googleCalendarId?: string | null
  },
): Promise<Map<string, ExistingLesson>> {
  const map = new Map<string, ExistingLesson>()
  if (googleEventIds.length === 0) return map

  const chunkSize = 200
  for (let offset = 0; offset < googleEventIds.length; offset += chunkSize) {
    const chunk = googleEventIds.slice(offset, offset + chunkSize)
    let query = supabase
      .from('lessons')
      .select(EXISTING_LESSON_SELECT)
      .in('google_event_id', chunk)

    if (options?.googleAccountId) {
      query = query.eq('google_account_id', options.googleAccountId)
    }
    if (options?.googleCalendarId) {
      query = query.eq('google_calendar_id', options.googleCalendarId)
    }

    const { data, error } = await query

    if (error) {
      if (error.message.includes('google_event_id')) return map
      throw new Error(error.message)
    }

    for (const row of data ?? []) {
      if (!row.google_event_id) continue
      if (!map.has(row.google_event_id)) {
        map.set(row.google_event_id, mapExistingLesson(row))
      }
    }

    const missing = chunk.filter((id) => !map.has(id))
    if (missing.length === 0) continue

    const fallback = await supabase
      .from('lessons')
      .select(EXISTING_LESSON_SELECT)
      .in('google_event_id', missing)

    if (fallback.error) {
      if (fallback.error.message.includes('google_event_id')) continue
      throw new Error(fallback.error.message)
    }

    for (const row of fallback.data ?? []) {
      if (!row.google_event_id || map.has(row.google_event_id)) continue
      if (!lessonCalendarMatches(row.google_calendar_id, options?.googleCalendarId)) continue
      map.set(row.google_event_id, mapExistingLesson(row))
    }
  }

  return map
}

/** Google 이벤트에 센터 lesson ID가 있으면 기존 행과 연결 (푸시 직후 웹훅 중복 방지) */
export async function enrichExistingMapFromGoogleLessonIds(
  supabase: ReturnType<typeof createServiceRoleClient>,
  events: GoogleCalendarEvent[],
  existingMap: Map<string, ExistingLesson>,
): Promise<void> {
  type GoogleLessonRow = {
    id: string
    google_event_id: string | null
    session_deducted: boolean | null
    event_type: string | null
    member_id: string | null
    instructor_id: string | null
    app_modified_at: string | null
    google_event_updated_at: string | null
    sync_origin: string | null
  }

  const pending: { event: GoogleCalendarEvent; lessonId: string }[] = []
  for (const event of events) {
    if (!event.id || existingMap.has(event.id)) continue
    const lessonId = event.extendedProperties?.private?.[GOOGLE_LESSON_ID_PROPERTY]
    if (!lessonId) continue
    pending.push({ event, lessonId })
  }
  if (pending.length === 0) return

  const uniqueIds = [...new Set(pending.map((item) => item.lessonId))]
  const rowsById = new Map<string, GoogleLessonRow>()
  const chunkSize = 200
  for (let offset = 0; offset < uniqueIds.length; offset += chunkSize) {
    const chunk = uniqueIds.slice(offset, offset + chunkSize)
    const { data, error } = await supabase
      .from('lessons')
      .select(
        'id, google_event_id, session_deducted, event_type, member_id, instructor_id, app_modified_at, google_event_updated_at, sync_origin',
      )
      .in('id', chunk)

    if (error) continue
    for (const row of (data ?? []) as GoogleLessonRow[]) {
      if (row?.id) rowsById.set(String(row.id), row)
    }
  }

  for (const { event, lessonId } of pending) {
    if (!event.id) continue
    const data = rowsById.get(lessonId)
    if (!data?.id) continue
    if (
      data.event_type === 'recurring_master' &&
      (Boolean(event.recurringEventId) ||
        (data.google_event_id && data.google_event_id !== event.id))
    ) {
      continue
    }

    existingMap.set(event.id, {
      id: data.id,
      session_deducted: Boolean(data.session_deducted),
      google_event_id: event.id,
      event_type: data.event_type,
      member_id: data.member_id,
      app_modified_at: data.app_modified_at,
      google_event_updated_at: data.google_event_updated_at,
      sync_origin: data.sync_origin,
    })
  }
}

async function findExistingByGoogleKey(
  supabase: ReturnType<typeof createServiceRoleClient>,
  googleAccountId: string,
  googleCalendarId: string,
  googleEventId: string,
): Promise<ExistingLesson | null> {
  const { data, error } = await supabase
    .from('lessons')
    .select('id, google_event_id, session_deducted, event_type, member_id')
    .eq('google_account_id', googleAccountId)
    .eq('google_calendar_id', googleCalendarId)
    .eq('google_event_id', googleEventId)
    .maybeSingle()

  if (error) {
    if (
      error.message.includes('google_account_id') ||
      error.message.includes('google_calendar_id')
    ) {
      const { data: legacy } = await supabase
        .from('lessons')
        .select('id, google_event_id, session_deducted, event_type, member_id')
        .eq('google_event_id', googleEventId)
        .maybeSingle()
      return legacy
        ? {
            id: legacy.id,
            session_deducted: Boolean(legacy.session_deducted),
            google_event_id: legacy.google_event_id,
            event_type: legacy.event_type,
            member_id: legacy.member_id,
          }
        : null
    }
    throw new Error(error.message)
  }

  if (!data?.id) return null
  return {
    id: data.id,
    session_deducted: Boolean(data.session_deducted),
    google_event_id: data.google_event_id,
    event_type: data.event_type,
    member_id: data.member_id,
  }
}

async function upsertGoogleLessonRow(
  supabase: ReturnType<typeof createServiceRoleClient>,
  payload: Record<string, unknown>,
  googleAccountId: string,
  calendarId: string,
  existing?: ExistingLesson | null,
): Promise<{ id: string; google_event_id: string; created: boolean }> {
  const googleEventId = payload.google_event_id as string | undefined
  if (!googleEventId) {
    throw new Error('google_event_id is required for Google Calendar sync')
  }

  const rowPayload = {
    ...payload,
    google_account_id: googleAccountId,
    google_calendar_id: calendarId,
    lesson_type: '개인레슨',
    session_deducted: false,
  }

  const resolvedExisting =
    existing ??
    (await findExistingByGoogleKey(supabase, googleAccountId, calendarId, googleEventId))

  if (resolvedExisting) {
    const mirrorPayload: Record<string, unknown> = {
      google_event_id: googleEventId,
      google_account_id: googleAccountId,
      google_calendar_id: calendarId,
      google_ical_uid: rowPayload.google_ical_uid ?? null,
      google_external_title: (rowPayload.title as string | null) ?? null,
      google_event_updated_at: rowPayload.google_event_updated_at ?? null,
      google_recurring_event_id: rowPayload.google_recurring_event_id ?? null,
      last_synced_at: new Date().toISOString(),
    }
    if (rowPayload.lesson_date && rowPayload.start_time) {
      const start = String(rowPayload.start_time).slice(0, 5)
      mirrorPayload.google_external_start_time = new Date(
        `${rowPayload.lesson_date}T${start}:00+09:00`,
      ).toISOString()
    }
    const { error } = await supabase
      .from('lessons')
      .update(mirrorPayload)
      .eq('id', resolvedExisting.id)
    if (error) throw new Error(error.message)
    return { id: resolvedExisting.id, google_event_id: googleEventId, created: false }
  }

  const slotExisting = await findExistingLessonBySlot(supabase, {
    memberId: (rowPayload.member_id as string | null) ?? null,
    lessonDate: rowPayload.lesson_date as string,
    startTime: (rowPayload.start_time as string | null) ?? null,
    title: (rowPayload.title as string | null) ?? null,
  })
  if (slotExisting) {
    const mirrorPayload: Record<string, unknown> = {
      google_event_id: googleEventId,
      google_account_id: googleAccountId,
      google_calendar_id: calendarId,
      google_ical_uid: rowPayload.google_ical_uid ?? null,
      google_external_title: (rowPayload.title as string | null) ?? null,
      google_event_updated_at: rowPayload.google_event_updated_at ?? null,
      google_recurring_event_id: rowPayload.google_recurring_event_id ?? null,
      last_synced_at: new Date().toISOString(),
    }
    const { error } = await supabase
      .from('lessons')
      .update(mirrorPayload)
      .eq('id', slotExisting.id)
    if (error) throw new Error(error.message)
    return { id: slotExisting.id, google_event_id: googleEventId, created: false }
  }

  const { data, error } = await supabase
    .from('lessons')
    .insert(rowPayload)
    .select('id, google_event_id')
    .single()

  if (error) {
    if (error.code === '23505' || error.message.includes('duplicate')) {
      const dupe = await findExistingByGoogleKey(
        supabase,
        googleAccountId,
        calendarId,
        googleEventId,
      )
      if (dupe) {
        const mergedPayload = preserveLinkedMemberOnGoogleSync(rowPayload, dupe.member_id)
        const { error: updateError } = await supabase
          .from('lessons')
          .update(mergedPayload)
          .eq('id', dupe.id)
        if (updateError) throw new Error(updateError.message)
        return { id: dupe.id, google_event_id: googleEventId, created: false }
      }
    }
    throw new Error(error.message)
  }

  return { id: data.id, google_event_id: data.google_event_id, created: true }
}

export async function loadExistingByGoogleRecurringInstance(
  supabase: ReturnType<typeof createServiceRoleClient>,
  keys: { recurringEventId: string; originalStartIso: string }[],
): Promise<Map<string, ExistingLesson>> {
  const map = new Map<string, ExistingLesson>()
  if (keys.length === 0) return map

  for (const key of keys) {
    const { data, error } = await supabase
      .from('lessons')
      .select('id, session_deducted, google_recurring_event_id, original_start_time')
      .eq('google_recurring_event_id', key.recurringEventId)
      .eq('original_start_time', key.originalStartIso)
      .maybeSingle()

    if (error) {
      if (
        error.message.includes('google_recurring_event_id') ||
        error.message.includes('original_start_time')
      ) {
        return map
      }
      throw new Error(error.message)
    }

    if (data?.id) {
      map.set(`${key.recurringEventId}|${key.originalStartIso}`, {
        id: data.id,
        session_deducted: Boolean(data.session_deducted),
      })
    }
  }

  return map
}

function eventSortKey(event: GoogleCalendarEvent): string {
  return event.start?.dateTime ?? event.start?.date ?? ''
}

function withGoogleSyncKeys(
  payload: Record<string, unknown>,
  googleAccountId: string,
  calendarId: string,
): Record<string, unknown> {
  return {
    ...payload,
    google_account_id: googleAccountId,
    google_calendar_id: calendarId,
  }
}

function withGoogleEventTimestamp(
  payload: Record<string, unknown>,
  event: GoogleCalendarEvent,
): Record<string, unknown> {
  const updated = googleEventUpdatedAt(event)
  if (!updated) return payload
  return { ...payload, google_event_updated_at: updated }
}

function withGoogleSyncMetadata(
  payload: Record<string, unknown>,
  event: GoogleCalendarEvent,
  options?: { isNewRow?: boolean },
): Record<string, unknown> {
  const now = new Date().toISOString()
  const base = {
    ...withGoogleEventTimestamp(payload, event),
    last_synced_at: now,
  }
  if (options?.isNewRow) {
    return { ...base, sync_origin: 'google' }
  }
  return base
}

async function findExistingLessonBySlot(
  supabase: ReturnType<typeof createServiceRoleClient>,
  params: {
    memberId: string | null
    lessonDate: string
    startTime: string | null
    title?: string | null
  },
): Promise<ExistingLesson | null> {
  if (params.memberId) {
    const { data } = await supabase
      .from('lessons')
      .select(
        'id, google_event_id, session_deducted, event_type, member_id, instructor_id, app_modified_at, google_event_updated_at, sync_origin',
      )
      .eq('member_id', params.memberId)
      .eq('lesson_date', params.lessonDate)
      .eq('start_time', params.startTime ?? '00:00:00')
      .limit(1)
      .maybeSingle()
    if (data?.id) {
      return {
        id: data.id,
        session_deducted: Boolean(data.session_deducted),
        google_event_id: data.google_event_id,
        event_type: data.event_type,
        member_id: data.member_id,
        instructor_id: data.instructor_id as string | null | undefined,
        app_modified_at: data.app_modified_at as string | null | undefined,
        google_event_updated_at: data.google_event_updated_at as string | null | undefined,
        sync_origin: data.sync_origin as string | null | undefined,
      }
    }
  }

  const title = params.title?.trim()
  if (title) {
    const { data } = await supabase
      .from('lessons')
      .select(
        'id, google_event_id, session_deducted, event_type, member_id, instructor_id, app_modified_at, google_event_updated_at, sync_origin',
      )
      .eq('lesson_date', params.lessonDate)
      .eq('start_time', params.startTime ?? '00:00:00')
      .eq('title', title)
      .is('member_id', null)
      .limit(1)
      .maybeSingle()
    if (data?.id) {
      return {
        id: data.id,
        session_deducted: Boolean(data.session_deducted),
        google_event_id: data.google_event_id,
        event_type: data.event_type,
        member_id: data.member_id,
        instructor_id: data.instructor_id as string | null | undefined,
        app_modified_at: data.app_modified_at as string | null | undefined,
        google_event_updated_at: data.google_event_updated_at as string | null | undefined,
        sync_origin: data.sync_origin as string | null | undefined,
      }
    }
  }

  return null
}

async function applyGoogleEventToExistingRow(
  supabase: ReturnType<typeof createServiceRoleClient>,
  event: GoogleCalendarEvent,
  existing: ExistingLesson,
  fullPayload: Record<string, unknown>,
  options: {
    googleAccountId: string
    googleCalendarId: string
    googleRecurringEventId?: string | null
  },
): Promise<'updated' | 'skipped'> {
  if (existing.session_deducted) return 'skipped'
  if (
    existing.event_type === 'recurring_master' &&
    (Boolean(event.recurringEventId) ||
      (typeof fullPayload.event_type === 'string' &&
        fullPayload.event_type !== 'recurring_master'))
  ) {
    return 'skipped'
  }

  const mirrorOptions = {
    googleAccountId: options.googleAccountId,
    googleCalendarId: options.googleCalendarId,
    googleRecurringEventId: options.googleRecurringEventId,
  }

  if (shouldApplyGoogleContentFromGoogle(existing)) {
    if (!shouldApplyGoogleEvent(event, existing)) return 'skipped'
    const updatePayload = applyGoogleUpdatePayload(
      {
        ...withGoogleSyncMetadata(
          withGoogleSyncKeys(fullPayload, options.googleAccountId, options.googleCalendarId),
          event,
        ),
        ...(existing.sync_origin === 'app' ? {} : { sync_origin: 'google' }),
      },
      existing,
    )
    const { error } = await supabase
      .from('lessons')
      .update(updatePayload)
      .eq('id', existing.id)
    if (error) throw new Error(error.message)
    return 'updated'
  }

  if (!shouldUpdateGoogleMirror(event, existing)) return 'skipped'

  const mirrorPayload = buildGoogleMirrorPayload(event, mirrorOptions)
  const { error } = await supabase
    .from('lessons')
    .update(mirrorPayload)
    .eq('id', existing.id)
  if (error) throw new Error(error.message)
  return 'updated'
}

function applyGoogleUpdatePayload<
  T extends Record<string, unknown>,
>(
  payload: T,
  existing: {
    member_id?: string | null
    app_modified_at?: string | null
    google_event_updated_at?: string | null
    sync_origin?: string | null
    instructor_id?: string | null
  } | null | undefined,
): T {
  return preserveInstructorOnGoogleSync(
    preserveLinkedMemberOnGoogleSync(payload, existing?.member_id),
    existing,
  ) as T
}

function buildGoogleLessonBase(
  event: GoogleCalendarEvent,
  memberId: string | null,
  title: string,
  calendarId?: string,
  instructorId?: string | null,
): Record<string, unknown> | null {
  const schedule = parseGoogleEventDateTime(event)
  if (!schedule || !event.id) return null

  return {
    lesson_date: schedule.lessonDate,
    start_time: schedule.startTime,
    end_time: schedule.endTime,
    title: memberId ? null : title,
    member_id: memberId,
    instructor_id: instructorId ?? null,
    session_package_id: null,
    google_event_id: event.id,
    google_calendar_id: calendarId ?? null,
    google_ical_uid: event.iCalUID ?? null,
    google_sync_status: memberId ? null : 'pending_member',
    attendance_status: isGoogleEventCancelled(event) ? 'cancelled' : 'present',
    event_status: isGoogleEventCancelled(event) ? 'cancelled' : 'confirmed',
    event_timezone: event.start?.timeZone ?? 'Asia/Seoul',
    special_note: memberId
      ? null
      : GOOGLE_PENDING_MEMBER_NOTE,
  }
}

function buildMasterPayload(
  event: GoogleCalendarEvent,
  memberId: string | null,
  title: string,
  calendarId?: string,
  instructorId?: string | null,
): Record<string, unknown> | null {
  const base = buildGoogleLessonBase(event, memberId, title, calendarId, instructorId)
  if (!base || !event.recurrence?.length) return null

  const pattern = googleRecurrenceToPattern(event.recurrence)
  const groupId = googleRecurrenceGroupId(event.id)

  return {
    ...base,
    event_type: 'recurring_master',
    recurrence: event.recurrence,
    recurrence_pattern: pattern === 'none' ? 'weekly' : pattern,
    recurrence_group_id: groupId,
    google_recurring_event_id: event.id,
  }
}

function buildExceptionPayload(
  event: GoogleCalendarEvent,
  memberId: string | null,
  title: string,
  masterId: string | null,
  calendarId?: string,
  instructorId?: string | null,
): Record<string, unknown> | null {
  const base = buildGoogleLessonBase(event, memberId, title, calendarId, instructorId)
  if (!base || !event.recurringEventId) return null

  const originalStart = parseGoogleOriginalStartIso(event)
  const groupId = googleRecurrenceGroupId(event.recurringEventId)

  return {
    ...base,
    event_type: 'exception',
    recurring_master_id: masterId,
    google_recurring_event_id: event.recurringEventId,
    original_start_time: originalStart,
    recurrence_group_id: groupId,
    google_event_id: event.id,
  }
}

function buildSinglePayload(
  event: GoogleCalendarEvent,
  memberId: string | null,
  title: string,
  calendarId?: string,
  instructorId?: string | null,
): Record<string, unknown> | null {
  const base = buildGoogleLessonBase(event, memberId, title, calendarId, instructorId)
  if (!base) return null
  return {
    ...base,
    event_type: 'single',
  }
}

function emptySyncResult(): GoogleCalendarSyncResult {
  return {
    created: 0,
    updated: 0,
    linked: 0,
    cancelled: 0,
    pendingMember: 0,
    skipped: 0,
  }
}

export async function applyGoogleEventsBatch(
  supabase: ReturnType<typeof createServiceRoleClient>,
  events: GoogleCalendarEvent[],
  memberLookup: MemberLookup,
  existingMap: Map<string, ExistingLesson>,
  calendarId?: string,
  googleAccountId?: string,
  instructorId?: string | null,
): Promise<GoogleCalendarSyncResult> {
  const result = emptySyncResult()
  const sorted = [...events].sort((a, b) => eventSortKey(a).localeCompare(eventSortKey(b)))
  const accountId = googleAccountId ?? 'default'
  const calId = calendarId ?? ''
  const deletionIndex = await loadGoogleAppDeletionIndex()
  const masterLessonIds = await loadRecurringMasterLessonIds(supabase, sorted)

  for (let offset = 0; offset < sorted.length; offset += APPLY_BATCH_SIZE) {
    const chunk = sorted.slice(offset, offset + APPLY_BATCH_SIZE)
    const chunkResult = await applyGoogleEventsChunk(
      supabase,
      chunk,
      memberLookup,
      existingMap,
      calId,
      accountId,
      instructorId,
      deletionIndex,
      masterLessonIds,
    )
    result.created += chunkResult.created
    result.updated += chunkResult.updated
    result.linked += chunkResult.linked
    result.cancelled += chunkResult.cancelled
    result.pendingMember += chunkResult.pendingMember
    result.skipped += chunkResult.skipped
  }

  return result
}

async function resolveMasterIdByGoogleRecurringEventId(
  supabase: ReturnType<typeof createServiceRoleClient>,
  recurringEventId: string,
): Promise<string | null> {
  const groupId = googleRecurrenceGroupId(recurringEventId)
  const { data } = await supabase
    .from('lessons')
    .select('id')
    .eq('event_type', 'recurring_master')
    .or(`google_event_id.eq.${recurringEventId},recurrence_group_id.eq.${groupId}`)
    .limit(1)
    .maybeSingle()
  return data?.id ?? null
}

async function consolidateGoogleRecurringSeriesRows(
  supabase: ReturnType<typeof createServiceRoleClient>,
  options: {
    masterGoogleEventId: string
    masterDbId: string
    recurrenceGroupId: string
    instanceGoogleEventIds: string[]
  },
): Promise<number> {
  logGoogleSyncConsolidationStart('consolidateGoogleRecurringSeriesRows', {
    masterGoogleEventId: options.masterGoogleEventId,
    masterDbId: options.masterDbId,
    note: 'auto_delete_disabled_supabase_sot',
  })
  return 0
}

function lessonAlreadyCancelled(row: {
  attendance_status?: string | null
  event_status?: string | null
}): boolean {
  return row.event_status === 'cancelled' || row.attendance_status === 'cancelled'
}

function lessonHasProtectedAttendance(row: {
  session_deducted?: boolean | null
  lesson_sessions?: Array<{ checked_in_at?: string | null }> | null
}): boolean {
  if (row.session_deducted) return true
  return Boolean(row.lesson_sessions?.some((session) => session.checked_in_at))
}

function googleCancellationUpdatedAt(event: GoogleCalendarEvent): string {
  return event.updated ?? new Date().toISOString()
}

async function cancelLessonRowsFromGoogle(
  supabase: ReturnType<typeof createServiceRoleClient>,
  rows: Array<{
    id: string
    session_deducted?: boolean | null
    attendance_status?: string | null
    event_status?: string | null
    sync_origin?: string | null
    lesson_sessions?: Array<{ checked_in_at?: string | null }> | null
  }>,
  event: GoogleCalendarEvent,
  options: { googleAccountId: string; googleCalendarId: string },
): Promise<number> {
  let cancelled = 0
  const updatedAt = googleCancellationUpdatedAt(event)
  const now = new Date().toISOString()

  for (const row of rows) {
    if (lessonAlreadyCancelled(row) && row.event_status === 'cancelled') continue

    const preserveAttendance = lessonHasProtectedAttendance(row)
    const patch: Record<string, unknown> = {
      event_status: 'cancelled',
      google_event_updated_at: updatedAt,
      last_synced_at: now,
    }
    if (options.googleCalendarId) patch.google_calendar_id = options.googleCalendarId
    if (options.googleAccountId) patch.google_account_id = options.googleAccountId
    if (!preserveAttendance) {
      patch.attendance_status = 'cancelled'
    }
    if (row.sync_origin !== 'app') {
      patch.sync_origin = 'google'
    }

    const { error } = await supabase.from('lessons').update(patch).eq('id', row.id)
    if (error) throw new Error(error.message)
    cancelled += 1
  }

  return cancelled
}

async function loadLessonRowsForGoogleCancel(
  supabase: ReturnType<typeof createServiceRoleClient>,
  ids: string[],
): Promise<
  Array<{
    id: string
    session_deducted?: boolean | null
    attendance_status?: string | null
    event_status?: string | null
    sync_origin?: string | null
    event_type?: string | null
    lesson_sessions?: Array<{ checked_in_at?: string | null }> | null
  }>
> {
  const unique = [...new Set(ids.filter(Boolean))]
  if (!unique.length) return []
  const { data, error } = await supabase
    .from('lessons')
    .select(
      'id, session_deducted, attendance_status, event_status, sync_origin, event_type, google_event_id, google_calendar_id, lesson_sessions(checked_in_at)',
    )
    .in('id', unique)
  if (error) throw new Error(error.message)
  return data ?? []
}

async function lessonIdPointsToRecurringMaster(
  supabase: ReturnType<typeof createServiceRoleClient>,
  lessonId: string | null,
): Promise<boolean> {
  if (!lessonId) return false
  const { data } = await supabase
    .from('lessons')
    .select('id, event_type')
    .eq('id', lessonId)
    .maybeSingle()
  return data?.event_type === 'recurring_master'
}

/** 이벤트에 연결된 lesson ID 중 반복 마스터인 것 — 이벤트마다 개별 조회하지 않고 한 번에 조회 */
async function loadRecurringMasterLessonIds(
  supabase: ReturnType<typeof createServiceRoleClient>,
  events: GoogleCalendarEvent[],
): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const event of events) {
    const lessonId = googleEventLessonId(event)
    if (lessonId) ids.add(lessonId)
  }
  const result = new Set<string>()
  const list = [...ids]
  if (list.length === 0) return result

  const chunkSize = 200
  for (let offset = 0; offset < list.length; offset += chunkSize) {
    const chunk = list.slice(offset, offset + chunkSize)
    const { data, error } = await supabase
      .from('lessons')
      .select('id, event_type')
      .in('id', chunk)
      .eq('event_type', 'recurring_master')
    if (error) {
      if (error.message.includes('event_type')) return result
      throw new Error(error.message)
    }
    for (const row of data ?? []) {
      if (row?.id) result.add(String(row.id))
    }
  }
  return result
}

async function deleteLessonRowsFromGoogle(
  supabase: ReturnType<typeof createServiceRoleClient>,
  rows: Array<{
    id: string
    session_deducted?: boolean | null
    attendance_status?: string | null
    event_status?: string | null
    sync_origin?: string | null
    event_type?: string | null
    google_event_id?: string | null
    google_calendar_id?: string | null
    lesson_sessions?: Array<{ checked_in_at?: string | null }> | null
  }>,
  event: GoogleCalendarEvent,
  options: { googleAccountId: string; googleCalendarId: string },
): Promise<number> {
  let removed = 0
  // 다른 Google 이벤트(예: 강사 변경으로 다른 캘린더에 따로 등록된 레슨)에 연결된 행은
  // 이 이벤트의 취소로 지우지 않는다.
  const ownedRows = rows.filter(
    (row) => !isRowOwnedByOtherGoogleEvent(row, event.id),
  )
  const protectedRows = ownedRows.filter(
    (row) => row.event_type === 'recurring_master' || lessonHasProtectedAttendance(row),
  )
  if (protectedRows.length) {
    removed += await cancelLessonRowsFromGoogle(supabase, protectedRows, event, options)
  }

  for (const row of ownedRows) {
    if (row.event_type === 'recurring_master') continue
    if (lessonHasProtectedAttendance(row)) continue
    const { error } = await supabase.from('lessons').delete().eq('id', row.id)
    if (error) throw new Error(error.message)
    removed += 1
  }
  return removed
}

async function cancelGoogleRecurringSeriesFromGoogle(
  supabase: ReturnType<typeof createServiceRoleClient>,
  masterGoogleEventId: string,
  knownMasterDbId: string | null | undefined,
  event: GoogleCalendarEvent,
  options: { googleAccountId: string; googleCalendarId: string },
): Promise<number> {
  const groupId = googleRecurrenceGroupId(masterGoogleEventId)
  const ids = new Set<string>()
  if (knownMasterDbId) ids.add(knownMasterDbId)

  const { data: masters } = await supabase
    .from('lessons')
    .select('id')
    .eq('event_type', 'recurring_master')
    .or(`google_event_id.eq.${masterGoogleEventId},recurrence_group_id.eq.${groupId}`)

  for (const row of masters ?? []) ids.add(row.id)

  for (const masterId of [...ids]) {
    const { data: exceptions } = await supabase
      .from('lessons')
      .select('id')
      .eq('recurring_master_id', masterId)
    for (const row of exceptions ?? []) ids.add(row.id)
  }

  const { data: groupRows } = await supabase
    .from('lessons')
    .select('id')
    .eq('recurrence_group_id', groupId)
  for (const row of groupRows ?? []) ids.add(row.id)

  const { data: linkedRows } = await supabase
    .from('lessons')
    .select('id')
    .eq('google_recurring_event_id', masterGoogleEventId)
  for (const row of linkedRows ?? []) ids.add(row.id)

  const rows = await loadLessonRowsForGoogleCancel(supabase, [...ids])
  return cancelLessonRowsFromGoogle(supabase, rows, event, options)
}

function occurrenceDateFromCancelledEvent(event: GoogleCalendarEvent): string | null {
  const schedule = parseGoogleEventDateTime({
    ...event,
    start: event.originalStartTime ?? event.start,
  })
  return schedule?.lessonDate ?? null
}

async function excludeCancelledGoogleOccurrence(
  supabase: ReturnType<typeof createServiceRoleClient>,
  event: GoogleCalendarEvent,
  calendarId: string,
): Promise<boolean> {
  if (!event.recurringEventId) return false
  const occurrenceDate = occurrenceDateFromCancelledEvent(event)
  if (!occurrenceDate) return false

  const masterId = await resolveMasterIdByGoogleRecurringEventId(
    supabase,
    event.recurringEventId,
  )
  if (!masterId) return false

  const { data: master, error } = await supabase
    .from('lessons')
    .select('id, recurrence, start_time, event_status, google_calendar_id')
    .eq('id', masterId)
    .maybeSingle()
  if (error || !master?.id) return false
  if (!lessonCalendarMatches(master.google_calendar_id, calendarId)) return false
  if (master.event_status === 'cancelled') return false

  const currentRecurrence = (master.recurrence as string[] | null) ?? []
  const compact = occurrenceDate.replace(/-/g, '')
  const alreadyExcluded = currentRecurrence.some((line) => line.includes(compact))
  const nextRecurrence = addExdateToRecurrence(
    currentRecurrence,
    occurrenceDate,
    master.start_time,
  )
  const { error: updateError } = await supabase
    .from('lessons')
    .update({
      recurrence: nextRecurrence,
      last_synced_at: new Date().toISOString(),
      google_event_updated_at: googleCancellationUpdatedAt(event),
    })
    .eq('id', master.id)
  if (updateError) throw new Error(updateError.message)

  const { data: occurrenceRows } = await supabase
    .from('lessons')
    .select(
      'id, session_deducted, attendance_status, event_status, sync_origin, google_event_id, google_calendar_id, lesson_sessions(checked_in_at)',
    )
    .eq('recurring_master_id', master.id)
    .eq('lesson_date', occurrenceDate)

  // 강사 변경 등으로 자기 Google 이벤트를 따로 가진 exception 행은 이 회차 취소로 건드리지 않는다.
  const cancellableOccurrences = filterOccurrenceRowsForGoogleCancel(
    occurrenceRows as Array<{
      id: string
      google_event_id?: string | null
      google_calendar_id?: string | null
      session_deducted?: boolean | null
      attendance_status?: string | null
      event_status?: string | null
      sync_origin?: string | null
      lesson_sessions?: Array<{ checked_in_at?: string | null }> | null
    }> | null,
    event.id,
  )

  const cancelledOccurrences = cancellableOccurrences.length
    ? await cancelLessonRowsFromGoogle(supabase, cancellableOccurrences, event, {
        googleAccountId: '',
        googleCalendarId: calendarId,
      })
    : 0

  return !alreadyExcluded || cancelledOccurrences > 0
}

async function findLessonForGoogleCancellation(
  supabase: ReturnType<typeof createServiceRoleClient>,
  event: GoogleCalendarEvent,
  existingMap: Map<string, ExistingLesson>,
  calendarId: string,
): Promise<ExistingLesson | null> {
  if (event.id && existingMap.has(event.id)) {
    return existingMap.get(event.id) ?? null
  }

  if (event.id) {
    const { data } = await supabase
      .from('lessons')
      .select(EXISTING_LESSON_SELECT)
      .eq('google_event_id', event.id)
      .limit(5)
    const match = (data ?? []).find((row) =>
      lessonCalendarMatches(row.google_calendar_id, calendarId),
    )
    if (match) return mapExistingLesson(match)
  }

  const originalStart = parseGoogleOriginalStartIso(event)
  if (event.recurringEventId && originalStart) {
    const { data } = await supabase
      .from('lessons')
      .select(EXISTING_LESSON_SELECT)
      .eq('google_recurring_event_id', event.recurringEventId)
      .eq('original_start_time', originalStart)
      .limit(5)
    // 자기 Google 이벤트가 따로 있는 행(다른 캘린더에 따로 등록된 레슨)은 이 취소의 대상이 아니다.
    const match = (data ?? []).find(
      (row) =>
        lessonCalendarMatches(row.google_calendar_id, calendarId) &&
        !isRowOwnedByOtherGoogleEvent(row, event.id),
    )
    if (match) return mapExistingLesson(match)
  }

  return null
}

type CancelSlotCandidateRow = {
  id: string
  lesson_date?: string | null
  start_time?: string | null
  member_id?: string | null
  title?: string | null
  event_type?: string | null
  event_status?: string | null
  attendance_status?: string | null
  google_event_id?: string | null
  google_calendar_id?: string | null
  session_deducted?: boolean | null
  sync_origin?: string | null
  member?: { name?: string | null } | Array<{ name?: string | null }> | null
}

/**
 * 취소된 Google 이벤트와 같은 (날짜, 시작시각, 회원) 슬롯에
 * '취소 이벤트 자신의 행이 아닌' 다른 활성 수업이 살아 있는지 DB에서 확인한다.
 * (강사 변경 exception이 다른 onestepLessonId로 살아 있을 때 옛 반복 회차 취소가 덮어쓰지 않게)
 */
async function findActiveSlotSiblingForCancel(
  supabase: ReturnType<typeof createServiceRoleClient>,
  event: GoogleCalendarEvent,
  existing: ExistingLesson | null,
): Promise<{ id: string } | null> {
  const schedule = parseGoogleEventDateTime({
    ...event,
    start: event.originalStartTime ?? event.start,
  })
  if (!schedule?.lessonDate || !schedule.startTime) return null

  let memberId: string | null = existing?.member_id ?? null
  let memberName: string | null = event.summary?.trim()
    ? normalizeGoogleEventTitle(event.summary)
    : null

  if (event.recurringEventId && (!memberId || !memberName)) {
    const masterId = await resolveMasterIdByGoogleRecurringEventId(
      supabase,
      event.recurringEventId,
    )
    if (masterId) {
      const { data: master } = await supabase
        .from('lessons')
        .select('member_id, title')
        .eq('id', masterId)
        .maybeSingle()
      if (master) {
        memberId = memberId ?? ((master.member_id as string | null) ?? null)
        if (!memberName && master.title) memberName = String(master.title)
      }
    }
  }
  if (!memberId && !memberName) return null

  const { data, error } = await supabase
    .from('lessons')
    .select(
      'id, lesson_date, start_time, member_id, title, event_type, event_status, attendance_status, google_event_id, google_calendar_id, session_deducted, sync_origin, member:members(name)',
    )
    .eq('lesson_date', schedule.lessonDate)
    .limit(400)

  if (error) {
    console.warn('[google-calendar] active slot sibling lookup failed:', error.message)
    return null
  }

  const rows = ((data ?? []) as CancelSlotCandidateRow[]).map((row) => {
    const member = Array.isArray(row.member) ? row.member[0] : row.member
    return { ...row, member_name: member?.name ?? null }
  })

  const siblings = findActiveSlotSiblingRows(
    rows,
    {
      lessonDate: schedule.lessonDate,
      startTime: schedule.startTime,
      memberId,
      memberName,
    },
    {
      cancelledEventId: event.id ?? null,
      cancelledLessonId: googleEventLessonId(event),
    },
  )
  return siblings[0] ?? null
}

async function loadLessonCancelLinkState(
  supabase: ReturnType<typeof createServiceRoleClient>,
  lessonId: string,
): Promise<{
  id: string
  google_event_id: string | null
  event_type: string | null
  event_status: string | null
  attendance_status: string | null
} | null> {
  const { data, error } = await supabase
    .from('lessons')
    .select('id, google_event_id, event_type, event_status, attendance_status')
    .eq('id', lessonId)
    .maybeSingle()
  if (error || !data?.id) return null
  return {
    id: String(data.id),
    google_event_id: (data.google_event_id as string | null) ?? null,
    event_type: (data.event_type as string | null) ?? null,
    event_status: (data.event_status as string | null) ?? null,
    attendance_status: (data.attendance_status as string | null) ?? null,
  }
}

async function applyGoogleEventCancellation(
  supabase: ReturnType<typeof createServiceRoleClient>,
  event: GoogleCalendarEvent,
  existingMap: Map<string, ExistingLesson>,
  options: {
    googleAccountId: string
    googleCalendarId: string
    masterLessonIds?: Set<string>
  },
): Promise<'cancelled' | 'skipped'> {
  const existing = await findLessonForGoogleCancellation(
    supabase,
    event,
    existingMap,
    options.googleCalendarId,
  )

  const linkedLessonId = googleEventLessonId(event)
  const protectsMaster =
    !event.recurringEventId &&
    (options.masterLessonIds
      ? Boolean(linkedLessonId && options.masterLessonIds.has(linkedLessonId))
      : await lessonIdPointsToRecurringMaster(supabase, linkedLessonId))

  if (protectsMaster) {
    return 'skipped'
  }

  const isSeriesCancellation =
    existing?.event_type === 'recurring_master' || isGoogleRecurringMaster(event)

  if (!isSeriesCancellation) {
    // 에코 가드 ①: 오래된 onestepLessonId 기준 삭제 이벤트 무시
    if (linkedLessonId && existing?.id !== linkedLessonId) {
      const linkedLesson = await loadLessonCancelLinkState(supabase, linkedLessonId)
      if (
        isCancelledEventStaleByLessonId({
          eventLessonId: linkedLessonId,
          eventId: event.id,
          matchedOwnRow: Boolean(existing && existing.google_event_id === event.id),
          linkedLesson,
        })
      ) {
        console.warn('[google-calendar] cancel skipped: stale lessonId echo', {
          eventId: event.id,
          eventLessonId: linkedLessonId,
          linkedGoogleEventId: linkedLesson?.google_event_id ?? null,
        })
        return 'skipped'
      }
    }

    // 에코 가드 ②: 같은 (날짜·시작시각·회원) 슬롯에 다른 활성 수업(예: 강사 변경 exception)이 살아 있으면
    // 옛 반복 회차 취소·삭제·EXDATE 를 적용하지 않는다.
    const sibling = await findActiveSlotSiblingForCancel(supabase, event, existing)
    if (sibling) {
      console.warn('[google-calendar] cancel skipped: active slot sibling exists', {
        eventId: event.id,
        siblingLessonId: sibling.id,
        recurringEventId: event.recurringEventId ?? null,
      })
      return 'skipped'
    }
  }

  if (event.recurringEventId) {
    if (existing && existing.event_type !== 'recurring_master') {
      const rows = await loadLessonRowsForGoogleCancel(supabase, [existing.id])
      const removed = await deleteLessonRowsFromGoogle(supabase, rows, event, options)
      const excluded = await excludeCancelledGoogleOccurrence(
        supabase,
        event,
        options.googleCalendarId,
      )
      return removed > 0 || excluded ? 'cancelled' : 'skipped'
    }
    const excluded = await excludeCancelledGoogleOccurrence(
      supabase,
      event,
      options.googleCalendarId,
    )
    return excluded ? 'cancelled' : 'skipped'
  }

  const seriesMasterId =
    existing?.event_type === 'recurring_master'
      ? existing.google_event_id ?? event.id
      : isGoogleRecurringMaster(event)
        ? event.id
        : null

  if (seriesMasterId) {
    const removed = await cancelGoogleRecurringSeriesFromGoogle(
      supabase,
      seriesMasterId,
      existing?.id,
      event,
      options,
    )
    if (event.id) existingMap.delete(event.id)
    return removed > 0 ? 'cancelled' : 'skipped'
  }

  if (existing) {
    if (existing.event_type === 'recurring_master') return 'skipped'
    const rows = await loadLessonRowsForGoogleCancel(supabase, [existing.id])
    const removed = await deleteLessonRowsFromGoogle(supabase, rows, event, options)
    return removed > 0 ? 'cancelled' : 'skipped'
  }

  if (event.recurringEventId) {
    const excluded = await excludeCancelledGoogleOccurrence(
      supabase,
      event,
      options.googleCalendarId,
    )
    return excluded ? 'cancelled' : 'skipped'
  }

  return 'skipped'
}

async function applyGoogleEventsChunk(
  supabase: ReturnType<typeof createServiceRoleClient>,
  events: GoogleCalendarEvent[],
  memberLookup: MemberLookup,
  existingMap: Map<string, ExistingLesson>,
  calendarId: string,
  googleAccountId: string,
  instructorId?: string | null,
  deletionIndex?: GoogleAppDeletionIndex,
  masterLessonIds: Set<string> = new Set(),
): Promise<GoogleCalendarSyncResult> {
  const result = emptySyncResult()
  const tombstones = deletionIndex ?? (await loadGoogleAppDeletionIndex())
  const masterIdCache = new Map<string, string | null>()

  async function resolveMasterIdCached(recurringEventId: string): Promise<string | null> {
    if (masterIdCache.has(recurringEventId)) {
      return masterIdCache.get(recurringEventId) ?? null
    }
    const masterId = await resolveMasterIdByGoogleRecurringEventId(supabase, recurringEventId)
    masterIdCache.set(recurringEventId, masterId)
    return masterId
  }

  const masters = events.filter(isGoogleRecurringMaster)
  const exceptions = events.filter(
    (event) => isGoogleRecurrenceException(event) || (event.recurringEventId && isGoogleEventCancelled(event)),
  )
  const singles = events.filter(
    (event) =>
      !isGoogleRecurringMaster(event) &&
      !event.recurringEventId &&
      !shouldSkipGoogleExpandedInstance(event),
  )
  const skippedInstances = events.filter(shouldSkipGoogleExpandedInstance)

  const skippedByMasterEventId = new Map<string, string[]>()
  for (const event of skippedInstances) {
    const masterGoogleId = event.recurringEventId
    if (!masterGoogleId || !event.id) continue
    const list = skippedByMasterEventId.get(masterGoogleId) ?? []
    list.push(event.id)
    skippedByMasterEventId.set(masterGoogleId, list)
  }

  result.skipped += skippedInstances.length

  for (const event of masters) {
    if (!event.id) continue
    if (isGoogleEventBlockedByAppDeletion(event, tombstones)) {
      result.skipped += 1
      continue
    }
    if (
      !event.recurringEventId &&
      masterLessonIds.has(googleEventLessonId(event) ?? '')
    ) {
      result.skipped += 1
      continue
    }

    if (isGoogleEventCancelled(event)) {
      const outcome = await applyGoogleEventCancellation(
        supabase,
        event,
        existingMap,
        { googleAccountId, googleCalendarId: calendarId, masterLessonIds },
      )
      if (outcome === 'cancelled') result.cancelled += 1
      else result.skipped += 1
      continue
    }

    const title = normalizeGoogleEventTitle(event.summary)
    const memberId = memberLookup.resolveMemberId(title)
    const payload = buildMasterPayload(event, memberId, title, calendarId, instructorId)
    if (!payload) {
      result.skipped += 1
      continue
    }

    const existing = existingMap.get(event.id)
    if (existing?.session_deducted) {
      result.skipped += 1
      continue
    }
    if (existing && !shouldApplyGoogleEvent(event, existing)) {
      result.skipped += 1
      continue
    }

    if (existing) {
      const outcome = await applyGoogleEventToExistingRow(
        supabase,
        event,
        existing,
        withGoogleSyncKeys(payload, googleAccountId, calendarId),
        {
          googleAccountId,
          googleCalendarId: calendarId,
          googleRecurringEventId: event.id,
        },
      )
      if (outcome === 'updated') {
        result.updated += 1
        if (!memberId && !existing.member_id) result.pendingMember += 1
      } else {
        result.skipped += 1
      }
      continue
    }

    const saved = await upsertGoogleLessonRow(
      supabase,
      withGoogleSyncMetadata(payload, event, { isNewRow: true }),
      googleAccountId,
      calendarId,
      existing,
    )

    if (saved.created) {
      result.created += 1
    } else {
      result.updated += 1
    }
    if (!memberId) result.pendingMember += 1
    existingMap.set(saved.google_event_id, {
      id: saved.id,
      session_deducted: false,
      google_event_id: saved.google_event_id,
      event_type: 'recurring_master',
    })
    await consolidateGoogleRecurringSeriesRows(supabase, {
      masterGoogleEventId: event.id,
      masterDbId: saved.id,
      recurrenceGroupId: googleRecurrenceGroupId(event.id),
      instanceGoogleEventIds: skippedByMasterEventId.get(event.id) ?? [],
    })
  }

  for (const event of exceptions) {
    if (!event.id || !event.recurringEventId) continue
    const title = normalizeGoogleEventTitle(event.summary)
    const memberId = memberLookup.resolveMemberId(title)
    const masterId = await resolveMasterIdCached(event.recurringEventId)
    if (isGoogleEventBlockedByAppDeletion(event, tombstones, masterId)) {
      result.skipped += 1
      continue
    }

    if (isGoogleEventCancelled(event)) {
      const outcome = await applyGoogleEventCancellation(
        supabase,
        event,
        existingMap,
        { googleAccountId, googleCalendarId: calendarId, masterLessonIds },
      )
      if (outcome === 'cancelled') result.cancelled += 1
      else result.skipped += 1
      continue
    }

    const payload = buildExceptionPayload(
      event,
      memberId,
      title,
      masterId,
      calendarId,
      instructorId,
    )
    if (!payload) {
      result.skipped += 1
      continue
    }

    const existing = existingMap.get(event.id)
    if (existing?.session_deducted) {
      result.skipped += 1
      continue
    }
    if (existing && !shouldApplyGoogleEvent(event, existing)) {
      result.skipped += 1
      continue
    }

    if (existing) {
      const outcome = await applyGoogleEventToExistingRow(
        supabase,
        event,
        existing,
        withGoogleSyncKeys(payload, googleAccountId, calendarId),
        {
          googleAccountId,
          googleCalendarId: calendarId,
          googleRecurringEventId: event.recurringEventId,
        },
      )
      if (outcome === 'updated') result.updated += 1
      else result.skipped += 1
      continue
    }

    const originalStart = payload.original_start_time as string | null
    if (originalStart) {
      const { data: dupe } = await supabase
        .from('lessons')
        .select(
          'id, member_id, instructor_id, app_modified_at, google_event_updated_at, sync_origin, session_deducted, google_event_id, event_type',
        )
        .eq('google_recurring_event_id', event.recurringEventId)
        .eq('original_start_time', originalStart)
        .maybeSingle()
      if (dupe?.id) {
        const dupeExisting: ExistingLesson = {
          id: dupe.id,
          session_deducted: Boolean(dupe.session_deducted),
          google_event_id: dupe.google_event_id,
          event_type: dupe.event_type,
          member_id: dupe.member_id,
          instructor_id: dupe.instructor_id as string | null | undefined,
          app_modified_at: dupe.app_modified_at as string | null | undefined,
          google_event_updated_at: dupe.google_event_updated_at as string | null | undefined,
          sync_origin: dupe.sync_origin as string | null | undefined,
        }
        const outcome = await applyGoogleEventToExistingRow(
          supabase,
          event,
          dupeExisting,
          withGoogleSyncKeys(payload, googleAccountId, calendarId),
          {
            googleAccountId,
            googleCalendarId: calendarId,
            googleRecurringEventId: event.recurringEventId,
          },
        )
        if (outcome === 'updated') result.updated += 1
        else result.skipped += 1
        continue
      }
    }

    try {
      const saved = await upsertGoogleLessonRow(
        supabase,
        withGoogleSyncMetadata(payload, event, { isNewRow: true }),
        googleAccountId,
        calendarId,
        existing,
      )
      if (saved.created) {
        result.created += 1
      } else {
        result.updated += 1
      }
      existingMap.set(saved.google_event_id, {
        id: saved.id,
        session_deducted: false,
        google_event_id: saved.google_event_id,
      })
    } catch (error) {
      if (error instanceof Error && error.message.includes('event_type')) {
        result.skipped += 1
        continue
      }
      throw error
    }
  }

  for (const event of singles) {
    if (!event.id) continue
    if (shouldSkipGoogleExpandedInstance(event)) {
      result.skipped += 1
      continue
    }
    if (isGoogleEventBlockedByAppDeletion(event, tombstones)) {
      result.skipped += 1
      continue
    }
    if (masterLessonIds.has(googleEventLessonId(event) ?? '')) {
      result.skipped += 1
      continue
    }

    const existing = existingMap.get(event.id)
    if (isGoogleEventCancelled(event)) {
      const outcome = await applyGoogleEventCancellation(
        supabase,
        event,
        existingMap,
        { googleAccountId, googleCalendarId: calendarId, masterLessonIds },
      )
      if (outcome === 'cancelled') result.cancelled += 1
      else result.skipped += 1
      continue
    }

    const title = normalizeGoogleEventTitle(event.summary)
    const memberId = memberLookup.resolveMemberId(title)
    const payload = buildSinglePayload(event, memberId, title, calendarId, instructorId)
    if (!payload) {
      result.skipped += 1
      continue
    }

    if (existing) {
      const outcome = await applyGoogleEventToExistingRow(
        supabase,
        event,
        existing,
        withGoogleSyncKeys(payload, googleAccountId, calendarId),
        { googleAccountId, googleCalendarId: calendarId },
      )
      if (outcome === 'updated') {
        result.updated += 1
        if (!memberId && !existing.member_id) result.pendingMember += 1
      } else {
        result.skipped += 1
      }
      continue
    }

    try {
      const saved = await upsertGoogleLessonRow(
        supabase,
        withGoogleSyncMetadata(payload, event, { isNewRow: true }),
        googleAccountId,
        calendarId,
        existing,
      )
      if (saved.created) result.created += 1
      else result.updated += 1
      if (!memberId) result.pendingMember += 1
      existingMap.set(saved.google_event_id, {
        id: saved.id,
        session_deducted: false,
        google_event_id: saved.google_event_id,
        event_type: 'single',
      })
    } catch (error) {
      if (error instanceof Error && error.message.includes('duplicate')) {
        result.skipped += 1
        continue
      }
      throw error
    }
  }

  return result
}

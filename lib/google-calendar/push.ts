import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { isGoogleCalendarConfigured } from '@/lib/google-calendar/config'
import {
  resolveGoogleCalendarTarget,
} from '@/lib/google-calendar/calendar-instructor'
import {
  deleteGoogleCalendarEvent,
  findGoogleEventsByLessonId,
  getGoogleCalendarEvent,
  insertGoogleCalendarEvent,
  isGoogleCalendarDeleteAlreadyGone,
  moveGoogleCalendarEvent,
  updateGoogleCalendarEvent,
  withGoogleAccessToken,
} from '@/lib/google-calendar/client'
import {
  findGoogleCalendarEventLink,
  saveGoogleCalendarEventLink,
} from '@/lib/google-calendar/event-links'
import {
  APP_DELETE_TOMBSTONE_PREFIX,
  recordGoogleSelfDeletedEvents,
} from '@/lib/google-calendar/deleted-events'
import { lessonToGoogleEventBody } from '@/lib/google-calendar/lesson-push-mapper'
import {
  googleEventUpdatedAt,
  shouldPushAppLesson,
} from '@/lib/google-calendar/sync-conflict'
import { getGoogleCalendarSyncRow } from '@/lib/google-calendar/sync'
import type { GoogleCalendarSyncRow } from '@/lib/google-calendar/types'
import type { Lesson } from '@/lib/types'

const LESSON_PUSH_SELECT = `
  id,
  lesson_date,
  start_time,
  end_time,
  title,
  content,
  member_id,
  instructor_id,
  event_type,
  recurrence,
  attendance_status,
  event_status,
  event_timezone,
  google_event_id,
  google_calendar_id,
  google_account_id,
  google_recurring_event_id,
  app_modified_at,
  google_event_updated_at,
  sync_origin,
  session_deducted,
  member:members(id, name, sport, age, birth_date)
`

const LESSON_PUSH_SELECT_LEGACY = `
  id,
  lesson_date,
  start_time,
  end_time,
  title,
  content,
  member_id,
  instructor_id,
  event_type,
  recurrence,
  attendance_status,
  event_status,
  event_timezone,
  google_event_id,
  google_calendar_id,
  google_account_id,
  google_recurring_event_id,
  session_deducted,
  member:members(id, name, sport, age, birth_date)
`

export type GoogleLessonDeleteSnapshot = {
  id: string
  google_event_id: string | null
  google_calendar_id: string | null
  google_account_id: string | null
  event_type?: string | null
  session_deducted?: boolean
  lesson_date?: string | null
  recurring_master_id?: string | null
}

const pushInFlight = new Map<string, Promise<void>>()

function isMissingSyncColumn(error: { message?: string } | null): boolean {
  if (!error?.message) return false
  const msg = error.message
  return (
    msg.includes('app_modified_at') ||
    msg.includes('google_event_updated_at') ||
    msg.includes('sync_origin') ||
    msg.includes('google_calendar_id')
  )
}

function parseTs(value: string | null | undefined): number {
  if (!value) return 0
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : 0
}

function resolveSyncedAt(
  appModifiedAt: string | null | undefined,
  googleUpdated: string | null,
): string {
  const appMs = parseTs(appModifiedAt)
  const googleMs = parseTs(googleUpdated)
  return new Date(Math.max(Date.now(), appMs, googleMs)).toISOString()
}

function uniqueCalendarIds(
  ...ids: Array<string | null | undefined>
): string[] {
  return [...new Set(ids.filter((id): id is string => Boolean(id)))]
}

export async function isGoogleCalendarPushEnabled(): Promise<boolean> {
  if (!isGoogleCalendarConfigured()) return false
  const row = await getGoogleCalendarSyncRow()
  return Boolean(row?.sync_enabled && row.refresh_token && row.calendar_id)
}

async function moveLessonEventToCalendar(
  accessToken: string,
  sourceCalendarId: string,
  eventId: string,
  destinationCalendarId: string,
  body: Record<string, unknown>,
): Promise<{
  eventId: string
  calendarId: string
  responseUpdated: string | null
  icalUid: string | null
}> {
  if (sourceCalendarId === destinationCalendarId) {
    const updated = await updateGoogleCalendarEvent(
      accessToken,
      destinationCalendarId,
      eventId,
      body,
    )
    return {
      eventId,
      calendarId: destinationCalendarId,
      responseUpdated: googleEventUpdatedAt(updated),
      icalUid: updated.iCalUID ?? null,
    }
  }

  try {
    const moved = await moveGoogleCalendarEvent(
      accessToken,
      sourceCalendarId,
      eventId,
      destinationCalendarId,
    )
    const movedId = moved.id!
    const updated = await updateGoogleCalendarEvent(
      accessToken,
      destinationCalendarId,
      movedId,
      body,
    )
    return {
      eventId: movedId,
      calendarId: destinationCalendarId,
      responseUpdated: googleEventUpdatedAt(updated),
      icalUid: updated.iCalUID ?? null,
    }
  } catch (error) {
    console.warn(
      '[google-calendar] calendar move failed, recreating event:',
      error instanceof Error ? error.message : error,
    )
    const created = await insertGoogleCalendarEvent(
      accessToken,
      destinationCalendarId,
      body,
    )
    try {
      await deleteGoogleCalendarEvent(accessToken, sourceCalendarId, eventId)
      // 앱이 스스로 지운 원본 이벤트의 취소 웹훅(에코)이 되돌아와도 되살리지 않도록 기록
      await recordGoogleSelfDeletedEvents([
        { googleEventId: eventId, googleCalendarId: sourceCalendarId },
      ])
    } catch (deleteError) {
      if (!isGoogleCalendarDeleteAlreadyGone(deleteError)) {
        console.warn(
          '[google-calendar] stale calendar event delete failed:',
          deleteError,
        )
      }
    }
    return {
      eventId: created.id!,
      calendarId: destinationCalendarId,
      responseUpdated: googleEventUpdatedAt(created),
      icalUid: created.iCalUID ?? null,
    }
  }
}

async function persistGoogleLink(
  lessonId: string,
  patch: {
    google_event_id: string
    google_calendar_id: string
    google_account_id: string
    google_event_updated_at: string
    google_ical_uid?: string | null
  },
) {
  const supabase = createServiceRoleClient()
  const { error } = await supabase.from('lessons').update(patch).eq('id', lessonId)
  if (error && !isMissingSyncColumn(error)) {
    throw new Error(error.message)
  }
}

async function loadLessonForPush(lessonId: string): Promise<Lesson | null> {
  const supabase = createServiceRoleClient()
  const { data, error } = await supabase
    .from('lessons')
    .select(LESSON_PUSH_SELECT)
    .eq('id', lessonId)
    .maybeSingle()

  let lesson: Lesson | null = null

  if (!error) {
    lesson = data ? (data as unknown as Lesson) : null
  } else if (isMissingSyncColumn(error)) {
    const legacy = await supabase
      .from('lessons')
      .select(LESSON_PUSH_SELECT_LEGACY)
      .eq('id', lessonId)
      .maybeSingle()
    if (legacy.error) {
      console.error('[google-calendar] load lesson for push failed:', legacy.error.message)
      return null
    }
    lesson = legacy.data ? (legacy.data as unknown as Lesson) : null
  } else {
    throw new Error(error.message)
  }

  if (lesson?.member_id && !lesson.member) {
    const { data: member } = await supabase
      .from('members')
      .select('id, name, sport, age, birth_date')
      .eq('id', lesson.member_id)
      .maybeSingle()
    if (member) {
      lesson = { ...lesson, member: member as Lesson['member'] }
    }
  }

  return lesson
}

function logPushSkip(lessonId: string, reason: string) {
  console.warn('[google-calendar] push skipped', { lessonId, reason })
}

async function resolveLinkedGoogleEvent(
  accessToken: string,
  row: GoogleCalendarSyncRow,
  lesson: Lesson,
  targetCalendarId: string,
): Promise<{ eventId: string; calendarId: string } | null> {
  if (lesson.google_event_id && lesson.google_calendar_id) {
    return {
      eventId: lesson.google_event_id,
      calendarId: lesson.google_calendar_id,
    }
  }

  const calendarCandidates = uniqueCalendarIds(
    lesson.google_calendar_id,
    targetCalendarId,
    row.calendar_id,
    row.calendar_id_2,
  )

  if (lesson.google_event_id) {
    const preferred = uniqueCalendarIds(
      lesson.google_calendar_id,
      targetCalendarId,
    )
    const rest = uniqueCalendarIds(
      row.calendar_id,
      row.calendar_id_2,
    ).filter((id) => !preferred.includes(id))
    for (const calendarId of [...preferred, ...rest]) {
      try {
        await getGoogleCalendarEvent(
          accessToken,
          calendarId,
          lesson.google_event_id,
        )
        return { eventId: lesson.google_event_id, calendarId }
      } catch (error) {
        if (isGoogleCalendarDeleteAlreadyGone(error)) {
          continue
        }
        throw error
      }
    }
  }

  for (const calendarId of calendarCandidates) {
    const matches = await findGoogleEventsByLessonId(
      accessToken,
      calendarId,
      lesson.id,
    )
    if (matches[0]?.id) {
      return { eventId: matches[0].id, calendarId }
    }
  }

  return null
}

async function removeDuplicateGoogleEvents(
  accessToken: string,
  calendarId: string,
  lessonId: string,
  keepEventId: string,
) {
  const matches = await findGoogleEventsByLessonId(
    accessToken,
    calendarId,
    lessonId,
  )
  for (const event of matches) {
    if (!event.id || event.id === keepEventId) continue
      try {
        await deleteGoogleCalendarEvent(accessToken, calendarId, event.id)
        await recordGoogleSelfDeletedEvents([
          { googleEventId: event.id, googleCalendarId: calendarId },
        ])
    } catch (error) {
      if (isGoogleCalendarDeleteAlreadyGone(error)) {
        continue
      }
      console.warn('[google-calendar] duplicate cleanup failed', event.id, error)
    }
  }
}

async function pushLessonToGoogleInternal(lessonId: string): Promise<void> {
  const row = await getGoogleCalendarSyncRow()
  if (!row?.sync_enabled || !row.refresh_token || !row.calendar_id) {
    logPushSkip(lessonId, 'sync_disabled_or_not_connected')
    return
  }

  const lesson = await loadLessonForPush(lessonId)
  if (!lesson) {
    logPushSkip(lessonId, 'lesson_not_found')
    return
  }
  if (!shouldPushAppLesson(lesson)) {
    logPushSkip(lessonId, `should_not_push:${lesson.event_type ?? 'unknown'}`)
    return
  }

  const body = lessonToGoogleEventBody(lesson)
  if (!body) {
    if (lesson.google_event_id && lesson.google_calendar_id) {
      await deleteLessonFromGoogleSnapshot({
        id: lesson.id,
        google_event_id: lesson.google_event_id,
        google_calendar_id: lesson.google_calendar_id,
        google_account_id: lesson.google_account_id ?? row.connected_email,
      })
    } else {
      logPushSkip(lessonId, 'empty_event_body')
    }
    return
  }

  const supabase = createServiceRoleClient()
  const target = await resolveGoogleCalendarTarget(
    supabase,
    row,
    lesson.instructor_id,
  )
  if (!target) {
    logPushSkip(lessonId, 'no_calendar_target')
    return
  }

  const googleAccountId = row.connected_email ?? 'default'

  const occurrenceDate = lesson.lesson_date
  const existingLink = occurrenceDate
    ? await findGoogleCalendarEventLink(lesson.id, occurrenceDate)
    : null

  await withGoogleAccessToken(row.refresh_token, async (accessToken) => {
    const latest = await loadLessonForPush(lessonId)
    if (latest?.google_event_id) {
      lesson.google_event_id = latest.google_event_id
      lesson.google_calendar_id = latest.google_calendar_id
    } else if (existingLink) {
      lesson.google_event_id = existingLink.googleEventId
      lesson.google_calendar_id = existingLink.googleCalendarId
    }

    const linked = await resolveLinkedGoogleEvent(
      accessToken,
      row,
      lesson,
      target.calendarId,
    )

    let googleEventId = linked?.eventId ?? null
    let googleCalendarId = linked?.calendarId ?? target.calendarId
    let responseUpdated: string | null = null
    let icalUid: string | null = null

    if (googleEventId) {
      const previousCalendarId = googleCalendarId
      const moved = await moveLessonEventToCalendar(
        accessToken,
        googleCalendarId,
        googleEventId,
        target.calendarId,
        body,
      )
      googleEventId = moved.eventId
      googleCalendarId = moved.calendarId
      responseUpdated = moved.responseUpdated
      icalUid = moved.icalUid

      if (previousCalendarId !== googleCalendarId) {
        await removeDuplicateGoogleEvents(
          accessToken,
          previousCalendarId,
          lesson.id,
          '__none__',
        )
      }
    } else {
      const created = await insertGoogleCalendarEvent(
        accessToken,
        target.calendarId,
        body,
      )
      googleEventId = created.id
      googleCalendarId = target.calendarId
      responseUpdated = googleEventUpdatedAt(created)
      icalUid = created.iCalUID ?? null

      await removeDuplicateGoogleEvents(
        accessToken,
        googleCalendarId,
        lesson.id,
        googleEventId,
      )
    }

    if (!googleEventId) return

    if (occurrenceDate) {
      const linkResult = await saveGoogleCalendarEventLink({
        lessonId: lesson.id,
        occurrenceDate,
        googleEventId,
        googleCalendarId,
      })
      if (linkResult === 'duplicate') {
        const kept = await findGoogleCalendarEventLink(lesson.id, occurrenceDate)
        if (kept?.googleEventId && kept.googleEventId !== googleEventId) {
          try {
            await deleteGoogleCalendarEvent(
              accessToken,
              googleCalendarId,
              googleEventId,
            )
            await recordGoogleSelfDeletedEvents([
              { googleEventId, googleCalendarId },
            ])
          } catch (error) {
            if (!isGoogleCalendarDeleteAlreadyGone(error)) {
              console.warn('[google-calendar] duplicate event cleanup failed', googleEventId, error)
            }
          }
          googleEventId = kept.googleEventId
          googleCalendarId = kept.googleCalendarId
        }
      }
    }

    await persistGoogleLink(lessonId, {
      google_event_id: googleEventId,
      google_calendar_id: googleCalendarId,
      google_account_id: googleAccountId,
      google_event_updated_at: resolveSyncedAt(
        lesson.app_modified_at,
        responseUpdated,
      ),
      google_ical_uid: icalUid,
    })
  })
}

function isMissingPushStatusColumn(error: { message?: string } | null): boolean {
  if (!error?.message) return false
  return (
    error.message.includes('google_push_status') ||
    error.message.includes('google_push_error') ||
    error.message.includes('google_push_attempted_at')
  )
}

async function markLessonPushStatus(
  lessonId: string,
  status: 'pending' | 'synced' | 'failed',
  errorMessage?: string | null,
) {
  const supabase = createServiceRoleClient()
  const { error } = await supabase
    .from('lessons')
    .update({
      google_push_status: status,
      google_push_error: status === 'failed' ? (errorMessage ?? 'Google 반영 실패') : null,
      google_push_attempted_at: new Date().toISOString(),
    })
    .eq('id', lessonId)
  if (error && !isMissingPushStatusColumn(error)) {
    console.warn('[google-calendar] push status update failed:', error.message)
  }
}

export async function pushLessonToGoogle(lessonId: string): Promise<void> {
  let existing = pushInFlight.get(lessonId)
  if (!existing) {
    existing = (async () => {
      try {
        await markLessonPushStatus(lessonId, 'pending')
        await pushLessonToGoogleInternal(lessonId)
        await markLessonPushStatus(lessonId, 'synced')
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        await markLessonPushStatus(lessonId, 'failed', message.slice(0, 300))
        throw error
      } finally {
        pushInFlight.delete(lessonId)
      }
    })()
    pushInFlight.set(lessonId, existing)
  }
  await existing
}

async function queueGoogleDeleteRetry(
  snapshot: GoogleLessonDeleteSnapshot,
  errorMessage: string,
) {
  if (!snapshot.google_event_id || !snapshot.google_calendar_id) return
  const supabase = createServiceRoleClient()
  const { error } = await supabase.from('google_calendar_push_deletes').upsert(
    {
      lesson_id: snapshot.id,
      google_event_id: snapshot.google_event_id,
      google_calendar_id: snapshot.google_calendar_id,
      google_account_id: snapshot.google_account_id ?? null,
      last_error: `${APP_DELETE_TOMBSTONE_PREFIX}${snapshot.id}|${errorMessage}`.slice(0, 300),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'google_calendar_id,google_event_id' },
  )
  if (error && !error.message.includes('google_calendar_push_deletes')) {
    console.warn('[google-calendar] delete retry queue failed:', error.message)
  }
}

async function clearGoogleDeleteRetry(snapshot: GoogleLessonDeleteSnapshot) {
  if (!snapshot.google_event_id || !snapshot.google_calendar_id) return
  const supabase = createServiceRoleClient()
  const tombstone = await supabase
    .from('google_deleted_events')
    .select('id')
    .eq('google_event_id', snapshot.google_event_id)
    .limit(1)
    .maybeSingle()

  if (!tombstone.error && tombstone.data?.id) {
    const { error } = await supabase
      .from('google_calendar_push_deletes')
      .delete()
      .eq('google_calendar_id', snapshot.google_calendar_id)
      .eq('google_event_id', snapshot.google_event_id)
    if (error && !error.message.includes('google_calendar_push_deletes')) {
      console.warn('[google-calendar] delete retry clear failed:', error.message)
    }
    return
  }

  const { error } = await supabase
    .from('google_calendar_push_deletes')
    .update({
      last_error: `${APP_DELETE_TOMBSTONE_PREFIX}${snapshot.id}`,
      updated_at: new Date().toISOString(),
    })
    .eq('google_calendar_id', snapshot.google_calendar_id)
    .eq('google_event_id', snapshot.google_event_id)
  if (error && !error.message.includes('google_calendar_push_deletes')) {
    console.warn('[google-calendar] delete retry clear failed:', error.message)
  }
}

async function resolveSnapshotGoogleEvents(
  accessToken: string,
  row: GoogleCalendarSyncRow,
  snapshot: GoogleLessonDeleteSnapshot,
): Promise<Array<{ calendarId: string; eventId: string }>> {
  const found: Array<{ calendarId: string; eventId: string }> = []
  if (snapshot.google_event_id && snapshot.google_calendar_id) {
    found.push({
      calendarId: snapshot.google_calendar_id,
      eventId: snapshot.google_event_id,
    })
  }

  const calendarIds = [
    snapshot.google_calendar_id,
    row.calendar_id,
    row.calendar_id_2,
  ].filter((id, index, all): id is string => Boolean(id) && all.indexOf(id) === index)

  for (const calendarId of calendarIds) {
    const matches = await findGoogleEventsByLessonId(accessToken, calendarId, snapshot.id)
    for (const event of matches) {
      if (!event.id) continue
      if (found.some((item) => item.calendarId === calendarId && item.eventId === event.id)) {
        continue
      }
      found.push({ calendarId, eventId: event.id })
    }
  }
  return found
}

export async function deleteLessonFromGoogleSnapshot(
  snapshot: GoogleLessonDeleteSnapshot,
): Promise<void> {
  if (snapshot.session_deducted) return

  const row = await getGoogleCalendarSyncRow()
  if (!row?.sync_enabled || !row.refresh_token) return

  try {
    await withGoogleAccessToken(row.refresh_token, async (accessToken) => {
      const targets = await resolveSnapshotGoogleEvents(accessToken, row, snapshot)
      for (const target of targets) {
        await deleteGoogleCalendarEvent(accessToken, target.calendarId, target.eventId)
        await clearGoogleDeleteRetry({
          ...snapshot,
          google_event_id: target.eventId,
          google_calendar_id: target.calendarId,
        })
      }
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await queueGoogleDeleteRetry(snapshot, message)
    throw error
  }
}

export async function pushLessonsToGoogle(lessonIds: string[]): Promise<void> {
  const unique = [...new Set(lessonIds.filter(Boolean))]
  for (const id of unique) {
    try {
      await pushLessonToGoogle(id)
    } catch (error) {
      console.error('[google-calendar] push failed for lesson', id, error)
    }
  }
}

export async function deleteLessonsFromGoogle(
  snapshots: GoogleLessonDeleteSnapshot[],
): Promise<void> {
  for (const snapshot of snapshots) {
    try {
      await deleteLessonFromGoogleSnapshot(snapshot)
    } catch (error) {
      console.error('[google-calendar] delete failed for lesson', snapshot.id, error)
    }
  }
}

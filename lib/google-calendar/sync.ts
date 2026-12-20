import 'server-only'

import { randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import {
  GOOGLE_CALENDAR_SYNC_ID,
  isGoogleCalendarConfigured,
  isPrimaryLessonCalendarName,
  isSecondaryLessonCalendarName,
  getGoogleCalendarWebhookSecret,
  getGoogleCalendarWebhookUrl,
} from '@/lib/google-calendar/config'
import {
  listGoogleCalendarEvents,
  listGoogleCalendars,
  stopGoogleCalendarWatch,
  watchGoogleCalendarEvents,
  withGoogleAccessToken,
  type GoogleEventsDeletedListQuery,
  type GoogleEventsFullListQuery,
  type GoogleEventsIncrementalListQuery,
} from '@/lib/google-calendar/client'
import {
  formatGoogleCalendarSyncError,
  isGoogleCalendarInvalidSyncQuery,
  isGoogleOAuthTokenRevoked,
} from '@/lib/google-calendar/errors'
import {
  getGoogleSyncRecoveryTimeBounds,
  getGoogleSyncTimeBounds,
} from '@/lib/google-calendar/event-mapper'
import {
  clearGoogleCalendarSyncToken,
  loadGoogleCalendarWatchRecords,
  saveGoogleCalendarWatchRecord,
} from '@/lib/google-calendar/calendar-watch-store'
import { isGoogleCalendarSyncTokenGone } from '@/lib/google-calendar/errors'
import { buildGoogleCalendarInstructorResolver, backfillGoogleCalendarInstructor, type GoogleCalendarInstructorResolver } from '@/lib/google-calendar/calendar-instructor'
import { buildMemberLookup, type MemberLookup } from '@/lib/google-calendar/member-matcher'
import {
  applyGoogleEventsBatch,
  enrichExistingMapFromGoogleLessonIds,
  loadExistingByGoogleEventId,
} from '@/lib/google-calendar/sync-apply'
import { dedupeGoogleCalendarLessons } from '@/lib/google-calendar/sync-dedupe'
import { revalidateLessonViews } from '@/lib/lesson-data-sync'
import {
  buildGoogleCalendarSyncDetail,
  emptyRunStats,
} from '@/lib/google-calendar/sync-status'
import type {
  GoogleCalendarEvent,
  GoogleCalendarSyncResult,
  GoogleCalendarSyncRow,
  GoogleCalendarSyncStatusValue,
} from '@/lib/google-calendar/types'

const SYNC_SELECT =
  'id, connected_email, refresh_token, calendar_id, calendar_name, sync_token, watch_channel_id, watch_resource_id, watch_expiration, calendar_id_2, calendar_name_2, sync_token_2, watch_channel_id_2, watch_resource_id_2, watch_expiration_2, sync_enabled, last_synced_at, last_sync_attempt_at, last_sync_error, sync_status, sync_status_detail, pending_member_count, updated_at'

const SYNC_ROW_DEFAULTS: Omit<GoogleCalendarSyncRow, 'id' | 'updated_at'> = {
  connected_email: null,
  refresh_token: null,
  calendar_id: null,
  calendar_name: null,
  sync_token: null,
  watch_channel_id: null,
  watch_resource_id: null,
  watch_expiration: null,
  calendar_id_2: null,
  calendar_name_2: null,
  sync_token_2: null,
  watch_channel_id_2: null,
  watch_resource_id_2: null,
  watch_expiration_2: null,
  sync_enabled: false,
  last_synced_at: null,
  last_sync_attempt_at: null,
  last_sync_error: null,
  sync_status: null,
  sync_status_detail: null,
  pending_member_count: 0,
}

type SyncCalendarOutcome = {
  calendarName: string
  calendarId: string
  ok: boolean
  error?: string
  fetched?: number
}

const LOOKUP_CACHE_MS = 60_000
let memberLookupCache: { lookup: MemberLookup; expiresAt: number } | null = null
let instructorResolverCache: {
  key: string
  resolver: GoogleCalendarInstructorResolver
  expiresAt: number
} | null = null

async function getMemberLookupCached(
  supabase: ReturnType<typeof createServiceRoleClient>,
  lightweight: boolean,
): Promise<MemberLookup> {
  if (
    lightweight &&
    memberLookupCache &&
    memberLookupCache.expiresAt > Date.now()
  ) {
    return memberLookupCache.lookup
  }
  const lookup = await buildMemberLookup(supabase)
  if (lightweight) {
    memberLookupCache = { lookup, expiresAt: Date.now() + LOOKUP_CACHE_MS }
  }
  return lookup
}

async function getInstructorResolverCached(
  supabase: ReturnType<typeof createServiceRoleClient>,
  row: GoogleCalendarSyncRow,
  lightweight: boolean,
): Promise<GoogleCalendarInstructorResolver> {
  const key = [
    row.calendar_id,
    row.calendar_id_2,
    row.calendar_name,
    row.calendar_name_2,
  ].join('|')
  if (
    lightweight &&
    instructorResolverCache &&
    instructorResolverCache.key === key &&
    instructorResolverCache.expiresAt > Date.now()
  ) {
    return instructorResolverCache.resolver
  }
  const resolver = await buildGoogleCalendarInstructorResolver(supabase, row)
  if (lightweight) {
    instructorResolverCache = {
      key,
      resolver,
      expiresAt: Date.now() + LOOKUP_CACHE_MS,
    }
  }
  return resolver
}

export function countGoogleSyncChanges(result: GoogleCalendarSyncResult): number {
  return result.created + result.updated + result.cancelled + result.linked
}

const MAX_FETCH_PAGES = 100

function isMissingGoogleSyncTable(error: { message?: string; code?: string } | null) {
  if (!error) return false
  const message = error.message ?? ''
  return (
    error.code === '42P01' ||
    message.includes('google_calendar_sync') ||
    message.includes('schema cache')
  )
}

function isMissingGoogleLessonColumn(error: { message?: string } | null) {
  if (!error) return false
  const message = error.message ?? ''
  return message.includes('google_event_id') || message.includes('google_sync_status')
}

export async function getGoogleCalendarSyncRow(): Promise<GoogleCalendarSyncRow | null> {
  const supabase = createServiceRoleClient()
  const { data, error } = await supabase
    .from('google_calendar_sync')
    .select(SYNC_SELECT)
    .eq('id', GOOGLE_CALENDAR_SYNC_ID)
    .maybeSingle()

  if (error) {
    if (isMissingGoogleSyncTable(error)) return null
    if (
      error.message.includes('last_sync_attempt_at') ||
      error.message.includes('sync_status')
    ) {
      const legacy = await supabase
        .from('google_calendar_sync')
        .select(
          'id, connected_email, refresh_token, calendar_id, calendar_name, sync_token, watch_channel_id, watch_resource_id, watch_expiration, calendar_id_2, calendar_name_2, sync_token_2, watch_channel_id_2, watch_resource_id_2, watch_expiration_2, sync_enabled, last_synced_at, last_sync_error, pending_member_count, updated_at',
        )
        .eq('id', GOOGLE_CALENDAR_SYNC_ID)
        .maybeSingle()
      if (legacy.error) throw new Error(legacy.error.message)
      if (!legacy.data) return null
      return {
        ...SYNC_ROW_DEFAULTS,
        ...(legacy.data as GoogleCalendarSyncRow),
        id: GOOGLE_CALENDAR_SYNC_ID,
      }
    }
    throw new Error(error.message)
  }

  if (!data) return null
  return {
    ...SYNC_ROW_DEFAULTS,
    ...(data as GoogleCalendarSyncRow),
  }
}

export async function upsertGoogleCalendarSyncRow(
  patch: Partial<Omit<GoogleCalendarSyncRow, 'id' | 'updated_at'>>,
): Promise<GoogleCalendarSyncRow> {
  const supabase = createServiceRoleClient()
  const current = await getGoogleCalendarSyncRow()

  const payload: GoogleCalendarSyncRow = {
    id: GOOGLE_CALENDAR_SYNC_ID,
    updated_at: new Date().toISOString(),
    ...(SYNC_ROW_DEFAULTS as Omit<GoogleCalendarSyncRow, 'id' | 'updated_at'>),
    ...(current ?? {}),
  }

  for (const [key, value] of Object.entries(patch) as [
    keyof Omit<GoogleCalendarSyncRow, 'id' | 'updated_at'>,
    GoogleCalendarSyncRow[keyof GoogleCalendarSyncRow],
  ][]) {
    payload[key] = value as never
  }

  const { data, error } = await supabase
    .from('google_calendar_sync')
    .upsert(payload)
    .select(SYNC_SELECT)
    .single()

  if (error) {
    if (isMissingGoogleSyncTable(error)) {
      throw new Error(
        'google_calendar_sync 테이블이 없습니다. supabase/add-google-calendar-sync.sql을 실행해 주세요.',
      )
    }
    if (
      error.message.includes('last_sync_attempt_at') ||
      error.message.includes('sync_status')
    ) {
      const {
        last_sync_attempt_at: _a,
        sync_status: _b,
        sync_status_detail: _c,
        ...legacyPayload
      } = payload
      const legacyResult = await supabase
        .from('google_calendar_sync')
        .upsert(legacyPayload)
        .select(
          'id, connected_email, refresh_token, calendar_id, calendar_name, sync_token, watch_channel_id, watch_resource_id, watch_expiration, calendar_id_2, calendar_name_2, sync_token_2, watch_channel_id_2, watch_resource_id_2, watch_expiration_2, sync_enabled, last_synced_at, last_sync_error, pending_member_count, updated_at',
        )
        .single()
      if (legacyResult.error) throw new Error(legacyResult.error.message)
      return {
        ...SYNC_ROW_DEFAULTS,
        ...(legacyResult.data as GoogleCalendarSyncRow),
      }
    }
    throw new Error(error.message)
  }

  return data as GoogleCalendarSyncRow
}

/** OAuth 토큰 만료·취소 시 동기화 상태 기록 (폰 반영 중단 알림용) */
export async function recordGoogleCalendarAuthFailure(
  error: unknown,
): Promise<void> {
  if (!isGoogleOAuthTokenRevoked(error)) return

  const row = await getGoogleCalendarSyncRow()
  if (!row?.refresh_token) return

  const message = formatGoogleCalendarSyncError(error)
  await upsertGoogleCalendarSyncRow({
    last_sync_error: message,
    sync_status: 'failure',
    last_sync_attempt_at: new Date().toISOString(),
  })

  revalidatePath('/dashboard/settings/google-calendar')
  revalidatePath('/dashboard/calendar')
}

export async function clearGoogleCalendarSyncRow(): Promise<void> {
  const supabase = createServiceRoleClient()
  await supabase.from('google_calendar_sync').delete().eq('id', GOOGLE_CALENDAR_SYNC_ID)
}

async function countPendingMemberLessons(
  supabase: ReturnType<typeof createServiceRoleClient>,
): Promise<number> {
  const { count, error } = await supabase
    .from('lessons')
    .select('id', { count: 'exact', head: true })
    .eq('google_sync_status', 'pending_member')

  if (error) {
    if (isMissingGoogleLessonColumn(error)) return 0
    return 0
  }

  return count ?? 0
}

type CalendarFetchResult = {
  events: GoogleCalendarEvent[]
  nextSyncToken: string | null
  recoveredFromExpiredToken: boolean
}

async function paginateGoogleCalendarEvents(
  accessToken: string,
  calendarId: string,
  query:
    | GoogleEventsFullListQuery
    | GoogleEventsIncrementalListQuery
    | GoogleEventsDeletedListQuery,
): Promise<{ events: GoogleCalendarEvent[]; nextSyncToken: string | null }> {
  const events: GoogleCalendarEvent[] = []
  let pageToken: string | null = null
  let nextSyncToken: string | null = null
  let pages = 0

  do {
    const pageQuery = { ...query, pageToken }

    const response = await listGoogleCalendarEvents(accessToken, calendarId, pageQuery)

    events.push(...(response.items ?? []))
    pageToken = response.nextPageToken ?? null
    if (response.nextSyncToken) {
      nextSyncToken = response.nextSyncToken
    }
    pages += 1
  } while (pageToken && pages < MAX_FETCH_PAGES)

  if (pageToken) {
    console.warn(
      `[google-calendar] event fetch capped at ${MAX_FETCH_PAGES} pages for calendar ${calendarId}`,
    )
  }

  return { events, nextSyncToken }
}

function mergeCancelledGoogleEvents(
  primary: GoogleCalendarEvent[],
  deleted: GoogleCalendarEvent[],
): GoogleCalendarEvent[] {
  const byId = new Map<string, GoogleCalendarEvent>()
  for (const event of primary) {
    if (event.id) byId.set(event.id, event)
  }
  for (const event of deleted) {
    if (!event.id || event.status !== 'cancelled') continue
    if (!byId.has(event.id)) byId.set(event.id, event)
  }
  return [...byId.values()]
}

async function fetchEventsFullSync(
  accessToken: string,
  calendarId: string,
  recovery = false,
): Promise<{ events: GoogleCalendarEvent[]; nextSyncToken: string | null }> {
  const bounds = recovery ? getGoogleSyncRecoveryTimeBounds() : getGoogleSyncTimeBounds()

  const full = await paginateGoogleCalendarEvents(accessToken, calendarId, {
    mode: 'full',
    timeMin: bounds.timeMin,
    timeMax: bounds.timeMax,
  })

  try {
    const deleted = await paginateGoogleCalendarEvents(accessToken, calendarId, {
      mode: 'deleted',
      updatedMin: bounds.timeMin,
    })
    return {
      events: mergeCancelledGoogleEvents(full.events, deleted.events),
      nextSyncToken: full.nextSyncToken,
    }
  } catch (error) {
    console.warn(
      '[google-calendar] deleted-event scan skipped:',
      error instanceof Error ? error.message : error,
    )
    return full
  }
}

async function fetchEventsForCalendar(
  accessToken: string,
  calendarId: string,
  options: { syncToken?: string | null; forceFull?: boolean },
): Promise<CalendarFetchResult> {
  const useIncremental = Boolean(options.syncToken) && !options.forceFull

  if (useIncremental && options.syncToken) {
    try {
      const incremental = await paginateGoogleCalendarEvents(accessToken, calendarId, {
        mode: 'incremental',
        syncToken: options.syncToken,
      })
      return { ...incremental, recoveredFromExpiredToken: false }
    } catch (error) {
      if (!isGoogleCalendarInvalidSyncQuery(error)) {
        throw error
      }
      if (isGoogleCalendarSyncTokenGone(error)) {
        await clearGoogleCalendarSyncToken(calendarId)
        const current = await getGoogleCalendarSyncRow()
        if (current?.calendar_id === calendarId) {
          await upsertGoogleCalendarSyncRow({ sync_token: null })
        } else if (current?.calendar_id_2 === calendarId) {
          await upsertGoogleCalendarSyncRow({ sync_token_2: null })
        }
        console.info(
          `[google-calendar] syncToken 410 for ${calendarId}, cleared token and running recovery sync`,
        )
      } else {
        console.info(
          `[google-calendar] syncToken invalid for ${calendarId}, retrying full sync`,
        )
      }
      const full = await fetchEventsFullSync(
        accessToken,
        calendarId,
        isGoogleCalendarSyncTokenGone(error),
      )
      return { ...full, recoveredFromExpiredToken: true }
    }
  }

  const full = await fetchEventsFullSync(accessToken, calendarId)
  return { ...full, recoveredFromExpiredToken: false }
}

function buildLessonCalendarPatch(
  row: GoogleCalendarSyncRow,
  lessonCalendars: { id: string; summary: string }[],
): Partial<GoogleCalendarSyncRow> {
  const primary = lessonCalendars.find((calendar) =>
    isPrimaryLessonCalendarName(calendar.summary),
  )
  const secondary = lessonCalendars.find((calendar) =>
    isSecondaryLessonCalendarName(calendar.summary),
  )

  const patch: Partial<GoogleCalendarSyncRow> = {}

  if (primary && primary.id !== row.calendar_id) {
    patch.calendar_id = primary.id
    patch.calendar_name = primary.summary
    patch.sync_token = null
    patch.watch_channel_id = null
    patch.watch_resource_id = null
    patch.watch_expiration = null
  }

  if (secondary?.id !== row.calendar_id_2) {
    patch.calendar_id_2 = secondary?.id ?? null
    patch.calendar_name_2 = secondary?.summary ?? null
    patch.sync_token_2 = null
    patch.watch_channel_id_2 = null
    patch.watch_resource_id_2 = null
    patch.watch_expiration_2 = null
  }

  return patch
}

async function refreshLessonCalendarIds(
  row: GoogleCalendarSyncRow,
  accessToken: string,
): Promise<GoogleCalendarSyncRow> {
  const calendars = await listGoogleCalendars(accessToken)
  const patch = buildLessonCalendarPatch(row, findLessonCalendars(calendars))
  if (Object.keys(patch).length === 0) return row
  return upsertGoogleCalendarSyncRow(patch)
}

function buildSyncStatusMessage(outcomes: SyncCalendarOutcome[]): string {
  const failed = outcomes.filter((item) => !item.ok)
  if (failed.length === 0) return ''
  const names = failed.map((item) => item.calendarName).join(', ')
  const firstError = failed[0]?.error ?? '알 수 없는 오류'
  if (failed.length === 1) {
    return `「${names}」 캘린더 동기화 실패: ${firstError}`
  }
  return `「${names}」 캘린더 동기화 실패. ${firstError}`
}

function resolveSyncStatus(outcomes: SyncCalendarOutcome[]): GoogleCalendarSyncStatusValue {
  const successCount = outcomes.filter((item) => item.ok).length
  if (successCount === outcomes.length) return 'success'
  if (successCount === 0) return 'failure'
  return 'partial_success'
}

export async function syncGoogleCalendarLessons(options?: {
  reason?: string
  forceFull?: boolean
  skipDedupe?: boolean
  lightweight?: boolean
  calendarId?: string | null
}): Promise<GoogleCalendarSyncResult> {
  const emptyResult = {
    created: 0,
    updated: 0,
    linked: 0,
    cancelled: 0,
    pendingMember: 0,
    skipped: 0,
  }

  if (!isGoogleCalendarConfigured()) {
    return emptyResult
  }

  let row = await getGoogleCalendarSyncRow()
  if (!row?.refresh_token || !row.calendar_id || !row.sync_enabled) {
    return emptyResult
  }

  const lightweight = Boolean(options?.lightweight)
  const supabase = createServiceRoleClient()
  const attemptAt = new Date().toISOString()
  const runStats = emptyRunStats()

  if (!lightweight) {
    await upsertGoogleCalendarSyncRow({
      sync_status: 'syncing',
      last_sync_attempt_at: attemptAt,
      sync_status_detail: buildGoogleCalendarSyncDetail({ run: runStats }),
    })
  }

  const aggregated: GoogleCalendarSyncResult = {
    created: 0,
    updated: 0,
    linked: 0,
    cancelled: 0,
    pendingMember: 0,
    skipped: 0,
  }

  const syncTokenPatch: Partial<GoogleCalendarSyncRow> = {}
  const calendarOutcomes: SyncCalendarOutcome[] = []
  let deduped = 0

  if (!options?.skipDedupe && !lightweight && (options?.forceFull || !row.sync_token)) {
    try {
      deduped = await dedupeGoogleCalendarLessons()
      runStats.deduped = deduped
    } catch (error) {
      console.warn(
        '[google-calendar] dedupe skipped:',
        error instanceof Error ? error.message : error,
      )
    }
  }

  const googleAccountId = row.connected_email ?? 'default'

  try {
    const memberLookup = await getMemberLookupCached(supabase, lightweight)

    await withGoogleAccessToken(row.refresh_token, async (accessToken) => {
      if (!lightweight) {
        row = await refreshLessonCalendarIds(row!, accessToken)
      }
      const instructorResolver = await getInstructorResolverCached(
        supabase,
        row!,
        lightweight,
      )

      const currentRow = row!
      const mappingWatches = await loadGoogleCalendarWatchRecords()
      const mappingToken = (calendarId: string, fallback: string | null) =>
        mappingWatches.find((item) => item.calendarId === calendarId)?.syncToken ?? fallback

      const calendarsToSync: {
        calendarId: string
        calendarName: string
        syncToken: string | null
        syncTokenKey: 'sync_token' | 'sync_token_2'
      }[] = [
        {
          calendarId: currentRow.calendar_id!,
          calendarName: currentRow.calendar_name ?? '수업',
          syncToken: mappingToken(currentRow.calendar_id!, currentRow.sync_token),
          syncTokenKey: 'sync_token',
        },
      ]

      if (currentRow.calendar_id_2) {
        calendarsToSync.push({
          calendarId: currentRow.calendar_id_2,
          calendarName: currentRow.calendar_name_2 ?? '수업2',
          syncToken: mappingToken(currentRow.calendar_id_2, currentRow.sync_token_2),
          syncTokenKey: 'sync_token_2',
        })
      }

      const scopedCalendars = options?.calendarId
        ? calendarsToSync.filter((calendar) => calendar.calendarId === options.calendarId)
        : calendarsToSync

      await Promise.all(
        scopedCalendars.map(async (calendar) => {
          try {
            const { events, nextSyncToken } = await fetchEventsForCalendar(
              accessToken,
              calendar.calendarId,
              {
                syncToken: calendar.syncToken,
                forceFull: options?.forceFull,
              },
            )

            runStats.processed += events.length

            if (nextSyncToken) {
              syncTokenPatch[calendar.syncTokenKey] = nextSyncToken
              await saveGoogleCalendarWatchRecord({
                calendarId: calendar.calendarId,
                calendarName: calendar.calendarName,
                syncToken: nextSyncToken,
              })
            }

            if (events.length === 0) {
              calendarOutcomes.push({
                calendarName: calendar.calendarName,
                calendarId: calendar.calendarId,
                ok: true,
                fetched: 0,
              })
              return
            }

            const googleEventIds = events
              .map((event) => event.id)
              .filter((id): id is string => Boolean(id))

            if (options?.reason) {
              console.info('[google-calendar] sync batch', {
                reason: options.reason,
                calendarId: calendar.calendarId,
                fetched: events.length,
                google_event_ids: googleEventIds.slice(0, 20),
              })
            }

            const existingMap = await loadExistingByGoogleEventId(supabase, googleEventIds, {
              googleAccountId,
              googleCalendarId: calendar.calendarId,
            })
            await enrichExistingMapFromGoogleLessonIds(
              supabase,
              events,
              existingMap,
            )

            const calendarInstructorId = instructorResolver.resolveInstructorId(
              calendar.calendarId,
            )

            const result = await applyGoogleEventsBatch(
              supabase,
              events,
              memberLookup,
              existingMap,
              calendar.calendarId,
              googleAccountId,
              calendarInstructorId,
            )

            if (!lightweight) {
              await backfillGoogleCalendarInstructor(
                supabase,
                calendar.calendarId,
                calendarInstructorId,
              )
            }

            aggregated.created += result.created
            aggregated.updated += result.updated
            aggregated.linked += result.linked
            aggregated.cancelled += result.cancelled
            aggregated.pendingMember += result.pendingMember
            aggregated.skipped += result.skipped

            runStats.created += result.created
            runStats.updated += result.updated
            runStats.cancelled += result.cancelled
            runStats.pendingMember += result.pendingMember
            runStats.skipped += result.skipped

            calendarOutcomes.push({
              calendarName: calendar.calendarName,
              calendarId: calendar.calendarId,
              ok: true,
              fetched: events.length,
            })

            if (options?.reason) {
              console.info('[google-calendar] sync complete', options.reason, {
                calendarId: calendar.calendarId,
                ...result,
                fetched: events.length,
              })
            }
          } catch (error) {
            const message = formatGoogleCalendarSyncError(error)
            calendarOutcomes.push({
              calendarName: calendar.calendarName,
              calendarId: calendar.calendarId,
              ok: false,
              error: message,
            })
            console.error('[google-calendar] calendar sync failed', {
              calendarId: calendar.calendarId,
              error: message,
            })
          }
        }),
      )
    })

    const syncStatus = resolveSyncStatus(calendarOutcomes)
    const allSucceeded = syncStatus === 'success'

    if (lightweight) {
      const hasTokenUpdate = Object.keys(syncTokenPatch).length > 0
      const hasChanges = countGoogleSyncChanges(aggregated) > 0
      if (hasTokenUpdate || hasChanges || !allSucceeded) {
        await upsertGoogleCalendarSyncRow({
          ...syncTokenPatch,
          ...(allSucceeded
            ? {
                last_synced_at: new Date().toISOString(),
                last_sync_error: null,
                sync_status: 'success' as const,
              }
            : {
                last_sync_error: buildSyncStatusMessage(calendarOutcomes),
                sync_status: syncStatus,
              }),
        })
      }
    } else {
      const pendingCount = await countPendingMemberLessons(supabase)
      runStats.pendingMember = pendingCount

      await upsertGoogleCalendarSyncRow({
        ...syncTokenPatch,
        ...(allSucceeded
          ? { last_synced_at: new Date().toISOString(), last_sync_error: null }
          : { last_sync_error: buildSyncStatusMessage(calendarOutcomes) }),
        sync_status: syncStatus,
        sync_status_detail: buildGoogleCalendarSyncDetail({
          run: runStats,
          succeeded: calendarOutcomes.filter((item) => item.ok).map((item) => item.calendarName),
          failed: calendarOutcomes
            .filter((item) => !item.ok)
            .map((item) => ({ name: item.calendarName, error: item.error })),
        }),
        pending_member_count: pendingCount,
      })
    }

    aggregated.syncStatus = syncStatus
    aggregated.deduped = deduped

    if (syncStatus === 'failure') {
      throw new Error(buildSyncStatusMessage(calendarOutcomes))
    }

    if (countGoogleSyncChanges(aggregated) > 0 || deduped > 0) {
      revalidateLessonViews()
      console.info('[lesson-sync] cache invalidation', {
        reason: options?.reason ?? 'sync',
        changed: countGoogleSyncChanges(aggregated),
        deduped,
      })
    }

    return aggregated
  } catch (error) {
    const message = formatGoogleCalendarSyncError(error)
    console.error('[google-calendar] sync failed:', error)
    await upsertGoogleCalendarSyncRow({
      last_sync_error: message,
      sync_status: 'failure',
      sync_status_detail: buildGoogleCalendarSyncDetail({
        run: runStats,
        succeeded: calendarOutcomes.filter((item) => item.ok).map((item) => item.calendarName),
        failed:
          calendarOutcomes.length > 0
            ? calendarOutcomes
                .filter((item) => !item.ok)
                .map((item) => ({ name: item.calendarName, error: item.error ?? message }))
            : [{ name: '전체', error: message }],
      }),
    })
    throw new Error(message)
  }
}

const STALE_SYNC_LOCK_MS = 5 * 60 * 1000

export function isGoogleCalendarSyncInProgress(row: GoogleCalendarSyncRow | null): boolean {
  if (row?.sync_status !== 'syncing') return false
  const attemptAt = row.last_sync_attempt_at
  if (!attemptAt) return true
  const startedMs = Date.parse(attemptAt)
  if (!Number.isFinite(startedMs)) return false
  return Date.now() - startedMs < STALE_SYNC_LOCK_MS
}

type WatchChannelFields = {
  channelId: string | null
  resourceId: string | null
  expiration: string | null
}

async function ensureWatchForCalendar(
  accessToken: string,
  calendarId: string,
  watch: WatchChannelFields,
): Promise<{ watch_channel_id: string; watch_resource_id: string | null; watch_expiration: string }> {
  const expiresAt = watch.expiration ? Date.parse(watch.expiration) : 0
  const renewBeforeMs = 24 * 60 * 60 * 1000
  if (watch.channelId && watch.resourceId && expiresAt - Date.now() > renewBeforeMs) {
    return {
      watch_channel_id: watch.channelId,
      watch_resource_id: watch.resourceId,
      watch_expiration: watch.expiration!,
    }
  }

  if (watch.channelId && watch.resourceId) {
    try {
      await stopGoogleCalendarWatch(accessToken, watch.channelId, watch.resourceId)
    } catch {
      // ignore stale channel stop failures
    }
  }

  const channelId = randomUUID()
  const expiration = Date.now() + 6 * 24 * 60 * 60 * 1000
  const watchToken = getGoogleCalendarWebhookSecret()
  const nextWatch = await watchGoogleCalendarEvents(accessToken, calendarId, {
    id: channelId,
    address: getGoogleCalendarWebhookUrl(),
    token: watchToken,
    expiration,
  })

  return {
    watch_channel_id: channelId,
    watch_resource_id: nextWatch.resourceId ?? null,
    watch_expiration: nextWatch.expiration
      ? new Date(Number(nextWatch.expiration)).toISOString()
      : new Date(expiration).toISOString(),
  }
}

export async function ensureGoogleCalendarWatch(): Promise<void> {
  let row = await getGoogleCalendarSyncRow()
  if (!row?.refresh_token || !row.calendar_id || !row.sync_enabled) return

  await withGoogleAccessToken(row.refresh_token, async (accessToken) => {
    row = await refreshLessonCalendarIds(row!, accessToken)
    const currentRow = row!

    const mappingWatches = await loadGoogleCalendarWatchRecords()
    const patch: Partial<GoogleCalendarSyncRow> = {}
    let renewError: unknown = null

    try {
      const primaryMapping = mappingWatches.find((item) => item.calendarId === currentRow.calendar_id)
      const primaryWatch = await ensureWatchForCalendar(
        accessToken,
        currentRow.calendar_id!,
        {
          channelId: primaryMapping?.channelId ?? currentRow.watch_channel_id,
          resourceId: primaryMapping?.resourceId ?? currentRow.watch_resource_id,
          expiration: primaryMapping?.expiration ?? currentRow.watch_expiration,
        },
      )
      patch.watch_channel_id = primaryWatch.watch_channel_id
      patch.watch_resource_id = primaryWatch.watch_resource_id
      patch.watch_expiration = primaryWatch.watch_expiration
      await saveGoogleCalendarWatchRecord({
        calendarId: currentRow.calendar_id!,
        calendarName: currentRow.calendar_name ?? '수업',
        channelId: primaryWatch.watch_channel_id,
        resourceId: primaryWatch.watch_resource_id,
        expiration: primaryWatch.watch_expiration,
        token: getGoogleCalendarWebhookSecret(),
      })
    } catch (error) {
      renewError = error
      console.error(
        '[google-calendar] primary watch renew failed:',
        error instanceof Error ? error.message : error,
      )
    }

    if (currentRow.calendar_id_2) {
      try {
        const secondaryMapping = mappingWatches.find((item) => item.calendarId === currentRow.calendar_id_2)
        const secondaryWatch = await ensureWatchForCalendar(
          accessToken,
          currentRow.calendar_id_2,
          {
            channelId: secondaryMapping?.channelId ?? currentRow.watch_channel_id_2,
            resourceId: secondaryMapping?.resourceId ?? currentRow.watch_resource_id_2,
            expiration: secondaryMapping?.expiration ?? currentRow.watch_expiration_2,
          },
        )
        patch.watch_channel_id_2 = secondaryWatch.watch_channel_id
        patch.watch_resource_id_2 = secondaryWatch.watch_resource_id
        patch.watch_expiration_2 = secondaryWatch.watch_expiration
        await saveGoogleCalendarWatchRecord({
          calendarId: currentRow.calendar_id_2,
          calendarName: currentRow.calendar_name_2 ?? '수업2',
          channelId: secondaryWatch.watch_channel_id,
          resourceId: secondaryWatch.watch_resource_id,
          expiration: secondaryWatch.watch_expiration,
          token: getGoogleCalendarWebhookSecret(),
        })
      } catch (error) {
        renewError = renewError ?? error
        console.error(
          '[google-calendar] secondary watch renew failed:',
          error instanceof Error ? error.message : error,
        )
      }
    }

    if (Object.keys(patch).length) {
      await upsertGoogleCalendarSyncRow(patch)
    }
    if (renewError) throw renewError
  })
}

export function findLessonCalendars(
  calendars: { id: string; summary?: string }[],
): { id: string; summary: string }[] {
  const found: { id: string; summary: string }[] = []
  const primary = calendars.find((calendar) =>
    isPrimaryLessonCalendarName(calendar.summary),
  )
  if (primary?.id) {
    found.push({ id: primary.id, summary: primary.summary!.trim() })
  }
  const secondary = calendars.find((calendar) =>
    isSecondaryLessonCalendarName(calendar.summary),
  )
  if (secondary?.id) {
    found.push({ id: secondary.id, summary: secondary.summary!.trim() })
  }
  return found
}

export function findLessonCalendarId(
  calendars: { id: string; summary?: string }[],
): { id: string; summary: string } | null {
  const match = calendars.find((calendar) =>
    isPrimaryLessonCalendarName(calendar.summary),
  )
  if (!match?.id) return null
  return { id: match.id, summary: match.summary!.trim() }
}

export function getConnectedCalendarNames(row: GoogleCalendarSyncRow | null): string[] {
  if (!row) return []
  return [row.calendar_name, row.calendar_name_2].filter(
    (name): name is string => Boolean(name?.trim()),
  )
}

export async function stopGoogleCalendarWatchForRow(
  row: GoogleCalendarSyncRow,
): Promise<void> {
  if (!row.refresh_token) return

  try {
    await withGoogleAccessToken(row.refresh_token, async (accessToken) => {
      const channels: { channelId: string; resourceId: string }[] = []
      if (row.watch_channel_id && row.watch_resource_id) {
        channels.push({
          channelId: row.watch_channel_id,
          resourceId: row.watch_resource_id,
        })
      }
      if (row.watch_channel_id_2 && row.watch_resource_id_2) {
        channels.push({
          channelId: row.watch_channel_id_2,
          resourceId: row.watch_resource_id_2,
        })
      }
      const mappingWatches = await loadGoogleCalendarWatchRecords()
      for (const mapping of mappingWatches) {
        if (!mapping.channelId || !mapping.resourceId) continue
        if (channels.some((channel) => channel.channelId === mapping.channelId)) continue
        channels.push({
          channelId: mapping.channelId,
          resourceId: mapping.resourceId,
        })
      }

      for (const channel of channels) {
        try {
          await stopGoogleCalendarWatch(
            accessToken,
            channel.channelId,
            channel.resourceId,
          )
        } catch {
          // ignore per-channel stop failures
        }
      }
    })
  } catch {
    // 토큰 만료·취소 시 Google API 호출 없이 로컬 연결 해제만 진행
  }
}

export async function listPendingGoogleSyncLessons(limit = 20) {
  const supabase = createServiceRoleClient()
  const { data, error } = await supabase
    .from('lessons')
    .select('id, title, lesson_date, start_time, created_at, member_id')
    .eq('google_sync_status', 'pending_member')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    if (isMissingGoogleLessonColumn(error)) return []
    return []
  }

  return data ?? []
}

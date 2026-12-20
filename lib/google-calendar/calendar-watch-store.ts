import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import {
  isPrimaryLessonCalendarName,
  isSecondaryLessonCalendarName,
} from '@/lib/google-calendar/config'

export type GoogleCalendarWatchRecord = {
  mappingId: string | null
  calendarId: string
  calendarName: string
  syncToken: string | null
  channelId: string | null
  resourceId: string | null
  expiration: string | null
  token: string | null
}

const WATCH_SELECT =
  'id, google_calendar_id, calendar_name, sync_token, watch_channel_id, watch_resource_id, watch_expiration, watch_token'

function isMissingWatchColumn(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false
  const message = error.message ?? ''
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    message.includes('watch_channel_id') ||
    message.includes('sync_token') ||
    message.includes('watch_token')
  )
}

function isLessonCalendarName(name: string | null | undefined): boolean {
  return isPrimaryLessonCalendarName(name) || isSecondaryLessonCalendarName(name)
}

export async function loadGoogleCalendarWatchRecords(): Promise<GoogleCalendarWatchRecord[]> {
  const supabase = createServiceRoleClient()
  const { data, error } = await supabase
    .from('google_calendar_mappings')
    .select(WATCH_SELECT)
    .eq('center_id', 'default')

  if (error) {
    if (isMissingWatchColumn(error) || error.message?.includes('google_calendar_mappings')) {
      return []
    }
    throw new Error(error.message)
  }

  return (data ?? [])
    .filter((row) => isLessonCalendarName(row.calendar_name))
    .filter((row) => row.google_calendar_id && !String(row.google_calendar_id).startsWith('pending:'))
    .map((row) => ({
      mappingId: row.id ? String(row.id) : null,
      calendarId: String(row.google_calendar_id),
      calendarName: String(row.calendar_name),
      syncToken: row.sync_token ? String(row.sync_token) : null,
      channelId: row.watch_channel_id ? String(row.watch_channel_id) : null,
      resourceId: row.watch_resource_id ? String(row.watch_resource_id) : null,
      expiration: row.watch_expiration ? String(row.watch_expiration) : null,
      token: row.watch_token ? String(row.watch_token) : null,
    }))
}

export async function findGoogleCalendarWatchByChannelId(
  channelId: string,
): Promise<GoogleCalendarWatchRecord | null> {
  const trimmed = channelId.trim()
  if (!trimmed) return null
  const records = await loadGoogleCalendarWatchRecords()
  return records.find((row) => row.channelId === trimmed) ?? null
}

export async function saveGoogleCalendarWatchRecord(input: {
  calendarId: string
  calendarName: string
  syncToken?: string | null
  channelId?: string | null
  resourceId?: string | null
  expiration?: string | null
  token?: string | null
}): Promise<void> {
  const supabase = createServiceRoleClient()
  const patch: Record<string, unknown> = {
    google_calendar_id: input.calendarId,
    calendar_name: input.calendarName,
    updated_at: new Date().toISOString(),
  }
  if (input.syncToken !== undefined) patch.sync_token = input.syncToken
  if (input.channelId !== undefined) patch.watch_channel_id = input.channelId
  if (input.resourceId !== undefined) patch.watch_resource_id = input.resourceId
  if (input.expiration !== undefined) patch.watch_expiration = input.expiration
  if (input.token !== undefined) patch.watch_token = input.token

  const existing = await supabase
    .from('google_calendar_mappings')
    .select('id')
    .eq('center_id', 'default')
    .eq('calendar_name', input.calendarName)
    .maybeSingle()

  if (existing.error && isMissingWatchColumn(existing.error)) return
  if (existing.error && !existing.error.message?.includes('google_calendar_mappings')) {
    throw new Error(existing.error.message)
  }

  if (existing.data?.id) {
    const { error } = await supabase
      .from('google_calendar_mappings')
      .update(patch)
      .eq('id', existing.data.id)
    if (error && !isMissingWatchColumn(error)) throw new Error(error.message)
    return
  }

  const { error } = await supabase.from('google_calendar_mappings').insert({
    center_id: 'default',
    ...patch,
  })
  if (error && !isMissingWatchColumn(error) && !error.message?.includes('google_calendar_mappings')) {
    throw new Error(error.message)
  }
}

export async function clearGoogleCalendarSyncToken(calendarId: string): Promise<void> {
  const supabase = createServiceRoleClient()
  const { error } = await supabase
    .from('google_calendar_mappings')
    .update({ sync_token: null, updated_at: new Date().toISOString() })
    .eq('google_calendar_id', calendarId)
  if (error && !isMissingWatchColumn(error) && !error.message?.includes('google_calendar_mappings')) {
    console.warn('[google-calendar] mapping sync token clear failed:', error.message)
  }
}

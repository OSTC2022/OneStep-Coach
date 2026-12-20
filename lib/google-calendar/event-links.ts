import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'

export type GoogleCalendarEventLink = {
  lessonId: string
  occurrenceDate: string
  googleEventId: string
  googleCalendarId: string
}

function isMissingLinkTable(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false
  const message = error.message ?? ''
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    message.includes('google_calendar_event_links') ||
    message.includes('does not exist') ||
    message.includes('Could not find the table')
  )
}

export async function findGoogleCalendarEventLink(
  lessonId: string,
  occurrenceDate: string,
): Promise<GoogleCalendarEventLink | null> {
  if (!lessonId || !occurrenceDate) return null
  const supabase = createServiceRoleClient()
  const { data, error } = await supabase
    .from('google_calendar_event_links')
    .select('lesson_id, occurrence_date, google_event_id, google_calendar_id')
    .eq('lesson_id', lessonId)
    .eq('occurrence_date', occurrenceDate)
    .maybeSingle()

  if (error) {
    if (!isMissingLinkTable(error)) {
      console.warn('[google-calendar] event link read failed:', error.message)
    }
    return null
  }
  if (!data?.google_event_id || !data.google_calendar_id) return null
  return {
    lessonId: String(data.lesson_id),
    occurrenceDate: String(data.occurrence_date),
    googleEventId: String(data.google_event_id),
    googleCalendarId: String(data.google_calendar_id),
  }
}

export async function saveGoogleCalendarEventLink(
  link: GoogleCalendarEventLink,
): Promise<'saved' | 'duplicate' | 'skipped'> {
  if (!link.lessonId || !link.occurrenceDate || !link.googleEventId || !link.googleCalendarId) {
    return 'skipped'
  }

  const existing = await findGoogleCalendarEventLink(link.lessonId, link.occurrenceDate)
  if (existing && existing.googleEventId !== link.googleEventId) {
    return 'duplicate'
  }

  const supabase = createServiceRoleClient()
  const { error } = await supabase.from('google_calendar_event_links').upsert(
    {
      lesson_id: link.lessonId,
      occurrence_date: link.occurrenceDate,
      google_event_id: link.googleEventId,
      google_calendar_id: link.googleCalendarId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'lesson_id,occurrence_date' },
  )

  if (error) {
    if (isMissingLinkTable(error)) return 'skipped'
    if (error.code === '23505' || error.message.includes('duplicate')) return 'duplicate'
    console.warn('[google-calendar] event link write failed:', error.message)
    return 'skipped'
  }
  return 'saved'
}

export async function clearGoogleCalendarEventLink(
  lessonId: string,
  occurrenceDate?: string | null,
): Promise<void> {
  if (!lessonId) return
  const supabase = createServiceRoleClient()
  let query = supabase.from('google_calendar_event_links').delete().eq('lesson_id', lessonId)
  if (occurrenceDate) query = query.eq('occurrence_date', occurrenceDate)
  const { error } = await query
  if (error && !isMissingLinkTable(error)) {
    console.warn('[google-calendar] event link clear failed:', error.message)
  }
}

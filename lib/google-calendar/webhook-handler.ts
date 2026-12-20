import 'server-only'

import { revalidatePath } from 'next/cache'
import {
  ensureGoogleCalendarWatch,
  syncGoogleCalendarLessons,
} from '@/lib/google-calendar/sync'

export async function handleGoogleCalendarWebhookSync(
  calendarId?: string | null,
): Promise<void> {
  await ensureGoogleCalendarWatch()
  await syncGoogleCalendarLessons({
    reason: 'webhook',
    skipDedupe: true,
    calendarId: calendarId ?? null,
  })
  revalidatePath('/dashboard/calendar')
  revalidatePath('/dashboard')
}

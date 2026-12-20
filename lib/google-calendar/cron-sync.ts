import 'server-only'

import { isGoogleCalendarConfigured } from '@/lib/google-calendar/config'
import {
  countGoogleSyncChanges,
  ensureGoogleCalendarWatch,
  getGoogleCalendarSyncRow,
  isGoogleCalendarSyncInProgress,
  syncGoogleCalendarLessons,
} from '@/lib/google-calendar/sync'
import { pushPendingGoogleLessons } from '@/lib/google-calendar/push-pending'
import { loadGoogleCalendarWatchRecords } from '@/lib/google-calendar/calendar-watch-store'

/** 마지막 성공 동기화가 이 시간보다 오래되면 cron에서 상태까지 갱신 */
const STALE_SYNC_MS = 20 * 60 * 1000

function channelStillActive(channelId: string | null | undefined, expiration: string | null | undefined) {
  if (!channelId || !expiration) return false
  const expiresAt = Date.parse(expiration)
  return Number.isFinite(expiresAt) && expiresAt > Date.now()
}

async function isWatchActive(
  row: NonNullable<Awaited<ReturnType<typeof getGoogleCalendarSyncRow>>>,
) {
  const mappings = await loadGoogleCalendarWatchRecords()
  const primaryMapping = mappings.find((item) => item.calendarId === row.calendar_id)
  const secondaryMapping = row.calendar_id_2
    ? mappings.find((item) => item.calendarId === row.calendar_id_2)
    : null

  const primaryActive = channelStillActive(
    primaryMapping?.channelId ?? row.watch_channel_id,
    primaryMapping?.expiration ?? row.watch_expiration,
  )
  if (!row.calendar_id_2) return primaryActive

  const secondaryActive = channelStillActive(
    secondaryMapping?.channelId ?? row.watch_channel_id_2,
    secondaryMapping?.expiration ?? row.watch_expiration_2,
  )
  return primaryActive && secondaryActive
}

function isSyncStale(row: NonNullable<Awaited<ReturnType<typeof getGoogleCalendarSyncRow>>>) {
  if (!row.last_synced_at) return true
  const lastSyncedMs = Date.parse(row.last_synced_at)
  if (!Number.isFinite(lastSyncedMs)) return true
  return Date.now() - lastSyncedMs > STALE_SYNC_MS
}

/** Vercel Cron — Push 채널 갱신 + Google→센터 증분 동기화 (캘린더 페이지 없을 때도 동작) */
export async function runGoogleCalendarCronSync(): Promise<{
  ok: boolean
  skipped?: boolean
  reason?: string
  changed?: number
  error?: string
}> {
  if (!isGoogleCalendarConfigured()) {
    return { ok: true, skipped: true, reason: 'not_configured' }
  }

  const row = await getGoogleCalendarSyncRow()
  if (!row?.refresh_token || !row.calendar_id || !row.sync_enabled) {
    return { ok: true, skipped: true, reason: 'not_connected' }
  }

  if (isGoogleCalendarSyncInProgress(row)) {
    return { ok: true, skipped: true, reason: 'sync_in_progress' }
  }

  try {
    await ensureGoogleCalendarWatch()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[google-calendar] cron watch renew failed:', message)
    return { ok: false, error: message }
  }

  const stale = isSyncStale(row)
  const watchWasInactive = !(await isWatchActive(row))

  try {
    const result = await syncGoogleCalendarLessons({
      reason: 'cron',
      skipDedupe: true,
      lightweight: !stale && !watchWasInactive,
    })
    const changed = countGoogleSyncChanges(result)

    try {
      const pushed = await pushPendingGoogleLessons(40)
      if (pushed > 0) {
        console.info('[google-calendar] cron retried pending pushes', { pushed })
      }
    } catch (pushError) {
      console.warn(
        '[google-calendar] cron pending push retry failed:',
        pushError instanceof Error ? pushError.message : pushError,
      )
    }

    return { ok: true, changed }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[google-calendar] cron sync failed:', message)
    return { ok: false, error: message }
  }
}

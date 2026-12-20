import 'server-only'

import { getGarminConnectionByGarminUserId, isMissingGarminTable } from '@/lib/garmin/connections'
import { createServiceRoleClient } from '@/lib/supabase/admin'

export const GARMIN_WELLNESS_ACTIVITY_TYPE = 'WELLNESS_DAILY'

type WellnessPatch = {
  memberId: string
  metricDate: string
  vo2max?: number | null
  sleepSeconds?: number | null
  sleepScore?: number | null
  restingHr?: number | null
  bodyBattery?: number | null
  stress?: number | null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

function dateKey(value: unknown): string | null {
  const raw = String(value ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null
}

function positiveNumber(value: unknown): number | null {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function missingWellnessSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return (
    isMissingGarminTable(error) ||
    error.code === 'PGRST205' ||
    /garmin_wellness_daily|body_battery|stress/i.test(error.message ?? '')
  )
}

async function memberIdForGarminUser(userId: unknown): Promise<string | null> {
  const id = String(userId ?? '').trim()
  if (!id) return null
  const connection = await getGarminConnectionByGarminUserId(id)
  return connection?.member_id ?? null
}

async function upsertWellnessFallback(patch: WellnessPatch): Promise<void> {
  const db = createServiceRoleClient()
  const summaryId = `wellness:${patch.memberId}:${patch.metricDate}`
  const { data: existing } = await db
    .from('garmin_activities')
    .select('raw_payload')
    .eq('summary_id', summaryId)
    .maybeSingle()
  const previous = asRecord(existing?.raw_payload) ?? {}
  const rawPayload = {
    kind: 'wellness',
    metricDate: patch.metricDate,
    vo2max: patch.vo2max ?? previous.vo2max ?? null,
    sleepSeconds: patch.sleepSeconds ?? previous.sleepSeconds ?? null,
    sleepScore: patch.sleepScore ?? previous.sleepScore ?? null,
    restingHr: patch.restingHr ?? previous.restingHr ?? null,
    bodyBattery: patch.bodyBattery ?? previous.bodyBattery ?? null,
    stress: patch.stress ?? previous.stress ?? null,
  }
  const { error } = await db.from('garmin_activities').upsert(
    {
      member_id: patch.memberId,
      garmin_user_id: 'wellness',
      summary_id: summaryId,
      activity_id: null,
      activity_type: GARMIN_WELLNESS_ACTIVITY_TYPE,
      activity_name: 'Garmin Wellness',
      start_time_utc: `${patch.metricDate}T12:00:00+09:00`,
      duration_seconds: null,
      distance_meters: null,
      avg_pace_min_per_km: null,
      avg_hr: null,
      calories: null,
      device_name: null,
      raw_payload: rawPayload,
    },
    { onConflict: 'summary_id' },
  )
  if (error && !isMissingGarminTable(error)) {
    console.error('[garmin] wellness fallback upsert failed', error.message)
  }
}

async function upsertWellness(patch: WellnessPatch): Promise<void> {
  const db = createServiceRoleClient()
  const selected = await db
    .from('garmin_wellness_daily')
    .select('vo2max, sleep_seconds, sleep_score, resting_hr, body_battery, stress')
    .eq('member_id', patch.memberId)
    .eq('metric_date', patch.metricDate)
    .maybeSingle()

  let existing = selected.data as Record<string, unknown> | null
  let readError = selected.error
  if (readError && /body_battery|stress/i.test(readError.message ?? '')) {
    const fallback = await db
      .from('garmin_wellness_daily')
      .select('vo2max, sleep_seconds, sleep_score, resting_hr')
      .eq('member_id', patch.memberId)
      .eq('metric_date', patch.metricDate)
      .maybeSingle()
    existing = fallback.data as Record<string, unknown> | null
    readError = fallback.error
  }

  if (readError) {
    if (missingWellnessSchema(readError)) {
      await upsertWellnessFallback(patch)
      return
    }
    console.error('[garmin] wellness read failed', readError.message)
    return
  }

  const row = {
    member_id: patch.memberId,
    metric_date: patch.metricDate,
    vo2max: patch.vo2max ?? existing?.vo2max ?? null,
    sleep_seconds: patch.sleepSeconds ?? existing?.sleep_seconds ?? null,
    sleep_score: patch.sleepScore ?? existing?.sleep_score ?? null,
    resting_hr: patch.restingHr ?? existing?.resting_hr ?? null,
    body_battery: patch.bodyBattery ?? existing?.body_battery ?? null,
    stress: patch.stress ?? existing?.stress ?? null,
    updated_at: new Date().toISOString(),
  }

  let { error } = await db.from('garmin_wellness_daily').upsert(row, {
    onConflict: 'member_id,metric_date',
  })
  if (error && /body_battery|stress/i.test(error.message ?? '')) {
    const { body_battery: _bodyBattery, stress: _stress, ...legacyRow } = row
    const retry = await db.from('garmin_wellness_daily').upsert(legacyRow, {
      onConflict: 'member_id,metric_date',
    })
    error = retry.error
  }
  if (error && missingWellnessSchema(error)) {
    await upsertWellnessFallback(patch)
    return
  }
  if (error) console.error('[garmin] wellness upsert failed', error.message)
}

export async function storeGarminWellnessFromWebhook(body: Record<string, unknown>): Promise<void> {
  const sleeps = Array.isArray(body.sleeps) ? body.sleeps : []
  for (const item of sleeps) {
    const row = asRecord(item)
    if (!row) continue
    const memberId = await memberIdForGarminUser(row.userId)
    const metricDate = dateKey(row.calendarDate)
    if (!memberId || !metricDate) continue
    const scores = asRecord(row.sleepScores) ?? asRecord(row.overallSleepScore)
    await upsertWellness({
      memberId,
      metricDate,
      sleepSeconds: positiveNumber(row.durationInSeconds),
      sleepScore:
        positiveNumber(row.overallSleepScore) ??
        positiveNumber(scores?.overallScore) ??
        positiveNumber(scores?.value),
    })
  }

  const dailies = Array.isArray(body.dailies) ? body.dailies : []
  for (const item of dailies) {
    const row = asRecord(item)
    if (!row) continue
    const memberId = await memberIdForGarminUser(row.userId)
    const metricDate = dateKey(row.calendarDate)
    if (!memberId || !metricDate) continue
    await upsertWellness({
      memberId,
      metricDate,
      restingHr: positiveNumber(row.restingHeartRateInBeatsPerMinute),
      vo2max: positiveNumber(row.vo2Max) ?? positiveNumber(row.vO2Max),
      bodyBattery:
        positiveNumber(row.bodyBatteryMostRecentValue) ??
        positiveNumber(row.bodyBatteryHighestValue) ??
        positiveNumber(row.bodyBatteryChargedValue) ??
        positiveNumber(row.bodyBattery),
      stress:
        positiveNumber(row.averageStressLevel) ??
        positiveNumber(row.stress) ??
        positiveNumber(row.maxStressLevel),
    })
  }

  const metrics = [
    ...(Array.isArray(body.userMetrics) ? body.userMetrics : []),
    ...(Array.isArray(body.metrics) ? body.metrics : []),
  ]
  for (const item of metrics) {
    const row = asRecord(item)
    if (!row) continue
    const memberId = await memberIdForGarminUser(row.userId)
    const metricDate = dateKey(row.calendarDate)
    if (!memberId || !metricDate) continue
    await upsertWellness({
      memberId,
      metricDate,
      vo2max: positiveNumber(row.vo2Max) ?? positiveNumber(row.vo2MaxValue) ?? positiveNumber(row.vO2Max),
    })
  }
}

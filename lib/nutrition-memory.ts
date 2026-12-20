import 'server-only'

import { kstDateDaysAgo, kstTodayKey } from '@/lib/nutrition-chat'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { isGarminRunningActivity } from '@/lib/garmin/activity-parse'
import { GARMIN_WELLNESS_ACTIVITY_TYPE } from '@/lib/garmin/wellness'

export type NutritionLogItem = {
  id: string
  logDate: string
  mealName: string
  kcal: number
  carbG: number
  proteinG: number
  fatG: number
  source: string
}

export type NutritionTodayRun = {
  distanceKm: number
  durationMinutes: number | null
  durationLabel: string | null
  paceLabel: string | null
  trainingType: string
  avgHeartRate: number | null
  maxHeartRate: number | null
  calories: number | null
  metabolism: string
  weekDistanceKm: number
  consecutiveTrainingDays: number
  highIntensityCount: number
  vo2max: number | null
  sleepHours: number | null
  sleepScore: number | null
  restingHr: number | null
  bodyBattery: number | null
  stress: number | null
  conditionMemo: string | null
  recoveryCarbG: number | null
  recoveryProteinG: number | null
}

export function emptyNutritionTodayRun(): NutritionTodayRun {
  return {
    distanceKm: 0,
    durationMinutes: null,
    durationLabel: null,
    paceLabel: null,
    trainingType: '휴식',
    avgHeartRate: null,
    maxHeartRate: null,
    calories: null,
    metabolism: '해당 없음',
    weekDistanceKm: 0,
    consecutiveTrainingDays: 0,
    highIntensityCount: 0,
    vo2max: null,
    sleepHours: null,
    sleepScore: null,
    restingHr: null,
    bodyBattery: null,
    stress: null,
    conditionMemo: null,
    recoveryCarbG: null,
    recoveryProteinG: null,
  }
}

type LogRow = Record<string, unknown>

function isMissingNutritionSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST204') return true
  const message = (error.message ?? '').toLowerCase()
  return (
    message.includes('member_nutrition_logs') ||
    message.includes('log_date') ||
    message.includes('meal_name') ||
    message.includes('carb_g') ||
    message.includes('fat_g') ||
    message.includes('source')
  )
}

function isStaffRole(role: string | undefined): boolean {
  return role === 'admin' || role === 'instructor' || role === 'coach'
}

function roundMacro(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return Math.round(parsed * 10) / 10
}

function mapLogRow(row: LogRow): NutritionLogItem | null {
  const id = String(row.id ?? '').trim()
  const logDate = String(row.log_date ?? row.eaten_date ?? '').slice(0, 10)
  const mealName = String(row.meal_name ?? row.food_summary ?? '').trim()
  if (!id || !mealName || !/^\d{4}-\d{2}-\d{2}$/.test(logDate)) return null
  return {
    id,
    logDate,
    mealName: mealName.slice(0, 120),
    kcal: Math.round(roundMacro(row.kcal)),
    carbG: roundMacro(row.carb_g ?? row.carbs_g),
    proteinG: roundMacro(row.protein_g),
    fatG: roundMacro(row.fat_g),
    source: String(row.source ?? 'ai_chat'),
  }
}

export async function resolveNutritionMemberId(
  requestedMemberId?: string | null,
): Promise<string | null> {
  const requested = requestedMemberId?.trim() || null
  const own = (await getMemberForCurrentUser()) ?? (await getRunningPortalMemberForCurrentUser().catch(() => null))
  if (own?.id && (!requested || requested === own.id)) return own.id

  if (!requested) return own?.id ?? null

  const profile = await getDashboardProfile()
  if (!isStaffRole(profile?.role)) return own?.id ?? null

  try {
    const admin = createServiceRoleClient()
    const { data } = await admin.from('members').select('id').eq('id', requested).maybeSingle()
    return data?.id ? String(data.id) : own?.id ?? null
  } catch {
    return own?.id ?? null
  }
}

async function selectNutritionLogs(
  memberId: string,
  fromDate: string,
): Promise<{ ready: boolean; rows: NutritionLogItem[] }> {
  try {
    const admin = createServiceRoleClient()
    const modern = await admin
      .from('member_nutrition_logs')
      .select('id, log_date, meal_name, eaten_date, food_summary, kcal, carb_g, carbs_g, protein_g, fat_g, source, created_at')
      .eq('member_id', memberId)
      .order('created_at', { ascending: true })

    let rows: LogRow[] | null = (modern.data as LogRow[] | null) ?? null
    if (modern.error) {
      if (!isMissingNutritionSchema(modern.error) && modern.error.code !== '42703') {
        console.error('selectNutritionLogs', modern.error)
        return { ready: false, rows: [] }
      }
      const legacy = await admin
        .from('member_nutrition_logs')
        .select('id, eaten_date, food_summary, kcal, carbs_g, protein_g, created_at')
        .eq('member_id', memberId)
        .gte('eaten_date', fromDate)
        .order('created_at', { ascending: true })
      if (legacy.error) {
        if (isMissingNutritionSchema(legacy.error)) return { ready: false, rows: [] }
        console.error('selectNutritionLogs.legacy', legacy.error)
        return { ready: false, rows: [] }
      }
      rows = (legacy.data as LogRow[] | null) ?? []
    }

    const mapped = (rows ?? [])
      .map(mapLogRow)
      .filter((row): row is NutritionLogItem => row != null && row.logDate >= fromDate)
    return { ready: true, rows: mapped }
  } catch (error) {
    console.error('selectNutritionLogs', error)
    return { ready: false, rows: [] }
  }
}

export async function loadMemberNutritionLogs(
  memberId: string,
  fromDate = kstDateDaysAgo(2),
): Promise<{ ready: boolean; logs: NutritionLogItem[] }> {
  const loaded = await selectNutritionLogs(memberId, fromDate)
  return { ready: loaded.ready, logs: loaded.rows }
}

export async function insertMemberNutritionLogs(
  memberId: string,
  items: Array<{
    mealName: string
    kcal: number
    carbG: number
    proteinG: number
    fatG: number
  }>,
): Promise<{ items: NutritionLogItem[]; error?: string }> {
  if (items.length === 0) return { items: [] }
  const today = kstTodayKey()
  const admin = createServiceRoleClient()
  const inserted: NutritionLogItem[] = []
  let lastError = ''

  for (const item of items) {
    const mealName = item.mealName.trim().slice(0, 120)
    if (!mealName) continue
    const modern = {
      member_id: memberId,
      log_date: today,
      meal_name: mealName,
      eaten_date: today,
      food_summary: mealName,
      kcal: Math.round(item.kcal),
      carb_g: item.carbG,
      carbs_g: item.carbG,
      protein_g: item.proteinG,
      fat_g: item.fatG,
      source: 'ai_chat',
    }
    const modernInsert = await admin.from('member_nutrition_logs').insert(modern).select('id').maybeSingle()
    if (!modernInsert.error && modernInsert.data?.id) {
      inserted.push({
        id: String(modernInsert.data.id),
        logDate: today,
        mealName,
        kcal: modern.kcal,
        carbG: item.carbG,
        proteinG: item.proteinG,
        fatG: item.fatG,
        source: 'ai_chat',
      })
      continue
    }
    if (modernInsert.error && !isMissingNutritionSchema(modernInsert.error) && modernInsert.error.code !== '42703') {
      console.error('insertMemberNutritionLogs', modernInsert.error)
      lastError = modernInsert.error.message || '식단 기록을 저장하지 못했습니다.'
      continue
    }

    const legacyInsert = await admin
      .from('member_nutrition_logs')
      .insert({
        member_id: memberId,
        eaten_date: today,
        food_summary: mealName,
        carbs_g: item.carbG,
        protein_g: item.proteinG,
        kcal: Math.round(item.kcal),
      })
      .select('id')
      .maybeSingle()
    if (legacyInsert.error) {
      console.error('insertMemberNutritionLogs.legacy', legacyInsert.error)
      lastError = legacyInsert.error.message || '식단 기록을 저장하지 못했습니다.'
      continue
    }
    if (legacyInsert.data?.id) {
      inserted.push({
        id: String(legacyInsert.data.id),
        logDate: today,
        mealName,
        kcal: Math.round(item.kcal),
        carbG: item.carbG,
        proteinG: item.proteinG,
        fatG: item.fatG,
        source: 'ai_chat',
      })
    }
  }

  if (inserted.length === 0 && lastError) return { items: [], error: lastError }
  return { items: inserted, error: inserted.length < items.length ? lastError || undefined : undefined }
}

function isMissingCompactColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204' || error.code === 'PGRST205') return true
  const message = (error.message ?? '').toLowerCase()
  return (
    message.includes('diet_coach_compact_mode') ||
    message.includes('schema cache') ||
    message.includes('could not find')
  )
}

export async function loadDietCoachCompactMode(
  memberId: string,
): Promise<{ compactMode: boolean; missingColumn?: boolean; error?: string }> {
  try {
    const admin = createServiceRoleClient()
    const { data, error } = await admin
      .from('members')
      .select('diet_coach_compact_mode')
      .eq('id', memberId)
      .maybeSingle()
    if (error) {
      // 컬럼이 아직 없거나 스키마 캐시가 갱신되지 않았으면 오류 없이 기기(localStorage) 값으로 동작한다.
      if (isMissingCompactColumnError(error)) return { compactMode: false, missingColumn: true }
      return { compactMode: false, error: error.message }
    }
    return { compactMode: Boolean(data?.diet_coach_compact_mode) }
  } catch (error) {
    return {
      compactMode: false,
      error: error instanceof Error ? error.message : '간략히 보기 설정을 불러오지 못했습니다.',
    }
  }
}

export async function saveDietCoachCompactMode(
  memberId: string,
  compactMode: boolean,
): Promise<{ error?: string }> {
  try {
    const admin = createServiceRoleClient()
    const { error } = await admin
      .from('members')
      .update({ diet_coach_compact_mode: compactMode })
      .eq('id', memberId)
    if (error) {
      if (isMissingCompactColumnError(error)) return {}
      return { error: error.message }
    }
    return {}
  } catch (error) {
    return { error: error instanceof Error ? error.message : '간략히 보기 설정을 저장하지 못했습니다.' }
  }
}

export async function updateMemberNutritionLog(
  memberId: string,
  logId: string,
  item: {
    mealName: string
    kcal: number
    carbG: number
    proteinG: number
    fatG: number
  },
): Promise<boolean> {
  const mealName = item.mealName.trim().slice(0, 120)
  if (!mealName || !logId) return false
  const kcal = Math.round(item.kcal)
  try {
    const admin = createServiceRoleClient()
    const modern = await admin
      .from('member_nutrition_logs')
      .update({
        meal_name: mealName,
        food_summary: mealName,
        kcal,
        carb_g: item.carbG,
        carbs_g: item.carbG,
        protein_g: item.proteinG,
        fat_g: item.fatG,
      })
      .eq('id', logId)
      .eq('member_id', memberId)
      .select('id')
      .maybeSingle()
    if (!modern.error && modern.data?.id) return true
    if (modern.error && !isMissingNutritionSchema(modern.error) && modern.error.code !== '42703') {
      console.error('updateMemberNutritionLog', modern.error)
      return false
    }

    const legacy = await admin
      .from('member_nutrition_logs')
      .update({
        food_summary: mealName,
        kcal,
        carbs_g: item.carbG,
        protein_g: item.proteinG,
      })
      .eq('id', logId)
      .eq('member_id', memberId)
      .select('id')
      .maybeSingle()
    if (!legacy.error && legacy.data?.id) return true
    if (legacy.error) console.error('updateMemberNutritionLog.legacy', legacy.error)
    return false
  } catch (error) {
    console.error('updateMemberNutritionLog', error)
    return false
  }
}

export async function deleteMemberNutritionLog(
  memberId: string,
  logId: string,
): Promise<boolean> {
  try {
    const admin = createServiceRoleClient()
    const { error } = await admin
      .from('member_nutrition_logs')
      .delete()
      .eq('id', logId)
      .eq('member_id', memberId)
    if (error) {
      if (!isMissingNutritionSchema(error)) console.error('deleteMemberNutritionLog', error)
      return false
    }
    return true
  } catch (error) {
    console.error('deleteMemberNutritionLog', error)
    return false
  }
}

function kstDayBounds(dateKey: string): { start: string; end: string } {
  return {
    start: `${dateKey}T00:00:00+09:00`,
    end: `${dateKey}T23:59:59.999+09:00`,
  }
}

function classifyTrainingType(input: {
  distanceKm: number
  labels: string[]
  avgHeartRate: number | null
}): string {
  if (input.distanceKm <= 0) return '휴식'
  const text = input.labels.join(' ').toLowerCase()
  if (/interval|인터벌|track|트랙/.test(text)) return '인터벌'
  if (/treadmill|트레드밀|indoor|indoor_running|virtual_run/.test(text)) return '트레드밀'
  if (/trail|트레일/.test(text)) return '트레일'
  if (input.distanceKm >= 10 || /long|장거리|lsd/.test(text)) return '장거리'
  if ((input.avgHeartRate ?? 0) >= 165) return '인터벌'
  return '이지런'
}

export function classifyEnergyMetabolism(input: {
  trainingType: string
  avgHeartRate: number | null
  maxHeartRate: number | null
}): string {
  if (input.trainingType === '휴식') return '해당 없음'
  const highHeart = (input.avgHeartRate ?? 0) >= 160 || (input.maxHeartRate ?? 0) >= 175
  if (input.trainingType === '인터벌' || highHeart) return '글리코겐 소모 위주'
  return '지방 연소 위주'
}

function durationMinutesFromLabel(value: string | null | undefined): number | null {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  const parts = raw.split(':').map((part) => Number(part))
  if (parts.some((part) => !Number.isFinite(part))) return null
  if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / 60
  if (parts.length === 2) return parts[0] + parts[1] / 60
  return null
}

function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const utc = Date.UTC(year, month - 1, day) + days * 24 * 60 * 60 * 1000
  return new Date(utc).toISOString().slice(0, 10)
}

function isHighIntensitySession(input: {
  label: string
  avgHeartRate: number | null
  maxHeartRate: number | null
}): boolean {
  return (
    /interval|인터벌|track|트랙/.test(input.label.toLowerCase()) ||
    (input.avgHeartRate ?? 0) >= 165 ||
    (input.maxHeartRate ?? 0) >= 175
  )
}

function sleepHoursLabel(value: string | null | undefined): number | null {
  if (value === 'under_6') return 5.5
  if (value === '6_7') return 6.5
  if (value === '7_8') return 7.5
  if (value === 'over_8') return 8.5
  return null
}

type WellnessDay = {
  metric_date: string
  vo2max: number | null
  sleep_seconds: number | null
  sleep_score: number | null
  resting_hr: number | null
  body_battery: number | null
  stress: number | null
}

function linkedGarminIds(row: { image_hash?: unknown; notes?: unknown; external_activity_id?: unknown }): string[] {
  const hash = String(row.image_hash ?? '')
  const notes = String(row.notes ?? '')
  const external = String(row.external_activity_id ?? '')
  const ids: string[] = []
  if (hash.startsWith('garmin:')) ids.push(hash.slice(7))
  if (external) ids.push(external)
  const match = notes.match(/garmin:([^\s·]+)/)
  if (match?.[1]) ids.push(match[1])
  return ids
}

async function loadWellnessDays(
  admin: ReturnType<typeof createServiceRoleClient>,
  memberId: string,
): Promise<WellnessDay[]> {
  const selected = await admin
    .from('garmin_wellness_daily')
    .select('metric_date, vo2max, sleep_seconds, sleep_score, resting_hr, body_battery, stress')
    .eq('member_id', memberId)
    .gte('metric_date', kstDateDaysAgo(14))
    .order('metric_date', { ascending: false })
  if (!selected.error) {
    return (selected.data ?? []).map((row) => ({
      metric_date: String(row.metric_date).slice(0, 10),
      vo2max: Number(row.vo2max) || null,
      sleep_seconds: Number(row.sleep_seconds) || null,
      sleep_score: Number(row.sleep_score) || null,
      resting_hr: Number(row.resting_hr) || null,
      body_battery: Number(row.body_battery) || null,
      stress: Number(row.stress) || null,
    }))
  }

  if (/body_battery|stress/i.test(selected.error.message ?? '')) {
    const legacy = await admin
      .from('garmin_wellness_daily')
      .select('metric_date, vo2max, sleep_seconds, sleep_score, resting_hr')
      .eq('member_id', memberId)
      .gte('metric_date', kstDateDaysAgo(14))
      .order('metric_date', { ascending: false })
    if (!legacy.error) {
      return (legacy.data ?? []).map((row) => ({
        metric_date: String(row.metric_date).slice(0, 10),
        vo2max: Number(row.vo2max) || null,
        sleep_seconds: Number(row.sleep_seconds) || null,
        sleep_score: Number(row.sleep_score) || null,
        resting_hr: Number(row.resting_hr) || null,
        body_battery: null,
        stress: null,
      }))
    }
  }

  const fallback = await admin
    .from('garmin_activities')
    .select('start_time_utc, raw_payload')
    .eq('member_id', memberId)
    .eq('activity_type', GARMIN_WELLNESS_ACTIVITY_TYPE)
    .gte('start_time_utc', `${kstDateDaysAgo(14)}T00:00:00+09:00`)
    .order('start_time_utc', { ascending: false })
  if (fallback.error) return []
  return (fallback.data ?? []).map((row) => {
    const raw = (row.raw_payload ?? {}) as Record<string, unknown>
    return {
      metric_date: String(raw.metricDate ?? row.start_time_utc ?? '').slice(0, 10),
      vo2max: Number(raw.vo2max) || null,
      sleep_seconds: Number(raw.sleepSeconds) || null,
      sleep_score: Number(raw.sleepScore) || null,
      resting_hr: Number(raw.restingHr) || null,
      body_battery: Number(raw.bodyBattery) || null,
      stress: Number(raw.stress) || null,
    }
  })
}

export async function loadTodayRunSummary(memberId: string): Promise<NutritionTodayRun> {
  const empty = emptyNutritionTodayRun()
  const today = kstTodayKey()
  const yesterday = kstDateDaysAgo(1)
  const weekStart = kstDateDaysAgo(6)
  try {
    const admin = createServiceRoleClient()
    const todayBounds = kstDayBounds(today)
    const weekBounds = { start: `${weekStart}T00:00:00+09:00`, end: todayBounds.end }
    const [mileage, garmin, weekMileage, weekGarmin, wellnessRows, body, profile] = await Promise.all([
      admin
        .from('running_league_mileage_logs')
        .select(
          'distance_km, duration, pace, heart_rate, calories, notes, source_app, extraction_raw_json, image_hash, external_activity_id, logged_at',
        )
        .eq('member_id', memberId)
        .eq('logged_at', today),
      admin
        .from('garmin_activities')
        .select(
          'summary_id, activity_type, activity_name, distance_meters, duration_seconds, avg_pace_min_per_km, avg_hr, calories, raw_payload, start_time_utc',
        )
        .eq('member_id', memberId)
        .gte('start_time_utc', todayBounds.start)
        .lte('start_time_utc', todayBounds.end),
      admin
        .from('running_league_mileage_logs')
        .select('distance_km, duration, heart_rate, notes, source_app, extraction_raw_json, image_hash, external_activity_id, logged_at')
        .eq('member_id', memberId)
        .gte('logged_at', weekStart)
        .lte('logged_at', today),
      admin
        .from('garmin_activities')
        .select(
          'summary_id, activity_type, activity_name, distance_meters, duration_seconds, avg_hr, raw_payload, start_time_utc',
        )
        .eq('member_id', memberId)
        .gte('start_time_utc', weekBounds.start)
        .lte('start_time_utc', weekBounds.end),
      loadWellnessDays(admin, memberId),
      admin
        .from('member_body_records')
        .select('recorded_at, sleep_hours, condition, fatigue, note')
        .eq('member_id', memberId)
        .gte('recorded_at', yesterday)
        .lte('recorded_at', today)
        .order('recorded_at', { ascending: false }),
      admin.from('ac_member_profiles').select('vo2max').eq('member_id', memberId).maybeSingle(),
    ])

    const logs = mileage.error ? [] : (mileage.data ?? [])
    const garminToday = (garmin.error ? [] : (garmin.data ?? [])).filter((row) =>
      isGarminRunningActivity(String(row.activity_type ?? ''), String(row.activity_name ?? '')),
    )
    const garminBySummary = new Map(garminToday.map((row) => [String(row.summary_id ?? ''), row]))
    const linked = new Set(logs.flatMap((row) => linkedGarminIds(row)))
    const garminRows = garminToday.filter((row) => {
      return !linked.has(String(row.summary_id ?? '')) && (Number(row.distance_meters) || 0) > 0
    })

    const sessions = [
      ...logs.map((row) => {
        const raw = (row.extraction_raw_json ?? {}) as Record<string, unknown>
        const linkedGarmin = linkedGarminIds(row)
          .map((id) => garminBySummary.get(id))
          .find(Boolean)
        const garminRaw = (linkedGarmin?.raw_payload ?? {}) as Record<string, unknown>
        return {
          distanceKm: Number(row.distance_km) || 0,
          duration: String(row.duration ?? '').trim(),
          pace: String(row.pace ?? '').trim(),
          heartRate: Number(row.heart_rate) || Number(linkedGarmin?.avg_hr) || null,
          maxHeartRate:
            Number(raw.max_heart_rate) || Number(garminRaw.maxHeartRateInBeatsPerMinute) || null,
          calories: Number(row.calories) || Number(linkedGarmin?.calories) || null,
          label: `${row.notes ?? ''} ${row.source_app ?? ''} ${raw.activity_type ?? ''} ${raw.activity_name ?? ''} ${linkedGarmin?.activity_type ?? ''}`,
          offlineAttendance: String(row.notes ?? '').trim() === 'offline-class-attendance',
        }
      }),
      ...garminRows.map((row) => {
        const raw = (row.raw_payload ?? {}) as Record<string, unknown>
        const pace = Number(row.avg_pace_min_per_km)
        const paceMinutes = Number.isFinite(pace) && pace > 0 ? Math.floor(pace) : null
        const paceSeconds = paceMinutes != null ? Math.round((pace - Math.floor(pace)) * 60) : null
        const durationSeconds = Number(row.duration_seconds) || 0
        return {
          distanceKm: Math.round(((Number(row.distance_meters) || 0) / 1000) * 100) / 100,
          duration:
            durationSeconds > 0
              ? `${Math.floor(durationSeconds / 60)}:${String(durationSeconds % 60).padStart(2, '0')}`
              : '',
          pace:
            paceMinutes != null && paceSeconds != null
              ? `${paceMinutes}:${String(paceSeconds).padStart(2, '0')}`
              : '',
          heartRate: Number(row.avg_hr) || null,
          maxHeartRate: Number(raw.maxHeartRateInBeatsPerMinute) || null,
          calories: Number(row.calories) || null,
          label: `${row.activity_type ?? ''} ${row.activity_name ?? ''}`,
          offlineAttendance: false,
        }
      }),
    ].filter((row) => row.distanceKm > 0 && !row.offlineAttendance)

    const distanceKm = Math.round(sessions.reduce((sum, row) => sum + row.distanceKm, 0) * 100) / 100
    const heartRates = sessions.map((row) => row.heartRate).filter((value): value is number => value != null && value > 0)
    const maxHeartRates = sessions
      .map((row) => row.maxHeartRate)
      .filter((value): value is number => value != null && value > 0)
    const calories = sessions.reduce((sum, row) => sum + (row.calories ?? 0), 0)
    const avgHeartRate = heartRates.length
      ? Math.round(heartRates.reduce((sum, value) => sum + value, 0) / heartRates.length)
      : null
    const maxHeartRate = maxHeartRates.length ? Math.max(...maxHeartRates) : null
    const durationMinutesRaw = sessions.reduce((sum, row) => sum + (durationMinutesFromLabel(row.duration) ?? 0), 0)
    const durationMinutes = durationMinutesRaw > 0 ? Math.round(durationMinutesRaw) : null
    const trainingType = classifyTrainingType({
      distanceKm,
      labels: sessions.map((row) => row.label),
      avgHeartRate,
    })

    const weekLogs = weekMileage.error ? [] : (weekMileage.data ?? [])
    const weekLinked = new Set(weekLogs.flatMap((row) => linkedGarminIds(row)))
    const weekSessions = [
      ...weekLogs.map((row) => {
        const raw = (row.extraction_raw_json ?? {}) as Record<string, unknown>
        return {
          date: String(row.logged_at ?? '').slice(0, 10),
          distanceKm: Number(row.distance_km) || 0,
          avgHeartRate: Number(row.heart_rate) || null,
          maxHeartRate: Number(raw.max_heart_rate) || null,
          label: `${row.notes ?? ''} ${row.source_app ?? ''} ${raw.activity_type ?? ''}`,
          offlineAttendance: String(row.notes ?? '').trim() === 'offline-class-attendance',
        }
      }),
      ...(weekGarmin.error ? [] : (weekGarmin.data ?? []))
        .filter((row) => {
          const loggedAt = row.start_time_utc
            ? new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Seoul',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
              }).format(new Date(row.start_time_utc))
            : ''
          return (
            loggedAt >= weekStart &&
            loggedAt <= today &&
            !weekLinked.has(String(row.summary_id ?? '')) &&
            (Number(row.distance_meters) || 0) > 0 &&
            isGarminRunningActivity(String(row.activity_type ?? ''), String(row.activity_name ?? ''))
          )
        })
        .map((row) => {
          const raw = (row.raw_payload ?? {}) as Record<string, unknown>
          const loggedAt = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Seoul',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(String(row.start_time_utc)))
          return {
            date: loggedAt,
            distanceKm: Math.round(((Number(row.distance_meters) || 0) / 1000) * 100) / 100,
            avgHeartRate: Number(row.avg_hr) || null,
            maxHeartRate: Number(raw.maxHeartRateInBeatsPerMinute) || null,
            label: `${row.activity_type ?? ''} ${row.activity_name ?? ''}`,
            offlineAttendance: false,
          }
        }),
    ].filter((row) => row.distanceKm > 0 && !row.offlineAttendance)

    const weekDistanceKm = Math.round(weekSessions.reduce((sum, row) => sum + row.distanceKm, 0) * 100) / 100
    const trainedDates = new Set(weekSessions.map((row) => row.date))
    let consecutiveTrainingDays = 0
    let cursor = trainedDates.has(today) ? today : yesterday
    while (trainedDates.has(cursor)) {
      consecutiveTrainingDays += 1
      cursor = shiftDateKey(cursor, -1)
      if (consecutiveTrainingDays > 7) break
    }
    const highIntensityCount = weekSessions.filter((row) =>
      isHighIntensitySession({
        label: row.label,
        avgHeartRate: row.avgHeartRate,
        maxHeartRate: row.maxHeartRate,
      }),
    ).length

    const yesterdayWellness = wellnessRows.find((row) => row.metric_date === yesterday)
    const latestVo2 = wellnessRows.find((row) => (row.vo2max ?? 0) > 0)
    const latestRhr = wellnessRows.find((row) => (row.resting_hr ?? 0) > 0)
    const latestBattery = wellnessRows.find((row) => (row.body_battery ?? 0) > 0)
    const latestStress = wellnessRows.find((row) => (row.stress ?? 0) > 0)
    const bodyRows = body.error ? [] : (body.data ?? [])
    const todayBody = bodyRows.find((row) => String(row.recorded_at).slice(0, 10) === today)
    const yesterdayBody = bodyRows.find((row) => String(row.recorded_at).slice(0, 10) === yesterday)
    const memoParts = [
      todayBody?.condition ? `컨디션 ${todayBody.condition}` : null,
      todayBody?.fatigue ? `피로 ${todayBody.fatigue}` : null,
      todayBody?.note ? String(todayBody.note).trim() : null,
    ].filter(Boolean)

    return {
      distanceKm,
      durationMinutes,
      durationLabel: sessions.map((row) => row.duration).filter(Boolean).join(', ') || null,
      paceLabel: sessions.map((row) => row.pace).filter(Boolean).join(', ') || null,
      trainingType,
      avgHeartRate,
      maxHeartRate,
      calories: calories > 0 ? Math.round(calories) : null,
      metabolism: classifyEnergyMetabolism({ trainingType, avgHeartRate, maxHeartRate }),
      weekDistanceKm,
      consecutiveTrainingDays,
      highIntensityCount,
      vo2max: latestVo2?.vo2max || Number(profile.data?.vo2max) || null,
      sleepHours:
        yesterdayWellness?.sleep_seconds != null
          ? Math.round((yesterdayWellness.sleep_seconds / 3600) * 10) / 10
          : sleepHoursLabel(yesterdayBody?.sleep_hours ?? todayBody?.sleep_hours),
      sleepScore: yesterdayWellness?.sleep_score ?? null,
      restingHr: latestRhr?.resting_hr ?? null,
      bodyBattery: latestBattery?.body_battery ?? null,
      stress: latestStress?.stress ?? null,
      conditionMemo: memoParts.length > 0 ? memoParts.join(' · ') : null,
      recoveryCarbG: null,
      recoveryProteinG: null,
    }
  } catch (error) {
    console.error('loadTodayRunSummary', error)
    return empty
  }
}

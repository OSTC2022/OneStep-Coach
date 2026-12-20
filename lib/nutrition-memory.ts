import 'server-only'

import { kstDateDaysAgo, kstTodayKey } from '@/lib/nutrition-chat'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { createServiceRoleClient } from '@/lib/supabase/admin'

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
  durationLabel: string | null
  paceLabel: string | null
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
): Promise<NutritionLogItem[]> {
  if (items.length === 0) return []
  const today = kstTodayKey()
  const admin = createServiceRoleClient()
  const inserted: NutritionLogItem[] = []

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
      if (!isMissingNutritionSchema(legacyInsert.error)) {
        console.error('insertMemberNutritionLogs.legacy', legacyInsert.error)
      }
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

  return inserted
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

export async function loadTodayRunSummary(memberId: string): Promise<NutritionTodayRun> {
  const empty = { distanceKm: 0, durationLabel: null, paceLabel: null }
  const today = kstTodayKey()
  try {
    const admin = createServiceRoleClient()
    const mileage = await admin
      .from('running_league_mileage_logs')
      .select('distance_km, duration, pace')
      .eq('member_id', memberId)
      .eq('logged_at', today)

    if (!mileage.error && (mileage.data?.length ?? 0) > 0) {
      const distanceKm = Math.round(
        (mileage.data ?? []).reduce((sum, row) => sum + (Number(row.distance_km) || 0), 0) * 100,
      ) / 100
      const durationLabel =
        (mileage.data ?? []).map((row) => String(row.duration ?? '').trim()).filter(Boolean).join(', ') || null
      const paceLabel =
        (mileage.data ?? []).map((row) => String(row.pace ?? '').trim()).filter(Boolean).join(', ') || null
      return { distanceKm, durationLabel, paceLabel }
    }

    const bounds = kstDayBounds(today)
    const garmin = await admin
      .from('garmin_activities')
      .select('distance_meters, duration_seconds, avg_pace_min_per_km')
      .eq('member_id', memberId)
      .gte('start_time_utc', bounds.start)
      .lte('start_time_utc', bounds.end)

    if (garmin.error || !garmin.data?.length) return empty

    const distanceKm =
      Math.round(
        garmin.data.reduce((sum, row) => sum + (Number(row.distance_meters) || 0), 0) / 10,
      ) / 100
    const durationSeconds = garmin.data.reduce((sum, row) => sum + (Number(row.duration_seconds) || 0), 0)
    const paceValues = garmin.data
      .map((row) => Number(row.avg_pace_min_per_km))
      .filter((value) => Number.isFinite(value) && value > 0)
    const pace = paceValues.length
      ? paceValues.reduce((sum, value) => sum + value, 0) / paceValues.length
      : null
    const paceMinutes = pace != null ? Math.floor(pace) : null
    const paceSeconds = pace != null ? Math.round((pace - Math.floor(pace)) * 60) : null

    return {
      distanceKm,
      durationLabel:
        durationSeconds > 0
          ? `${Math.floor(durationSeconds / 60)}:${String(durationSeconds % 60).padStart(2, '0')}`
          : null,
      paceLabel:
        paceMinutes != null && paceSeconds != null
          ? `${paceMinutes}:${String(paceSeconds).padStart(2, '0')}`
          : null,
    }
  } catch (error) {
    console.error('loadTodayRunSummary', error)
    return empty
  }
}

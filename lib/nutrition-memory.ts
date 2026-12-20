import 'server-only'

import {
  emptyNutritionMemory,
  kstDateDaysAgo,
  kstTodayKey,
  sanitizeNutritionMemory,
  type NutritionMemoryState,
  type NutritionMemoryUpdate,
} from '@/lib/nutrition-chat'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { createServiceRoleClient } from '@/lib/supabase/admin'

function isMissingNutritionMemorySchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST204') return true
  const message = error.message ?? ''
  return message.includes('member_nutrition_logs') || message.includes('member_nutrition_profiles')
}

function isStaffRole(role: string | undefined): boolean {
  return role === 'admin' || role === 'instructor' || role === 'coach'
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

export async function loadMemberNutritionMemory(
  memberId: string,
): Promise<{ ready: boolean; memory: NutritionMemoryState }> {
  try {
    const admin = createServiceRoleClient()
    const cutoff = kstDateDaysAgo(6)
    const [{ data: logs, error: logError }, { data: profile, error: profileError }] = await Promise.all([
      admin
        .from('member_nutrition_logs')
        .select('eaten_date, food_summary, carbs_g, protein_g, kcal')
        .eq('member_id', memberId)
        .gte('eaten_date', cutoff)
        .order('eaten_date', { ascending: true })
        .order('created_at', { ascending: true }),
      admin
        .from('member_nutrition_profiles')
        .select('eating_habits_summary')
        .eq('member_id', memberId)
        .maybeSingle(),
    ])

    if (logError || profileError) {
      if (isMissingNutritionMemorySchema(logError) || isMissingNutritionMemorySchema(profileError)) {
        return { ready: false, memory: emptyNutritionMemory() }
      }
      console.error('loadMemberNutritionMemory', logError ?? profileError)
      return { ready: false, memory: emptyNutritionMemory() }
    }

    return {
      ready: true,
      memory: sanitizeNutritionMemory({
        logs: logs ?? [],
        habits: profile?.eating_habits_summary ?? '',
      }),
    }
  } catch (error) {
    console.error('loadMemberNutritionMemory', error)
    return { ready: false, memory: emptyNutritionMemory() }
  }
}

export async function saveMemberNutritionMemory(
  memberId: string,
  update: NutritionMemoryUpdate | null,
): Promise<boolean> {
  if (!update || (!update.logged_food && !update.habits_update)) return true

  try {
    const admin = createServiceRoleClient()
    if (update.logged_food) {
      const { error } = await admin.from('member_nutrition_logs').insert({
        member_id: memberId,
        eaten_date: kstTodayKey(),
        food_summary: update.logged_food.food_summary,
        carbs_g: update.logged_food.carbs_g,
        protein_g: update.logged_food.protein_g,
        kcal: update.logged_food.kcal,
      })
      if (error) {
        if (isMissingNutritionMemorySchema(error)) return false
        console.error('saveMemberNutritionMemory.logs', error)
        return false
      }
    }

    if (update.habits_update) {
      const { error } = await admin.from('member_nutrition_profiles').upsert(
        {
          member_id: memberId,
          eating_habits_summary: update.habits_update,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'member_id' },
      )
      if (error) {
        if (isMissingNutritionMemorySchema(error)) return false
        console.error('saveMemberNutritionMemory.profile', error)
        return false
      }
    }

    return true
  } catch (error) {
    console.error('saveMemberNutritionMemory', error)
    return false
  }
}

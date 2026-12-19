'use server'

import { revalidatePath } from 'next/cache'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { getGarminConnectionByMemberId } from '@/lib/garmin/connections'
import { createServiceRoleClient } from '@/lib/supabase/admin'

export type RunningOnboardingStatus = {
  garminConnected: boolean
  shoeCount: number
  goalReady: boolean
  goalLabel: string | null
  canAct: boolean
}

async function resolveOwnMemberId(): Promise<string | null> {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

async function canViewOnboarding(memberId: string): Promise<{ ok: boolean; canAct: boolean }> {
  const ownId = await resolveOwnMemberId()
  if (ownId === memberId) return { ok: true, canAct: true }
  const profile = await getDashboardProfile()
  const staff =
    profile?.role === 'admin' || profile?.role === 'instructor' || profile?.role === 'coach'
  return { ok: staff, canAct: false }
}

export async function getRunningOnboardingStatus(
  memberId: string,
): Promise<RunningOnboardingStatus | null> {
  if (!memberId) return null
  const access = await canViewOnboarding(memberId)
  if (!access.ok) return null

  const db = createServiceRoleClient()
  const [garmin, shoes, member, participant, signup] = await Promise.all([
    getGarminConnectionByMemberId(memberId),
    db
      .from('member_shoes')
      .select('id', { count: 'exact', head: true })
      .eq('member_id', memberId),
    db.from('members').select('goal').eq('id', memberId).maybeSingle(),
    db
      .from('running_league_participants')
      .select('personal_goal, goal_type')
      .eq('member_id', memberId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from('center_marathon_event_signups')
      .select('id', { count: 'exact', head: true })
      .eq('member_id', memberId),
  ])

  const goal = String(member.data?.goal ?? '').trim()
  const personalGoal = String(participant.data?.personal_goal ?? '').trim()
  const goalType = String(participant.data?.goal_type ?? '').trim()
  const marathonSigned = (signup.count ?? 0) > 0
  const goalReady = Boolean(goal || personalGoal || goalType || marathonSigned)
  const goalLabel = goal || personalGoal || (marathonSigned ? '목표 대회 신청' : null)

  return {
    garminConnected: Boolean(garmin),
    shoeCount: shoes.error ? 0 : (shoes.count ?? 0),
    goalReady,
    goalLabel,
    canAct: access.canAct,
  }
}

export async function saveRunningWeeklyGoal(
  memberId: string,
  weeklyKm: number,
): Promise<{ ok: true; goal: string } | { ok: false; message: string }> {
  const access = await canViewOnboarding(memberId)
  const profile = await getDashboardProfile()
  const staff =
    profile?.role === 'admin' || profile?.role === 'instructor' || profile?.role === 'coach'
  if (!access.canAct && !staff) {
    return { ok: false, message: '목표를 저장할 권한이 없습니다.' }
  }

  const km = Math.round(Number(weeklyKm) * 10) / 10
  if (!Number.isFinite(km) || km < 1 || km > 300) {
    return { ok: false, message: '주간 목표 거리는 1~300km로 입력해 주세요.' }
  }

  const goal = `주간 목표 ${km}km`
  const db = createServiceRoleClient()
  const { error } = await db.from('members').update({ goal }).eq('id', memberId)
  if (error) return { ok: false, message: '목표를 저장하지 못했습니다.' }

  revalidatePath('/dashboard/running-portal')
  revalidatePath('/dashboard/my')
  return { ok: true, goal }
}

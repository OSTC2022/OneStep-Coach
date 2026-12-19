'use server'

import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { backfillUnchosenFeaturedBadges, loadRunningBadgeShelf } from '@/lib/running-badges/evaluate'
import {
  isRunningBadgeCode,
  type FeaturedRunningBadgeInfo,
  type RunningBadgeShelf,
} from '@/lib/running-badges/catalog'

async function resolveOwnMemberId(): Promise<string | null> {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

async function canViewMemberBadges(memberId: string): Promise<boolean> {
  const ownId = await resolveOwnMemberId()
  if (ownId === memberId) return true
  const profile = await getDashboardProfile()
  return profile?.role === 'admin' || profile?.role === 'instructor' || profile?.role === 'coach'
}

async function memberName(memberId: string): Promise<string> {
  const db = createServiceRoleClient()
  const { data } = await db.from('members').select('name').eq('id', memberId).maybeSingle()
  return String(data?.name ?? '러너')
}

export async function getRunningBadgeShelf(memberId: string): Promise<RunningBadgeShelf | null> {
  if (!memberId || !(await canViewMemberBadges(memberId))) return null
  const ownId = await resolveOwnMemberId()
  return loadRunningBadgeShelf({
    memberId,
    memberName: await memberName(memberId),
    evaluate: ownId === memberId,
    canEquip: ownId === memberId,
  })
}

export async function setFeaturedRunningBadge(
  badgeCode: string | null,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const memberId = await resolveOwnMemberId()
  if (!memberId) return { ok: false, message: '회원 정보를 확인하지 못했습니다.' }

  const db = createServiceRoleClient()
  if (badgeCode) {
    if (!isRunningBadgeCode(badgeCode)) return { ok: false, message: '뱃지를 확인하지 못했습니다.' }
    const { data: owned, error: ownedError } = await db
      .from('member_badges')
      .select('badge_code')
      .eq('member_id', memberId)
      .eq('badge_code', badgeCode)
      .maybeSingle()
    if (ownedError) {
      return {
        ok: false,
        message: ownedError.message?.includes('is_featured')
          ? '대표 뱃지 설정이 아직 준비되지 않았습니다. supabase/add-member-featured-badge.sql 을 실행해 주세요.'
          : '대표 뱃지를 저장하지 못했습니다.',
      }
    }
    if (!owned) return { ok: false, message: '획득한 뱃지만 대표로 장착할 수 있습니다.' }
  }

  const { error: clearError } = await db
    .from('member_badges')
    .update({ is_featured: false })
    .eq('member_id', memberId)
  if (clearError) {
    return {
      ok: false,
      message:
        clearError.code === '42703' || clearError.message?.includes('is_featured')
          ? '대표 뱃지 설정이 아직 준비되지 않았습니다. supabase/add-member-featured-badge.sql 을 실행해 주세요.'
          : '대표 뱃지를 저장하지 못했습니다.',
    }
  }

  if (badgeCode) {
    const { error: setError } = await db
      .from('member_badges')
      .update({ is_featured: true })
      .eq('member_id', memberId)
      .eq('badge_code', badgeCode)
    if (setError) return { ok: false, message: '대표 뱃지를 저장하지 못했습니다.' }
  }

  const { error: flagError } = await db
    .from('members')
    .update({ featured_badge_initialized: true })
    .eq('id', memberId)
  if (flagError && flagError.code !== '42703' && !flagError.message?.includes('featured_badge_initialized')) {
    return { ok: false, message: '대표 뱃지를 저장하지 못했습니다.' }
  }
  return { ok: true }
}

export async function listFeaturedRunningBadges(): Promise<Record<string, FeaturedRunningBadgeInfo>> {
  const profile = await getDashboardProfile()
  if (!profile) return {}
  await backfillUnchosenFeaturedBadges().catch(() => undefined)
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('member_badges')
    .select('member_id, badge_code, earned_at')
    .eq('is_featured', true)
  if (error || !data) return {}
  const map: Record<string, FeaturedRunningBadgeInfo> = {}
  for (const row of data) {
    const code = String(row.badge_code ?? '')
    const memberId = String(row.member_id ?? '')
    if (!memberId || !isRunningBadgeCode(code)) continue
    map[memberId] = {
      code,
      earnedAt: String(row.earned_at ?? ''),
    }
  }
  return map
}

'use server'

import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import {
  getGarminConnectionByMemberId,
  toPublicGarminConnection,
} from '@/lib/garmin/connections'
import { isGarminConfigured } from '@/lib/garmin/config'
import type { GarminConnectionPublic } from '@/lib/garmin/types'

async function resolveMemberIdForGarmin(): Promise<string | null> {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portalMember = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portalMember?.id ?? null
}

export async function getMyGarminConnectionStatus(): Promise<GarminConnectionPublic> {
  if (!isGarminConfigured()) {
    return {
      connected: false,
      garminUserId: null,
      connectedAt: null,
      permissions: [],
      configured: false,
    }
  }

  try {
    const memberId = await resolveMemberIdForGarmin()
    if (!memberId) {
      return {
        connected: false,
        garminUserId: null,
        connectedAt: null,
        permissions: [],
        configured: true,
      }
    }
    const row = await getGarminConnectionByMemberId(memberId)
    return toPublicGarminConnection(row)
  } catch (error) {
    console.error('[garmin] getMyGarminConnectionStatus', error)
    return {
      connected: false,
      garminUserId: null,
      connectedAt: null,
      permissions: [],
      configured: isGarminConfigured(),
    }
  }
}

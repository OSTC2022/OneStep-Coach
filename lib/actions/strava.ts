'use server'

import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import {
  getStravaConnectionByMemberId,
  toPublicStravaConnection,
} from '@/lib/strava/connections'
import { isStravaConfigured } from '@/lib/strava/config'
import type { StravaConnectionPublic } from '@/lib/strava/types'

async function resolveMemberIdForStrava(): Promise<string | null> {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portalMember = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portalMember?.id ?? null
}

export async function getMyStravaConnectionStatus(): Promise<StravaConnectionPublic> {
  if (!isStravaConfigured()) {
    return {
      connected: false,
      athleteId: null,
      connectedAt: null,
      configured: false,
    }
  }

  try {
    const memberId = await resolveMemberIdForStrava()
    if (!memberId) {
      return {
        connected: false,
        athleteId: null,
        connectedAt: null,
        configured: true,
      }
    }
    const row = await getStravaConnectionByMemberId(memberId)
    return toPublicStravaConnection(row)
  } catch (error) {
    console.error('[strava] getMyStravaConnectionStatus', error)
    return {
      connected: false,
      athleteId: null,
      connectedAt: null,
      configured: isStravaConfigured(),
    }
  }
}

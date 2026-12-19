import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { deauthorizeStrava } from '@/lib/strava/client'
import {
  deleteStravaConnectionByMemberId,
  getStravaConnectionByMemberId,
} from '@/lib/strava/connections'
import { getValidStravaAccessToken } from '@/lib/strava/tokens'

export const dynamic = 'force-dynamic'

async function resolveMemberId() {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

export async function POST() {
  const memberId = await resolveMemberId()
  if (!memberId) {
    return NextResponse.json({ ok: false, error: '로그인이 필요합니다.' }, { status: 401 })
  }

  const connection = await getStravaConnectionByMemberId(memberId)
  if (!connection) {
    return NextResponse.json({ ok: true, disconnected: true })
  }

  try {
    const { accessToken } = await getValidStravaAccessToken(connection)
    const remote = await deauthorizeStrava(accessToken)
    if (!remote.ok) {
      console.warn('[strava] remote deauthorize', remote.error)
    }
  } catch (error) {
    console.warn('[strava] token/deauthorize before local delete', error)
  }

  try {
    await deleteStravaConnectionByMemberId(memberId)
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : '연동 해제에 실패했습니다.',
      },
      { status: 500 },
    )
  }

  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/running-portal')
  revalidatePath('/dashboard/profile')

  return NextResponse.json({ ok: true, disconnected: true })
}

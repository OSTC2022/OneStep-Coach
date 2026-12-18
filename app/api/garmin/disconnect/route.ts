import { NextResponse } from 'next/server'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { deregisterGarminUser } from '@/lib/garmin/client'
import {
  deleteGarminConnectionByMemberId,
  getGarminConnectionByMemberId,
} from '@/lib/garmin/connections'
import { getValidGarminAccessToken } from '@/lib/garmin/tokens'
import { revalidatePath } from 'next/cache'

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

  const connection = await getGarminConnectionByMemberId(memberId)
  if (!connection) {
    return NextResponse.json({ ok: true, disconnected: true })
  }

  try {
    const { accessToken } = await getValidGarminAccessToken(connection)
    const remote = await deregisterGarminUser(accessToken)
    if (!remote.ok) {
      console.warn('[garmin] remote deregister', remote.error)
    }
  } catch (error) {
    console.warn('[garmin] token/deregister before local delete', error)
  }

  try {
    await deleteGarminConnectionByMemberId(memberId)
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

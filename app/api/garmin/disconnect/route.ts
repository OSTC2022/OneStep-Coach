import { NextResponse } from 'next/server'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { deregisterGarminUser } from '@/lib/garmin/client'
import {
  deleteGarminConnectionByMemberId,
  getGarminConnectionByMemberId,
} from '@/lib/garmin/connections'
import { getCrewGarminLinkState } from '@/lib/garmin/booster-bridge'
import { runOnestepGarminDisconnect } from '@/lib/garmin/protection'
import { getValidGarminAccessToken } from '@/lib/garmin/tokens'
import type { GarminConnectionRow } from '@/lib/garmin/types'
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

  // 크루원(CrewOne)도 같은 가민 계정을 연결해 쓰고 있으면 가민 소비자 전역 해제(deregister)를
  // 호출하지 않고 원스텝 garmin_connections 행만 지운다. (가민 쪽 권한은 크루원을 위해 유지)
  const outcome = await runOnestepGarminDisconnect<GarminConnectionRow>({
    memberId,
    getOnestepConnection: (id) => getGarminConnectionByMemberId(id),
    checkCrewLink: (garminUserId) => getCrewGarminLinkState(garminUserId),
    deregisterRemote: async (connection) => {
      const { accessToken } = await getValidGarminAccessToken(connection)
      const remote = await deregisterGarminUser(accessToken)
      if (!remote.ok) {
        throw new Error(remote.error || 'Garmin deregister failed')
      }
    },
    deleteOnestepConnection: (id) => deleteGarminConnectionByMemberId(id),
    onCrewProtected: (state, garminUserId) => {
      console.info('[garmin] onestep disconnect — crew link kept, skipping consumer deregister', {
        memberId,
        garminUserId,
        crewState: state,
      })
    },
    onRemoteDeregisterError: (error) => {
      console.warn('[garmin] token/deregister before local delete', error)
    },
  })

  if (!outcome.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: outcome.error ?? '연동 해제에 실패했습니다.',
      },
      { status: 500 },
    )
  }

  if (outcome.disconnected) {
    revalidatePath('/dashboard/my')
    revalidatePath('/dashboard/running-portal')
    revalidatePath('/dashboard/profile')
  }

  return NextResponse.json({
    ok: true,
    disconnected: true,
    crewProtected: outcome.crewProtected,
  })
}

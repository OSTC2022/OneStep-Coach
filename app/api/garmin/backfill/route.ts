import { NextRequest, NextResponse } from 'next/server'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { runGarminBackfill } from '@/lib/garmin/backfill'
import {
  getCrewGarminConnectionByMemberId,
  getCrewMemberForBoosterLink,
  updateCrewGarminConnectionTokens,
} from '@/lib/garmin/booster-bridge'
import { getGarminConnectionByMemberId } from '@/lib/garmin/connections'
import { GARMIN_TOKEN_REFRESH_SKEW_MS } from '@/lib/garmin/config'
import { getValidGarminAccessToken, refreshGarminAccessToken, tokenExpiryFromNow } from '@/lib/garmin/tokens'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function jsonError(message: string, status = 400) {
  return NextResponse.json({ ok: false, status: 'error', message }, { status })
}

async function resolveMemberId(): Promise<string | null> {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

/**
 * [과거 가민 기록 불러오기] — Garmin Health API 백필(backfill/activities) 요청.
 *
 *  1) 크루허브(CrewHub) 브릿지: /api/garmin/backfill?mode=booster&bm=<crew_members.id>&bt=<link token>
 *     → crew_garmin_connections 의 토큰으로 최근 90일을 30일 창 3개로 나눠 백필 요청.
 *  2) 원스텝(onesteptc) 로그인 세션: /api/garmin/backfill
 *     → garmin_connections 의 토큰으로 동일하게 요청.
 *
 * 결과는 garmin_backfill_log 에 기록하고 JSON 으로 돌려준다.
 * (가민이 202 Accepted 후 웹훅으로 과거 활동을 비동기 전송 → /api/garmin/webhook 이 자동 적재)
 */
async function handleBoosterBackfill(request: NextRequest): Promise<NextResponse> {
  const memberId = request.nextUrl.searchParams.get('bm') ?? ''
  const linkToken = request.nextUrl.searchParams.get('bt') ?? ''
  const crewMember = await getCrewMemberForBoosterLink(memberId, linkToken)
  if (!crewMember) return jsonError('invalid_member_link', 403)

  const conn = await getCrewGarminConnectionByMemberId(crewMember.id)
  if (!conn) {
    return jsonError('가민 자동 연동이 되어 있지 않습니다. 먼저 가민 자동 연동을 해 주세요.', 400)
  }

  let accessToken = conn.access_token
  const expiresMs = new Date(conn.token_expires_at).getTime()
  if (!Number.isFinite(expiresMs) || expiresMs - Date.now() <= GARMIN_TOKEN_REFRESH_SKEW_MS) {
    try {
      const refreshed = await refreshGarminAccessToken(conn.refresh_token)
      accessToken = refreshed.access_token
      await updateCrewGarminConnectionTokens(crewMember.id, {
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token,
        tokenExpiresAt: tokenExpiryFromNow(refreshed.expires_in).toISOString(),
        refreshTokenExpiresAt: refreshed.refresh_token_expires_in
          ? tokenExpiryFromNow(refreshed.refresh_token_expires_in).toISOString()
          : conn.refresh_token_expires_at,
      })
    } catch (error) {
      console.error('[garmin] booster backfill token refresh failed', error)
      return NextResponse.json({
        ok: false,
        status: 'unauthorized',
        message: '가민 인증이 만료되었습니다. 가민 자동 연동을 해제한 뒤 다시 연결해 주세요.',
      })
    }
  }

  const result = await runGarminBackfill({
    accessToken,
    scope: 'crewhub',
    memberId: crewMember.id,
    garminUserId: conn.garmin_user_id,
  })
  return NextResponse.json(result)
}

async function handleSessionBackfill(): Promise<NextResponse> {
  const memberId = await resolveMemberId()
  if (!memberId) return jsonError('로그인이 필요합니다.', 401)
  const conn = await getGarminConnectionByMemberId(memberId)
  if (!conn) return jsonError('가민 자동 연동이 되어 있지 않습니다.', 400)

  try {
    const { accessToken } = await getValidGarminAccessToken(conn)
    const result = await runGarminBackfill({
      accessToken,
      scope: 'onestep',
      memberId,
      garminUserId: conn.garmin_user_id,
    })
    return NextResponse.json(result)
  } catch (error) {
    console.error('[garmin] session backfill failed', error)
    return NextResponse.json({
      ok: false,
      status: 'unauthorized',
      message: '가민 인증이 만료되었습니다. 가민 자동 연동을 해제한 뒤 다시 연결해 주세요.',
    })
  }
}

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get('mode') === 'booster') {
    return handleBoosterBackfill(request)
  }
  return handleSessionBackfill()
}

export async function POST(request: NextRequest) {
  if (request.nextUrl.searchParams.get('mode') === 'booster') {
    return handleBoosterBackfill(request)
  }
  return handleSessionBackfill()
}

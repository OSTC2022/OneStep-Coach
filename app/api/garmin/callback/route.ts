import { NextRequest, NextResponse } from 'next/server'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { fetchGarminPermissions, fetchGarminUserId } from '@/lib/garmin/client'
import { upsertGarminConnection } from '@/lib/garmin/connections'
import { clearGarminOAuthCookies, readGarminOAuthCookies } from '@/lib/garmin/oauth-cookies'
import {
  exchangeGarminAuthorizationCode,
  tokenExpiryFromNow,
} from '@/lib/garmin/tokens'
import { defaultGarminReturnPath, getBoosterSiteUrl, getGarminOAuthStateSecret } from '@/lib/garmin/config'
import { buildLoginRedirectUrl } from '@/lib/auth/safe-next-path'
import { awardMemberBadgesQuietly } from '@/lib/running-badges/evaluate'
import {
  getCrewMemberById,
  upsertCrewGarminConnection,
} from '@/lib/garmin/booster-bridge'
import { runGarminBackfill } from '@/lib/garmin/backfill'
import {
  buildGarminBoosterCallbackUrl,
  resolveGarminCallbackFlow,
  validateGarminBoosterCallback,
} from '@/lib/garmin/oauth-state'

export const dynamic = 'force-dynamic'

async function resolveMemberId() {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

function redirectWithGarmin(
  request: NextRequest,
  returnPath: string,
  query: string,
) {
  const response = NextResponse.redirect(new URL(`${returnPath}?${query}`, request.url))
  clearGarminOAuthCookies(response)
  return response
}

/**
 * 크루허브(CrewHub) 가민 콜백 분기 — mode=booster.
 * 원스텝 members / garmin_connections 는 건드리지 않고
 * crew_garmin_connections 에만 저장한 뒤 크루허브 사이트(/me)로 돌려보낸다.
 */
async function handleBoosterCallback(input: {
  request: NextRequest
  code: string | null
  state: string | null
  oauthState: string | null
  codeVerifier: string | null
  boosterMemberId: string | null
}): Promise<NextResponse> {
  const boosterSiteUrl = getBoosterSiteUrl()
  const redirectToBooster = (query: string) => {
    if (!boosterSiteUrl) {
      return NextResponse.json({ ok: false, error: query }, { status: 400 })
    }
    const response = NextResponse.redirect(buildGarminBoosterCallbackUrl(boosterSiteUrl, query))
    clearGarminOAuthCookies(response)
    return response
  }

  const errorParam = input.request.nextUrl.searchParams.get('error')
  if (errorParam) {
    return redirectToBooster(`garmin=error&reason=${encodeURIComponent(errorParam)}`)
  }

  const validation = validateGarminBoosterCallback({
    code: input.code,
    state: input.state,
    oauthState: input.oauthState,
    codeVerifier: input.codeVerifier,
    boosterMemberId: input.boosterMemberId,
  })
  if (!validation.ok) {
    return redirectToBooster(`garmin=error&reason=${validation.reason}`)
  }

  const crewMember = await getCrewMemberById(validation.boosterMemberId)
  if (!crewMember) {
    return redirectToBooster('garmin=error&reason=member_not_found')
  }

  try {
    const token = await exchangeGarminAuthorizationCode({
      code: input.code!,
      codeVerifier: validation.codeVerifier,
    })
    const garminUserId = await fetchGarminUserId(token.access_token)
    const permissions = await fetchGarminPermissions(token.access_token)

    const saved = await upsertCrewGarminConnection({
      memberId: crewMember.id,
      crewId: crewMember.crew_id,
      garminUserId,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      tokenExpiresAt: tokenExpiryFromNow(token.expires_in).toISOString(),
      refreshTokenExpiresAt: token.refresh_token_expires_in
        ? tokenExpiryFromNow(token.refresh_token_expires_in).toISOString()
        : null,
      permissions,
    })
    if (!saved.ok) {
      return redirectToBooster(`garmin=error&reason=${encodeURIComponent(saved.error)}`)
    }

    // 가민 연동 직후 최근 90일 과거 활동 백필을 자동 요청 (실패해도 연결 자체는 유지)
    let bf = 'error'
    try {
      const backfill = await runGarminBackfill({
        accessToken: token.access_token,
        scope: 'crewhub',
        memberId: crewMember.id,
        garminUserId,
      })
      bf = backfill.status
    } catch (err) {
      console.error('[garmin] booster backfill after connect failed', err)
    }

    return redirectToBooster(`garmin=connected&bf=${encodeURIComponent(bf)}`)
  } catch (err) {
    console.error('[garmin] booster callback', err)
    const reason = err instanceof Error ? err.message.slice(0, 80) : 'token_exchange_failed'
    return redirectToBooster(`garmin=error&reason=${encodeURIComponent(reason)}`)
  }
}

export async function GET(request: NextRequest) {
  const oauth = await readGarminOAuthCookies()
  const stateParam = request.nextUrl.searchParams.get('state')

  // ── 크루원(CrewOne)발 가민 연결 판별
  //  · OAuth 쿠키가 남아 있으면 기존처럼 mode=booster 쿠키로 판별
  //  · iOS PWA·인앱 브라우저처럼 가민 동의 중 브라우저가 바뀌어 쿠키가 사라졌으면
  //    state 파라미터에 봉인된(서명·암호화) 크루원 연동 정보로 판별한다 — 원스텝 로그인으로 튕기지 않는다.
  const flow = resolveGarminCallbackFlow({
    cookies: oauth,
    stateParam,
    secret: getGarminOAuthStateSecret(),
    nowEpochSec: Math.floor(Date.now() / 1000),
  })
  if (flow.flow === 'booster') {
    if (flow.origin === 'sealed_state') {
      // 운영 확인용 — iOS PWA·인앱 브라우저에서 쿠키 없이 돌아온 크루원발 콜백이 정상 복원됐는지 로그로 남긴다
      console.info('[garmin] booster callback restored from sealed state', { hasCookieState: Boolean(oauth.state) })
    }
    return handleBoosterCallback({
      request,
      code: request.nextUrl.searchParams.get('code'),
      state: stateParam,
      oauthState: flow.expectedState,
      codeVerifier: flow.codeVerifier,
      boosterMemberId: flow.boosterMemberId,
    })
  }

  const returnPath = oauth.returnPath || defaultGarminReturnPath()

  const error = request.nextUrl.searchParams.get('error')
  if (error) {
    return redirectWithGarmin(
      request,
      returnPath,
      `garmin=error&reason=${encodeURIComponent(error)}`,
    )
  }

  const code = request.nextUrl.searchParams.get('code')
  const state = request.nextUrl.searchParams.get('state')

  if (!code || !state || !oauth.state || !oauth.codeVerifier) {
    return redirectWithGarmin(request, returnPath, 'garmin=error&reason=missing_oauth')
  }

  if (state !== oauth.state) {
    return redirectWithGarmin(request, returnPath, 'garmin=error&reason=state_mismatch')
  }

  const memberId = await resolveMemberId()
  if (!memberId) {
    return NextResponse.redirect(
      new URL(buildLoginRedirectUrl('/dashboard/my', ''), request.url),
    )
  }

  try {
    const token = await exchangeGarminAuthorizationCode({
      code,
      codeVerifier: oauth.codeVerifier,
    })
    const garminUserId = await fetchGarminUserId(token.access_token)
    const permissions = await fetchGarminPermissions(token.access_token)

    await upsertGarminConnection({
      memberId,
      garminUserId,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      tokenExpiresAt: tokenExpiryFromNow(token.expires_in).toISOString(),
      refreshTokenExpiresAt: token.refresh_token_expires_in
        ? tokenExpiryFromNow(token.refresh_token_expires_in).toISOString()
        : null,
      permissions,
    })

    await awardMemberBadgesQuietly(memberId)

    // 가민 연동 직후 최근 90일 과거 활동 백필을 자동 요청 (실패해도 연결 자체는 유지)
    let bf = ''
    try {
      const backfill = await runGarminBackfill({
        accessToken: token.access_token,
        scope: 'onestep',
        memberId,
        garminUserId,
      })
      bf = `&bf=${encodeURIComponent(backfill.status)}`
    } catch (err) {
      console.error('[garmin] backfill after connect failed', err)
    }

    return redirectWithGarmin(request, returnPath, `garmin=connected${bf}`)
  } catch (err) {
    console.error('[garmin] callback', err)
    const reason =
      err instanceof Error ? err.message.slice(0, 80) : 'token_exchange_failed'
    return redirectWithGarmin(
      request,
      returnPath,
      `garmin=error&reason=${encodeURIComponent(reason)}`,
    )
  }
}

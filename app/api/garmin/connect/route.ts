import { NextRequest, NextResponse } from 'next/server'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import {
  GARMIN_AUTHORIZE_URL,
  GARMIN_REDIRECT_URI,
  GARMIN_OAUTH_COOKIE_MAX_AGE,
  getBoosterSiteUrl,
  getGarminClientCredentials,
  isGarminConfigured,
} from '@/lib/garmin/config'
import { applyGarminOAuthCookies } from '@/lib/garmin/oauth-cookies'
import {
  createGarminCodeChallenge,
  createGarminCodeVerifier,
  createGarminOAuthState,
} from '@/lib/garmin/pkce'
import { sealGarminOAuthState } from '@/lib/garmin/oauth-state'
import { buildLoginRedirectUrl } from '@/lib/auth/safe-next-path'
import { getCrewMemberForBoosterLink } from '@/lib/garmin/booster-bridge'

export const dynamic = 'force-dynamic'

async function resolveMemberId() {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

function buildGarminAuthorizeUrl(state: string, codeChallenge: string): string {
  const { clientId } = getGarminClientCredentials()
  const authorize = new URL(GARMIN_AUTHORIZE_URL)
  authorize.searchParams.set('response_type', 'code')
  authorize.searchParams.set('client_id', clientId)
  authorize.searchParams.set('redirect_uri', GARMIN_REDIRECT_URI)
  authorize.searchParams.set('code_challenge', codeChallenge)
  authorize.searchParams.set('code_challenge_method', 'S256')
  authorize.searchParams.set('state', state)
  return authorize.toString()
}

/**
 * 크루허브(CrewHub) 가민 연동 시작 — /api/garmin/connect?mode=booster&bm=<crew_members.id>&bt=<link token>
 * 원스텝 로그인 없이, 링크 토큰이 맞는 크루원의 가민 연결을 진행한다.
 * 콜백은 crew_garmin_connections(부스터/크루허브 전용 테이블)에만 저장하고 크루허브 사이트로 복귀.
 */
async function handleBoosterConnect(request: NextRequest) {
  const boosterSiteUrl = getBoosterSiteUrl()
  const fail = (reason: string) => {
    if (!boosterSiteUrl) {
      return NextResponse.json({ ok: false, error: reason }, { status: 400 })
    }
    return NextResponse.redirect(`${boosterSiteUrl}/me?garmin=error&reason=${encodeURIComponent(reason)}`)
  }

  if (!boosterSiteUrl) return fail('booster_site_not_configured')
  if (!isGarminConfigured()) return fail('not_configured')

  const memberId = request.nextUrl.searchParams.get('bm') ?? ''
  const linkToken = request.nextUrl.searchParams.get('bt') ?? ''
  const crewMember = await getCrewMemberForBoosterLink(memberId, linkToken)
  if (!crewMember) return fail('invalid_member_link')

  let clientSecret = ''
  try {
    clientSecret = getGarminClientCredentials().clientSecret
  } catch {
    return fail('not_configured')
  }

  const codeVerifier = createGarminCodeVerifier()
  const codeChallenge = createGarminCodeChallenge(codeVerifier)
  // state 자체에 크루원 연동 정보를 봉인한다 — 가민 동의가 다른 앱/브라우저(Safari 등)를 거쳐 돌아와
  // 콜백 시점에 OAuth 쿠키(state·verifier·mode)가 사라져도 원스텝 로그인으로 튕기지 않고
  // 크루원 가민 연결로 이어지게 한다. (위조 불가 · 10분 만료 · code_verifier 는 암호문)
  const state = sealGarminOAuthState(
    {
      mode: 'booster',
      boosterMemberId: crewMember.id,
      codeVerifier,
      expiresAt: Math.floor(Date.now() / 1000) + GARMIN_OAUTH_COOKIE_MAX_AGE,
    },
    clientSecret,
  )

  const response = NextResponse.redirect(buildGarminAuthorizeUrl(state, codeChallenge))
  applyGarminOAuthCookies(response, {
    state,
    codeVerifier,
    returnPath: '/dashboard/my',
    mode: 'booster',
    boosterMemberId: crewMember.id,
  })
  return response
}

export async function GET(request: NextRequest) {
  const modeParam = request.nextUrl.searchParams.get('mode')
  if (modeParam === 'booster') {
    return handleBoosterConnect(request)
  }

  const returnParam = request.nextUrl.searchParams.get('return')
  const referer = request.headers.get('referer') ?? ''
  const returnPath =
    returnParam ||
    (referer.includes('/dashboard/running-portal')
      ? '/dashboard/running-portal'
      : '/dashboard/my')

  if (!isGarminConfigured()) {
    return NextResponse.redirect(
      new URL(`${returnPath}?garmin=error&reason=not_configured`, request.url),
    )
  }

  const memberId = await resolveMemberId()
  if (!memberId) {
    return NextResponse.redirect(
      new URL(buildLoginRedirectUrl('/api/garmin/connect', ''), request.url),
    )
  }

  try {
    getGarminClientCredentials()
  } catch {
    return NextResponse.redirect(
      new URL(`${returnPath}?garmin=error&reason=not_configured`, request.url),
    )
  }

  const state = createGarminOAuthState()
  const codeVerifier = createGarminCodeVerifier()
  const codeChallenge = createGarminCodeChallenge(codeVerifier)

  const response = NextResponse.redirect(buildGarminAuthorizeUrl(state, codeChallenge))
  applyGarminOAuthCookies(response, {
    state,
    codeVerifier,
    returnPath,
  })
  return response
}

import { NextRequest, NextResponse } from 'next/server'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import {
  GARMIN_AUTHORIZE_URL,
  GARMIN_REDIRECT_URI,
  getGarminClientCredentials,
  isGarminConfigured,
} from '@/lib/garmin/config'
import { applyGarminOAuthCookies } from '@/lib/garmin/oauth-cookies'
import {
  createGarminCodeChallenge,
  createGarminCodeVerifier,
  createGarminOAuthState,
} from '@/lib/garmin/pkce'
import { buildLoginRedirectUrl } from '@/lib/auth/safe-next-path'

export const dynamic = 'force-dynamic'

async function resolveMemberId() {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

export async function GET(request: NextRequest) {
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
  const { clientId } = getGarminClientCredentials()

  const authorize = new URL(GARMIN_AUTHORIZE_URL)
  authorize.searchParams.set('response_type', 'code')
  authorize.searchParams.set('client_id', clientId)
  authorize.searchParams.set('redirect_uri', GARMIN_REDIRECT_URI)
  authorize.searchParams.set('code_challenge', codeChallenge)
  authorize.searchParams.set('code_challenge_method', 'S256')
  authorize.searchParams.set('state', state)

  const response = NextResponse.redirect(authorize.toString())
  applyGarminOAuthCookies(response, {
    state,
    codeVerifier,
    returnPath,
  })
  return response
}

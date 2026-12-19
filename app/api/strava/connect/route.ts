import { NextRequest, NextResponse } from 'next/server'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import {
  STRAVA_AUTHORIZE_URL,
  getStravaClientCredentials,
  getStravaRedirectUri,
  isStravaConfigured,
} from '@/lib/strava/config'
import { applyStravaOAuthCookies, createStravaOAuthState } from '@/lib/strava/oauth-cookies'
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

  if (!isStravaConfigured()) {
    return NextResponse.redirect(
      new URL(`${returnPath}?strava=error&reason=not_configured`, request.url),
    )
  }

  const memberId = await resolveMemberId()
  if (!memberId) {
    return NextResponse.redirect(
      new URL(buildLoginRedirectUrl('/api/strava/connect', ''), request.url),
    )
  }

  let clientId = ''
  try {
    clientId = getStravaClientCredentials().clientId
  } catch {
    return NextResponse.redirect(
      new URL(`${returnPath}?strava=error&reason=not_configured`, request.url),
    )
  }

  const state = createStravaOAuthState()
  const authorize = new URL(STRAVA_AUTHORIZE_URL)
  authorize.searchParams.set('client_id', clientId)
  authorize.searchParams.set('redirect_uri', getStravaRedirectUri())
  authorize.searchParams.set('response_type', 'code')
  authorize.searchParams.set('approval_prompt', 'auto')
  authorize.searchParams.set('scope', 'read,activity:read_all')
  authorize.searchParams.set('state', state)

  const response = NextResponse.redirect(authorize.toString())
  applyStravaOAuthCookies(response, { state, returnPath })
  return response
}

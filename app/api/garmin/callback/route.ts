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
import { defaultGarminReturnPath } from '@/lib/garmin/config'
import { buildLoginRedirectUrl } from '@/lib/auth/safe-next-path'
import { awardMemberBadgesQuietly } from '@/lib/running-badges/evaluate'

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

export async function GET(request: NextRequest) {
  const oauth = await readGarminOAuthCookies()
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

    return redirectWithGarmin(request, returnPath, 'garmin=connected')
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

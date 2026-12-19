import { NextRequest, NextResponse } from 'next/server'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { upsertStravaConnection } from '@/lib/strava/connections'
import { clearStravaOAuthCookies, readStravaOAuthCookies } from '@/lib/strava/oauth-cookies'
import { exchangeStravaAuthorizationCode } from '@/lib/strava/tokens'
import { defaultStravaReturnPath } from '@/lib/strava/config'
import { buildLoginRedirectUrl } from '@/lib/auth/safe-next-path'
import { awardMemberBadgesQuietly } from '@/lib/running-badges/evaluate'

export const dynamic = 'force-dynamic'

async function resolveMemberId() {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

function redirectWithStrava(request: NextRequest, returnPath: string, query: string) {
  const response = NextResponse.redirect(new URL(`${returnPath}?${query}`, request.url))
  clearStravaOAuthCookies(response)
  return response
}

export async function GET(request: NextRequest) {
  const oauth = await readStravaOAuthCookies()
  const returnPath = oauth.returnPath || defaultStravaReturnPath()

  const error = request.nextUrl.searchParams.get('error')
  if (error) {
    return redirectWithStrava(
      request,
      returnPath,
      `strava=error&reason=${encodeURIComponent(error)}`,
    )
  }

  const code = request.nextUrl.searchParams.get('code')
  const state = request.nextUrl.searchParams.get('state')

  if (!code || !state || !oauth.state) {
    return redirectWithStrava(request, returnPath, 'strava=error&reason=missing_oauth')
  }

  if (state !== oauth.state) {
    return redirectWithStrava(request, returnPath, 'strava=error&reason=state_mismatch')
  }

  const memberId = await resolveMemberId()
  if (!memberId) {
    return NextResponse.redirect(
      new URL(buildLoginRedirectUrl('/dashboard/my', ''), request.url),
    )
  }

  try {
    const token = await exchangeStravaAuthorizationCode(code)
    const athleteId = Number(token.athlete?.id)
    if (!Number.isFinite(athleteId) || athleteId <= 0) {
      throw new Error('Strava 선수 ID를 확인하지 못했습니다.')
    }

    await upsertStravaConnection({
      memberId,
      athleteId,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      expiresAt: token.expires_at,
    })

    await awardMemberBadgesQuietly(memberId)

    return redirectWithStrava(request, returnPath, 'strava=connected')
  } catch (err) {
    console.error('[strava] callback', err)
    const reason =
      err instanceof Error ? err.message.slice(0, 80) : 'token_exchange_failed'
    return redirectWithStrava(
      request,
      returnPath,
      `strava=error&reason=${encodeURIComponent(reason)}`,
    )
  }
}

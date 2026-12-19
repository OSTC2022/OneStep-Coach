import 'server-only'

import {
  STRAVA_TOKEN_REFRESH_SKEW_SEC,
  STRAVA_TOKEN_URL,
  getStravaClientCredentials,
  getStravaRedirectUri,
} from '@/lib/strava/config'
import { updateStravaTokens } from '@/lib/strava/connections'
import type { StravaConnectionRow, StravaTokenResponse } from '@/lib/strava/types'

async function postToken(body: URLSearchParams): Promise<StravaTokenResponse> {
  const response = await fetch(STRAVA_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    cache: 'no-store',
  })

  const text = await response.text()
  let json: StravaTokenResponse | { message?: string; errors?: unknown }
  try {
    json = JSON.parse(text) as typeof json
  } catch {
    throw new Error(`Strava token 응답 파싱 실패 (${response.status})`)
  }

  if (!response.ok) {
    const err = json as { message?: string }
    throw new Error(err.message || `Strava token 오류 (${response.status})`)
  }

  const token = json as StravaTokenResponse
  if (!token.access_token || !token.refresh_token || !token.expires_at) {
    throw new Error('Strava token 응답에 access/refresh token이 없습니다.')
  }
  return token
}

export async function exchangeStravaAuthorizationCode(code: string): Promise<StravaTokenResponse> {
  const { clientId, clientSecret } = getStravaClientCredentials()
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: getStravaRedirectUri(),
  })
  return postToken(body)
}

export async function refreshStravaAccessToken(
  refreshToken: string,
): Promise<StravaTokenResponse> {
  const { clientId, clientSecret } = getStravaClientCredentials()
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
  return postToken(body)
}

export async function getValidStravaAccessToken(
  connection: StravaConnectionRow,
): Promise<{ accessToken: string; connection: StravaConnectionRow }> {
  const nowSec = Math.floor(Date.now() / 1000)
  if (
    Number.isFinite(connection.expires_at) &&
    connection.expires_at - nowSec > STRAVA_TOKEN_REFRESH_SKEW_SEC
  ) {
    return { accessToken: connection.access_token, connection }
  }

  const token = await refreshStravaAccessToken(connection.refresh_token)
  const saved = await updateStravaTokens(connection.id, {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: token.expires_at,
  })
  return { accessToken: token.access_token, connection: saved }
}

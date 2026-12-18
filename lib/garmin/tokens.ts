import 'server-only'

import {
  GARMIN_REDIRECT_URI,
  GARMIN_TOKEN_REFRESH_SKEW_MS,
  GARMIN_TOKEN_URL,
  getGarminBasicAuthHeader,
} from '@/lib/garmin/config'
import type { GarminConnectionRow, GarminTokenResponse } from '@/lib/garmin/types'
import { createServiceRoleClient } from '@/lib/supabase/admin'

async function postToken(
  body: URLSearchParams,
): Promise<GarminTokenResponse> {
  const response = await fetch(GARMIN_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: getGarminBasicAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    cache: 'no-store',
  })

  const text = await response.text()
  let json: GarminTokenResponse | { error?: string; error_description?: string }
  try {
    json = JSON.parse(text) as typeof json
  } catch {
    throw new Error(`Garmin token 응답 파싱 실패 (${response.status})`)
  }

  if (!response.ok) {
    const err = json as { error?: string; error_description?: string }
    throw new Error(
      err.error_description || err.error || `Garmin token 오류 (${response.status})`,
    )
  }

  const token = json as GarminTokenResponse
  if (!token.access_token || !token.refresh_token) {
    throw new Error('Garmin token 응답에 access/refresh token이 없습니다.')
  }
  return token
}

export async function exchangeGarminAuthorizationCode(input: {
  code: string
  codeVerifier: string
}): Promise<GarminTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: input.code,
    code_verifier: input.codeVerifier,
    redirect_uri: GARMIN_REDIRECT_URI,
  })
  return postToken(body)
}

export async function refreshGarminAccessToken(
  refreshToken: string,
): Promise<GarminTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
  return postToken(body)
}

export function tokenExpiryFromNow(expiresInSeconds: number): Date {
  const seconds = Number.isFinite(expiresInSeconds) ? expiresInSeconds : 24 * 60 * 60
  return new Date(Date.now() + Math.max(60, seconds) * 1000)
}

/**
 * access_token 만료 10분 전이면 refresh 후 DB 저장.
 * 반환: 유효한 access_token
 */
export async function getValidGarminAccessToken(
  connection: GarminConnectionRow,
): Promise<{ accessToken: string; connection: GarminConnectionRow }> {
  const expiresAt = new Date(connection.token_expires_at).getTime()
  if (
    Number.isFinite(expiresAt) &&
    expiresAt - Date.now() > GARMIN_TOKEN_REFRESH_SKEW_MS
  ) {
    return { accessToken: connection.access_token, connection }
  }

  const token = await refreshGarminAccessToken(connection.refresh_token)
  const now = new Date().toISOString()
  const patch = {
    access_token: token.access_token,
    refresh_token: token.refresh_token,
    token_expires_at: tokenExpiryFromNow(token.expires_in).toISOString(),
    refresh_token_expires_at: token.refresh_token_expires_in
      ? tokenExpiryFromNow(token.refresh_token_expires_in).toISOString()
      : connection.refresh_token_expires_at,
    updated_at: now,
  }

  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('garmin_connections')
    .update(patch)
    .eq('id', connection.id)
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'Garmin 토큰 갱신 저장에 실패했습니다.')
  }

  return {
    accessToken: token.access_token,
    connection: data as GarminConnectionRow,
  }
}

import 'server-only'

import { getSiteUrl } from '@/lib/site-url'

export const STRAVA_AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize'
export const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token'
export const STRAVA_DEAUTHORIZE_URL = 'https://www.strava.com/oauth/deauthorize'
export const STRAVA_API_BASE = 'https://www.strava.com/api/v3'

export const STRAVA_OAUTH_STATE_COOKIE = 'strava_oauth_state'
export const STRAVA_OAUTH_RETURN_COOKIE = 'strava_oauth_return'
export const STRAVA_OAUTH_COOKIE_MAX_AGE = 60 * 10

/** access token 만료 10분 전에 갱신 */
export const STRAVA_TOKEN_REFRESH_SKEW_SEC = 10 * 60

export function getStravaRedirectUri(): string {
  return `${getSiteUrl()}/api/strava/callback`
}

export function getStravaClientCredentials(): {
  clientId: string
  clientSecret: string
} {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim() ?? ''
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim() ?? ''
  if (!clientId || !clientSecret) {
    throw new Error('STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET 환경변수가 필요합니다.')
  }
  return { clientId, clientSecret }
}

export function getStravaVerifyToken(): string {
  return process.env.STRAVA_VERIFY_TOKEN?.trim() ?? ''
}

export function isStravaConfigured(): boolean {
  return Boolean(
    process.env.STRAVA_CLIENT_ID?.trim() && process.env.STRAVA_CLIENT_SECRET?.trim(),
  )
}

export function defaultStravaReturnPath(): string {
  return '/dashboard/my'
}

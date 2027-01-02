import 'server-only'

export const GARMIN_AUTHORIZE_URL = 'https://connect.garmin.com/oauth2Confirm'
export const GARMIN_TOKEN_URL =
  'https://diauth.garmin.com/di-oauth2-service/oauth/token'
export const GARMIN_USER_ID_URL =
  'https://apis.garmin.com/partner-gateway/rest/user/id'
export const GARMIN_PERMISSIONS_URL =
  'https://apis.garmin.com/partner-gateway/rest/user/permissions'
export const GARMIN_DEREGISTER_URL =
  'https://apis.garmin.com/partner-gateway/rest/user/registration'

/** Garmin Developer Portal에 등록된 Redirect URL과 동일해야 함 */
export const GARMIN_REDIRECT_URI =
  process.env.GARMIN_REDIRECT_URI?.trim() ||
  'https://onesteptc.com/api/garmin/callback'

export const GARMIN_OAUTH_STATE_COOKIE = 'garmin_oauth_state'
export const GARMIN_OAUTH_VERIFIER_COOKIE = 'garmin_oauth_verifier'
export const GARMIN_OAUTH_RETURN_COOKIE = 'garmin_oauth_return'
/** 'booster' 이면 원스텝 회원이 아니라 크루허브(CrewHub) 크루원 가민 연결로 처리 */
export const GARMIN_OAUTH_MODE_COOKIE = 'garmin_oauth_mode'
export const GARMIN_OAUTH_BOOSTER_MEMBER_COOKIE = 'garmin_oauth_booster_member'
export const GARMIN_OAUTH_COOKIE_MAX_AGE = 60 * 10

/** access_token 만료 10분 전에 갱신 */
export const GARMIN_TOKEN_REFRESH_SKEW_MS = 10 * 60 * 1000

export function getGarminClientCredentials(): {
  clientId: string
  clientSecret: string
} {
  const clientId = process.env.GARMIN_CLIENT_ID?.trim() ?? ''
  const clientSecret = process.env.GARMIN_CLIENT_SECRET?.trim() ?? ''
  if (!clientId || !clientSecret) {
    throw new Error('GARMIN_CLIENT_ID / GARMIN_CLIENT_SECRET 환경변수가 필요합니다.')
  }
  return { clientId, clientSecret }
}

/**
 * 가민 OAuth state 봉인(서명·암호화) 키 원천 — 이미 있는 GARMIN_CLIENT_SECRET 에서 파생한다(새 환경변수 없음).
 * 쿠키가 사라진 크루원발 콜백에서 state 자체를 검증하는 데만 쓴다. (lib/garmin/oauth-state.ts)
 */
export function getGarminOAuthStateSecret(): string | null {
  return process.env.GARMIN_CLIENT_SECRET?.trim() || null
}

export function getGarminBasicAuthHeader(): string {
  const { clientId, clientSecret } = getGarminClientCredentials()
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`
}

export function isGarminConfigured(): boolean {
  return Boolean(
    process.env.GARMIN_CLIENT_ID?.trim() && process.env.GARMIN_CLIENT_SECRET?.trim(),
  )
}

export function defaultGarminReturnPath(): string {
  return '/dashboard/my'
}

/**
 * 크루원(CrewOne) 사이트 주소 — 가민 연동이 크루원에서 시작됐을 때(/api/garmin/connect?mode=booster)
 * OAuth 승인 후 이 주소의 /me 로 되돌려 보낸다. (Vercel 환경변수 BOOSTER_SITE_URL)
 */
export function getBoosterSiteUrl(): string {
  const configured = (process.env.BOOSTER_SITE_URL?.trim() ?? '').replace(/\/+$/, '')
  // 예전 주소(crewhub.co.kr · crewhub-kr.vercel.app · osa-booster.vercel.app)가 남아 있으면 공식 크루원 주소로 돌려보낸다
  if (!configured || /crewhub\.co\.kr|crewhub-kr\.vercel\.app|osa-booster\.vercel\.app/i.test(configured)) {
    return 'https://crewone.co.kr'
  }
  return configured
}

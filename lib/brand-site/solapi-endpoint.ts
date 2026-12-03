const SOLAPI_ORIGIN = 'https://api.solapi.com'

/**
 * Solapi 요청 주소 결정.
 * SOLAPI_RELAY_URL + SOLAPI_RELAY_SECRET 이 있으면 고정 IP 중계 서버를 거쳐 호출한다.
 * (Vercel 발신 IP가 바뀌어 Solapi IP 허용 목록에 막힐 때 사용)
 */
export function resolveSolapiUrl(path: string): {
  url: string
  headers: Record<string, string>
} {
  const relay = process.env.SOLAPI_RELAY_URL?.trim().replace(/\/+$/, '')
  const secret = process.env.SOLAPI_RELAY_SECRET?.trim()
  if (relay && secret) {
    return {
      url: `${relay}/solapi${path}`,
      headers: { 'x-relay-secret': secret },
    }
  }
  return { url: `${SOLAPI_ORIGIN}${path}`, headers: {} }
}

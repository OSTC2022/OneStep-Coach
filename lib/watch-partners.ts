/**
 * 코로스(COROS) · 순토(Suunto) 시계 연동 — 파트너 승인 전에는 키가 없어 '준비 중' 안내만 보여 준다.
 *
 * 크루원(OSA-Booster/booster-crew/lib/coros.ts · lib/suunto.ts)과 같은 기준으로 환경변수 유무만 확인한다.
 *  · COROS  : COROS_CLIENT_ID + COROS_CLIENT_SECRET
 *  · SUUNTO : SUUNTO_CLIENT_ID + SUUNTO_CLIENT_SECRET + SUUNTO_SUBSCRIPTION_KEY
 * 승인이 되어 키가 들어와도 원스텝에는 아직 OAuth 연동 화면이 없으므로, 카드는 '파트너 승인 완료 · 연동 화면 준비 중'까지만 정직하게 표시한다.
 */

export type WatchPartnerAvailability = {
  coros: boolean
  suunto: boolean
}

export const WATCH_PARTNER_PENDING: WatchPartnerAvailability = { coros: false, suunto: false }

export function isCorosPartnerConfigured(): boolean {
  return Boolean(process.env.COROS_CLIENT_ID?.trim() && process.env.COROS_CLIENT_SECRET?.trim())
}

export function isSuuntoPartnerConfigured(): boolean {
  return Boolean(
    process.env.SUUNTO_CLIENT_ID?.trim() &&
      process.env.SUUNTO_CLIENT_SECRET?.trim() &&
      process.env.SUUNTO_SUBSCRIPTION_KEY?.trim(),
  )
}

export function getWatchPartnerAvailability(): WatchPartnerAvailability {
  return { coros: isCorosPartnerConfigured(), suunto: isSuuntoPartnerConfigured() }
}

/**
 * 예약 링크 안내 문구 (외부 의존성 0)
 *  · 받는 사람 예약 화면(시간 선택·만료 화면)과 예약 링크 만들기 모달·복사 문구가 같은 문구를 쓴다.
 */

/** 링크 만료·재요청 짧은 안내 — 시간 선택 화면 · 모달 · 복사 문구 */
export const BOOKING_LINK_EXPIRY_NOTICE =
  '예약이 늦어지면 링크가 만료될 수 있어요. 만료된 경우 링크를 다시 요청해 주세요.'

/** 이미 만료된 링크 화면 */
export const BOOKING_LINK_EXPIRED_NOTICE =
  '예약이 늦어져 링크가 만료되었어요. 링크를 다시 요청해 주세요.'

/**
 * 복사할 문구 — 첫 줄은 링크 주소 그대로(클릭 가능), 둘째 줄에 짧은 안내문.
 * 받는 분이 붙여넣은 메시지에서 바로 안내를 볼 수 있다.
 */
export function buildBookingLinkShareText(
  url: string,
  notice: string = BOOKING_LINK_EXPIRY_NOTICE,
): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  return `${trimmed}\n${notice}`
}

/**
 * 예약 링크 안내 문구 (외부 의존성 0)
 *  · 받는 사람 예약 화면(시간 선택·만료 화면)과 예약 링크 만들기 모달이 같은 문구를 사이트 화면 안에서 보여 준다.
 *  · `링크 복사` 는 예약 링크 주소만 복사하고, `안내문 복사` 는 인사말·안내문과 함께 복사한다.
 */

/** 공개 예약 화면 상단 인사 제목 — 사이트 화면 표시 전용 */
export const BOOKING_PAGE_GREETING_TITLE = '원스텝 수업 예약 링크 안내드립니다.'

/** 공개 예약 화면 상단 인사 설명 — 사이트 화면 표시 전용 */
export const BOOKING_PAGE_GREETING_DESC =
  '원하시는 날짜와 시간을 선택해 예약을 진행해 주세요.'

/** 링크 만료·재요청 짧은 안내 — 시간 선택 화면 · 모달 (사이트 화면 표시 전용) */
export const BOOKING_LINK_EXPIRY_NOTICE =
  '예약이 늦어지면 링크가 만료될 수 있어요. 만료된 경우 링크를 다시 요청해 주세요.'

/** 이미 만료된 링크 화면 */
export const BOOKING_LINK_EXPIRED_NOTICE =
  '예약이 늦어져 링크가 만료되었어요. 링크를 다시 요청해 주세요.'

/**
 * `링크 복사` 값 — 예약 링크 주소만. 안내문·줄바꿈·접두/접미 문구를 덧붙이지 않는다.
 */
export function buildBookingLinkCopyText(url: string): string {
  return url.trim()
}

/**
 * `안내문 복사` 값 — 카톡·문자에 붙여넣었을 때 링크가 깨지지 않도록
 * URL 앞뒤를 빈 줄로 완전히 떼어 놓는다.
 *
 *   원스텝 수업 예약 링크 안내드립니다.
 *   원하시는 날짜와 시간을 선택해 예약을 진행해 주세요.
 *
 *   <url>
 */
export function buildBookingLinkShareText(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  return [BOOKING_PAGE_GREETING_TITLE, BOOKING_PAGE_GREETING_DESC, '', trimmed].join('\n')
}

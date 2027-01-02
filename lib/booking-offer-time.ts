/**
 * 예약 링크 「추가 시간」 스마트 입력 — 순수 함수 (외부 의존성 0)
 *
 *  · 1600  → 16:00
 *  · 930   → 09:30
 *  · 16    → 16:00
 *  · 16.30 → 16:30
 *  · 16:00 → 16:00 (기존 HH:MM 형식 그대로)
 *  · 00:00~23:59 범위 밖·형식 오류는 인라인 안내용 메시지를 돌려준다.
 *
 *  단위 테스트: scripts/booking-offer-time.test.mjs
 */

export type BookingTimeParseResult =
  | { ok: true; time: string }
  | { ok: false; error: string }

export const BOOKING_TIME_ERROR_EMPTY = '시간을 입력해 주세요.'

export const BOOKING_TIME_ERROR_FORMAT =
  '시간은 16:00, 1600, 16.30처럼 입력해 주세요. (예: 1600 → 16:00)'

export const BOOKING_TIME_ERROR_RANGE = '00:00~23:59 사이 시간만 입력할 수 있어요.'

/** 00:00~23:59 안의 시·분을 HH:MM 으로 */
function buildBookingTime(hour: number, minute: number): BookingTimeParseResult {
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
    return { ok: false, error: BOOKING_TIME_ERROR_FORMAT }
  }
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return { ok: false, error: BOOKING_TIME_ERROR_RANGE }
  }
  return {
    ok: true,
    time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  }
}

/**
 * 추가 시간 입력칸의 생 입력값을 HH:MM 으로 변환한다.
 *  · 구분자 있음: `H:MM` / `HH:MM` / `H.MM` / `HH.MM` (분은 두 자리)
 *  · 숫자만: 1~2자리 = 시, 3자리 = H+MM(930→09:30), 4자리 = HH+MM(1600→16:00)
 */
export function normalizeBookingTimeInput(raw: string): BookingTimeParseResult {
  const compact = (raw ?? '').trim().replace(/\s+/g, '')
  if (!compact) return { ok: false, error: BOOKING_TIME_ERROR_EMPTY }

  // 구분자(: 또는 .) — 분은 두 자리까지 (1:5 처럼 한 자리 분은 16:50 인지 16:05 인지 모호해 거부)
  const separated = /^(\d{1,2})[:.](\d{2})$/.exec(compact)
  if (separated) {
    return buildBookingTime(Number(separated[1]), Number(separated[2]))
  }

  // 숫자만 — 1600, 930, 16, 9
  if (/^\d{1,2}$/.test(compact)) {
    return buildBookingTime(Number(compact), 0)
  }
  if (/^\d{3}$/.test(compact)) {
    return buildBookingTime(Number(compact.slice(0, 1)), Number(compact.slice(1)))
  }
  if (/^\d{4}$/.test(compact)) {
    return buildBookingTime(Number(compact.slice(0, 2)), Number(compact.slice(2)))
  }

  return { ok: false, error: BOOKING_TIME_ERROR_FORMAT }
}

/** 변환만 필요할 때 — 실패하면 null */
export function tryNormalizeBookingTimeInput(raw: string): string | null {
  const result = normalizeBookingTimeInput(raw)
  return result.ok ? result.time : null
}

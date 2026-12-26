/**
 * 예약 링크 만들기 모달 — 날짜 선택기 방향키 날짜 이동 (순수 로직, 외부 의존성 0)
 *
 *  · ArrowLeft / ArrowRight = ±1일, ArrowUp / ArrowDown = ±7일
 *  · 이동한 날짜가 지금 보고 있는 달을 벗어나면 표시 월(년·월)도 함께 전환한다.
 *    (12/31 → 1/1, 1/1 → 12/31, 윤년 2/28 → 2/29 → 3/1)
 *  · 오늘 이전(과거) 날짜는 달력에서 선택할 수 없으므로 이동하지 않는다.
 *  · 펼친 달력(선택 날짜 없음)에서는 마지막으로 고른 날짜 → 오늘 → 그 달 1일 순으로 시작점을 잡는다.
 *
 *  단위 테스트: scripts/booking-offer-date-nav.test.mjs (node --test, 타입 스트리핑이라 이 파일은 다른 모듈을 import 하지 않는다)
 */

export type BookingViewMonth = {
  /** 연도 (예: 2026) */
  year: number
  /** 월 index (0 = 1월 … 11 = 12월) */
  month: number
}

export type BookingDateArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'

/** 방향키 → 날짜 이동 일수 (좌 -1일, 우 +1일, 위 -7일, 아래 +7일) */
export const BOOKING_DATE_ARROW_DELTA: Record<BookingDateArrowKey, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
}

/** 방향키면 이동 일수, 아니면 null */
export function bookingArrowDayDelta(key: string): number | null {
  if (!Object.prototype.hasOwnProperty.call(BOOKING_DATE_ARROW_DELTA, key)) return null
  return BOOKING_DATE_ARROW_DELTA[key as BookingDateArrowKey]
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** UTC 달력 기준 YYYY-MM-DD — 월·일이 범위를 넘쳐도(0, 음수, 32 이상) 자동 보정된다 */
export function bookingDateKeyFromParts(year: number, monthIndex: number, day: number): string {
  const date = new Date(Date.UTC(year, monthIndex, day))
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`
}

/** YYYY-MM-DD 날짜 키를 달력 기준 days일 이동 (lib/date.ts shiftDateKey와 같은 UTC 달력 계산) */
export function shiftBookingDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.slice(0, 10).split('-').map(Number)
  return bookingDateKeyFromParts(year, month - 1, day + days)
}

/** 날짜 키가 속한 달(년, 0-11) */
export function bookingMonthOf(dateKey: string): BookingViewMonth {
  return {
    year: Number(dateKey.slice(0, 4)),
    month: Number(dateKey.slice(5, 7)) - 1,
  }
}

export function isSameBookingMonth(a: BookingViewMonth, b: BookingViewMonth): boolean {
  return a.year === b.year && a.month === b.month
}

export type BookingDateNavState = {
  /** 편집 중인 선택 날짜. 펼친 달력 상태면 null */
  draftDate: string | null
  /** 마지막으로 선택했던 날짜 — 선택 완료로 펼쳐진 뒤에도 그 날짜에서 이어 이동한다 */
  lastDate?: string | null
  /** 오늘 YYYY-MM-DD — 이보다 이전 날짜로는 이동하지 않는다 */
  today: string
  /** 지금 보고 있는 달 */
  viewMonth: BookingViewMonth
}

/**
 * 방향키 이동의 시작 날짜.
 *  선택 날짜가 있으면 그 날짜, 없으면(펼친 달력) 마지막 선택 날짜 → 오늘 → 보고 있는 달 1일 순.
 */
export function resolveBookingNavBase(state: BookingDateNavState): string {
  const { draftDate, lastDate, today, viewMonth } = state
  if (draftDate) return draftDate

  const firstOfView = bookingDateKeyFromParts(viewMonth.year, viewMonth.month, 1)
  const lastOfView = bookingDateKeyFromParts(viewMonth.year, viewMonth.month + 1, 0)

  if (
    lastDate &&
    lastDate >= firstOfView &&
    lastDate <= lastOfView &&
    lastDate >= today
  ) {
    return lastDate
  }
  if (today >= firstOfView && today <= lastOfView) return today
  if (firstOfView > today) return firstOfView
  return today
}

export type BookingDateNavResult = {
  /** false면 이동하지 않음(과거 날짜로 가려는 경우) */
  changed: boolean
  /** 이동 후 선택 날짜 (changed=false면 기존 시작 날짜) */
  date: string
  /** 이동 후 함께 전환할 표시 월 */
  viewMonth: BookingViewMonth
}

/**
 * 키 입력 → 다음 선택 날짜·표시 월.
 * 방향키가 아니면 null. 과거 날짜로 가려 하면 changed=false.
 */
export function resolveBookingDateNavigation(
  key: string,
  state: BookingDateNavState,
): BookingDateNavResult | null {
  const delta = bookingArrowDayDelta(key)
  if (delta === null) return null

  const base = resolveBookingNavBase(state)
  const next = shiftBookingDateKey(base, delta)

  if (next < state.today) {
    return { changed: false, date: base, viewMonth: state.viewMonth }
  }
  return { changed: true, date: next, viewMonth: bookingMonthOf(next) }
}

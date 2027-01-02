/**
 * 예약 링크 회원 지정 — 표시 문자열 순수 함수 (외부 의존성 0)
 *
 *  · 모달의 「지정된 회원」 카드와 받는 사람 예약 화면이 같은 규칙으로
 *    이름 · 나이/생년(데이터 있는 값만) · 남은 세션 N회 를 보여 준다.
 *  · 값이 없는 항목은 빼고 ' · ' 로 잇는다.   예) 홍길동 · 만 12세 · 남은 세션 5회
 *
 *  단위 테스트: scripts/booking-offer-member.test.mjs
 */

export type BookingMemberLike = {
  name?: string | null
  /** 만 나이 */
  age?: number | null
  /** 생년월일 (YYYY-MM-DD) — 나이가 없을 때 출생 연도 표시용 */
  birthDate?: string | null
  /** 받는 사람 화면에는 출생 연도만 내려준다 */
  birthYear?: number | null
  /** 남은 세션(회) */
  remainingSessions?: number | null
}

/** 생년월일 문자열에서 출생 연도만 (없거나 이상하면 null) */
export function bookingMemberBirthYear(value?: string | null): number | null {
  if (!value) return null
  const match = String(value).trim().match(/^(\d{4})/)
  if (!match) return null
  const year = Number(match[1])
  return year >= 1900 && year <= 2100 ? year : null
}

/** 나이 → '만 12세', 나이 없으면 생년 → '2014년생', 둘 다 없으면 null */
export function formatBookingMemberAge(
  member: Pick<BookingMemberLike, 'age' | 'birthDate' | 'birthYear'>,
): string | null {
  if (typeof member.age === 'number' && Number.isFinite(member.age) && member.age >= 0) {
    return `만 ${Math.round(member.age)}세`
  }
  const year =
    typeof member.birthYear === 'number' && Number.isFinite(member.birthYear)
      ? member.birthYear
      : bookingMemberBirthYear(member.birthDate)
  if (year != null) return `${year}년생`
  return null
}

/** '남은 세션 5회' — 값이 없으면 null */
export function formatBookingMemberRemaining(
  member: Pick<BookingMemberLike, 'remainingSessions'>,
): string | null {
  const count = member.remainingSessions
  if (typeof count !== 'number' || !Number.isFinite(count)) return null
  return `남은 세션 ${Math.max(0, Math.round(count))}회`
}

/** '만 12세 · 남은 세션 5회' — 값 없는 항목은 생략 */
export function formatBookingMemberMeta(member: BookingMemberLike): string {
  return [formatBookingMemberAge(member), formatBookingMemberRemaining(member)]
    .filter((part): part is string => Boolean(part))
    .join(' · ')
}

/** '홍길동 · 만 12세 · 남은 세션 5회' — 이름이 없으면 나이·세션만 */
export function formatBookingMemberHeadline(member: BookingMemberLike): string {
  const name = member.name?.trim() ?? ''
  const meta = formatBookingMemberMeta(member)
  if (!name) return meta
  return meta ? `${name} · ${meta}` : name
}

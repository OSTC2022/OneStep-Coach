/**
 * 공개 예약 링크 — 여러 날짜·시간 한 번에 예약(다중 선택) 순수 로직 (외부 의존성 0)
 *
 *  · 기존 1건 예약 요청(slotId)과 하위 호환 — slotIds 가 없으면 [slotId] 를 쓴다.
 *  · 제출된 slot id 는 trim·중복 제거 후 최대 MAX_BOOKING_SLOTS 개까지만 허용한다.
 *  · 예약은 날짜·시간 순으로 정리하고, 하나라도 마감이면 아무것도 예약하지 않는다(전부 또는 무).
 *  · 정원 선점(claim) → 캘린더(레슨) 등록 중 실패하면 만든 레슨과 선점한 정원을 모두 되돌린다.
 *  · 카톡 알림의 일시 문자열 — 1건이면 기존과 동일, 여러 건이면 나열(길면 '외 N건').
 *
 *  단위 테스트: scripts/public-booking-multi.test.mjs (node --test, 타입 스트리핑이라 다른 모듈을 import 하지 않는다)
 */

/** 한 번에 예약할 수 있는 최대 시간 수 */
export const MAX_BOOKING_SLOTS = 10

const SLOT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

export type BookingSlotKey = {
  date: string
  time: string
}

/** 제출된 slot id 정리 — 기존 slotId(1건) 하위 호환, 중복 제거, 형식·개수 검증 */
export function resolveBookingSlotIds(
  slotId?: string | null,
  slotIds?: string[] | null,
): { ids: string[] } | { error: string } {
  const raw: unknown[] =
    Array.isArray(slotIds) && slotIds.length > 0 ? slotIds : [slotId ?? '']

  const ids: string[] = []
  const seen = new Set<string>()
  for (const value of raw) {
    const id = typeof value === 'string' ? value.trim() : ''
    if (!id || seen.has(id)) continue
    if (!SLOT_ID_PATTERN.test(id)) return { error: '선택한 시간을 찾을 수 없습니다.' }
    seen.add(id)
    ids.push(id)
  }

  if (ids.length === 0) return { error: '날짜와 시간을 선택해 주세요.' }
  if (ids.length > MAX_BOOKING_SLOTS) {
    return { error: `한 번에 최대 ${MAX_BOOKING_SLOTS}개 시간까지 예약할 수 있습니다.` }
  }
  return { ids }
}

/** 같은 날짜에는 시간을 1개만 선택할 수 있다 */
export const DUPLICATE_BOOKING_DATE_MESSAGE =
  '같은 날짜에는 시간을 1개만 선택할 수 있어요.'

export type BookingSlotChoice = {
  id: string
  date: string
}

/**
 * 시간 슬롯 선택 토글 (예약 화면)
 *  · 이미 선택된 시간을 다시 누르면 해제
 *  · 같은 날짜의 다른 시간을 누르면 그 날짜의 기존 선택을 빼고 새 시간으로 교체
 *  · 다른 날짜의 선택은 그대로 둔다 (다른 날짜끼리는 여러 날 동시 선택 가능)
 */
export function toggleBookingSlotSelection<T extends BookingSlotChoice>(
  selectedIds: string[],
  slots: T[],
  slotId: string,
): string[] {
  if (selectedIds.includes(slotId)) return selectedIds.filter((id) => id !== slotId)
  const target = slots.find((slot) => slot.id === slotId)
  if (!target) return selectedIds
  const sameDateIds = new Set(
    slots.filter((slot) => slot.date === target.date).map((slot) => slot.id),
  )
  return [...selectedIds.filter((id) => !sameDateIds.has(id)), slotId]
}

/** 제출 방어 검증 — 같은 날짜가 2건 이상이면 그 날짜, 없으면 null */
export function findDuplicateBookingDate(slots: BookingSlotKey[]): string | null {
  const seen = new Set<string>()
  for (const slot of slots) {
    const date = String(slot.date).slice(0, 10)
    if (seen.has(date)) return date
    seen.add(date)
  }
  return null
}

/** 날짜·시간 순 정렬 (같은 시간대는 순서 유지) */
export function sortBookingSlotsByTime<T extends BookingSlotKey>(slots: T[]): T[] {
  return [...slots].sort(
    (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
  )
}

/** 2026-12-29 → 12/29(화) — 서버 타임존과 무관하게 UTC 달력일로 요일 계산 */
export function formatBookingDateShort(date: string): string {
  const match = date.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return date
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  if (Number.isNaN(weekday)) return date
  return `${month}/${day}(${WEEKDAYS[weekday]})`
}

const WHEN_MAX_CHARS = 70

/**
 * 카톡 알림·안내용 일시 문자열.
 *  · 1건: `12/29(화) 11:00` (기존과 동일)
 *  · 여러 건: `12/29(화) 11:00, 12/30(수) 14:00` — 너무 길어지면 `… 외 N건`
 */
export function formatBookingWhenList(slots: BookingSlotKey[]): string {
  const ordered = sortBookingSlotsByTime(slots).map(
    (slot) => `${formatBookingDateShort(slot.date)} ${slot.time}`,
  )
  if (ordered.length <= 1) return ordered[0] ?? ''

  let text = ''
  let shown = 0
  for (const entry of ordered) {
    const next = shown === 0 ? entry : `${text}, ${entry}`
    const isLast = shown === ordered.length - 1
    if (shown > 0 && next.length > WHEN_MAX_CHARS && !isLast) break
    text = next
    shown += 1
  }
  if (shown >= ordered.length) return text
  return `${text} 외 ${ordered.length - shown}건`
}

export type PublicBookingSlotPlan = {
  id: string
  date: string
  time: string
  capacity: number
  bookedCount: number
  status: string
}

/** 정원이 찼거나 마감된 첫 슬롯 (없으면 null) */
export function findUnavailableBookingSlot(
  slots: PublicBookingSlotPlan[],
): PublicBookingSlotPlan | null {
  return (
    slots.find((slot) => slot.status === 'full' || slot.bookedCount >= slot.capacity) ??
    null
  )
}

export function bookingSlotFullMessage(slot: BookingSlotKey): string {
  return `${formatBookingDateShort(slot.date)} ${slot.time} 시간은 정원이 마감되었습니다. 다른 시간을 선택해 주세요.`
}

export function bookingSlotTakenMessage(slot: BookingSlotKey): string {
  return `${formatBookingDateShort(slot.date)} ${slot.time} 시간이 방금 마감되었거나 다른 분이 먼저 예약했습니다. 다른 시간을 선택해 주세요.`
}

export type PublicBookingReserveDeps = {
  /** 정원 1자리 선점 시도 — bookedCount 가 그대로일 때만 +1 (성공 여부) */
  claimSlot: (slot: { id: string; bookedCount: number; capacity: number }) => Promise<boolean>
  /** 선점 되돌리기 — bookedCount 를 prevBookedCount 로 복구 */
  releaseSlot: (claim: { id: string; prevBookedCount: number }) => Promise<void>
  /** 캘린더(레슨) 등록 — 만든 레슨 id, 실패면 null */
  createLesson: (slot: { id: string; date: string; time: string }) => Promise<string | null>
  /** 롤백용 레슨 삭제 */
  deleteLesson: (lessonId: string) => Promise<void>
}

export type PublicBookingReserveResult =
  | {
      ok: true
      lessons: Array<{ slotId: string; date: string; time: string; lessonId: string }>
    }
  | { ok: false; error: string }

/**
 * 선택한 모든 슬롯을 예약한다(전부 또는 무).
 *  ① 사전 검증: 하나라도 마감이면 선점 전에 중단
 *  ② 슬롯마다 정원 선점 → 캘린더 등록
 *  ③ 도중 실패하면 만든 레슨 삭제 + 선점한 정원 복구 후 실패한 시간을 알려 준다
 */
export async function reservePublicBookingSlots(
  slots: PublicBookingSlotPlan[],
  deps: PublicBookingReserveDeps,
): Promise<PublicBookingReserveResult> {
  const ordered = sortBookingSlotsByTime(slots)

  const unavailable = findUnavailableBookingSlot(ordered)
  if (unavailable) return { ok: false, error: bookingSlotFullMessage(unavailable) }

  const claimed: Array<{ id: string; prevBookedCount: number }> = []
  const lessonIds: string[] = []
  const lessons: Array<{ slotId: string; date: string; time: string; lessonId: string }> = []

  async function rollback() {
    for (const lessonId of [...lessonIds].reverse()) {
      await deps.deleteLesson(lessonId)
    }
    for (const claim of [...claimed].reverse()) {
      await deps.releaseSlot(claim)
    }
  }

  for (const slot of ordered) {
    const claimedOk = await deps.claimSlot({
      id: slot.id,
      bookedCount: slot.bookedCount,
      capacity: slot.capacity,
    })
    if (!claimedOk) {
      await rollback()
      return { ok: false, error: bookingSlotTakenMessage(slot) }
    }
    claimed.push({ id: slot.id, prevBookedCount: slot.bookedCount })

    const lessonId = await deps.createLesson({
      id: slot.id,
      date: slot.date,
      time: slot.time,
    })
    if (!lessonId) {
      await rollback()
      return { ok: false, error: '캘린더 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.' }
    }
    lessonIds.push(lessonId)
    lessons.push({ slotId: slot.id, date: slot.date, time: slot.time, lessonId })
  }

  return { ok: true, lessons }
}

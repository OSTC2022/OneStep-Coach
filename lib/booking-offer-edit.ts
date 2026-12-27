/**
 * 예약 링크 수정 — 기존 슬롯과 바뀐 선택을 비교해 추가/삭제 계획을 만든다 (외부 의존성 0)
 *
 *  · 같은 링크(토큰)는 그대로 두고 슬롯만 바꾼다.
 *  · 예약자가 있는 슬롯(booked_count > 0 또는 예약 기록 존재)은 삭제를 거부한다(잠금).
 *  · 선택에 남아 있는 예약 슬롯은 그대로 두고, 새 (날짜·시간)만 추가, 예약 없는 빠진 슬롯만 삭제한다.
 *
 *  단위 테스트: scripts/booking-offer-edit.test.mjs (node --test, 타입 스트리핑이라 다른 모듈을 import 하지 않는다)
 */

export const MAX_BOOKING_OFFER_SLOTS = 120
export const DEFAULT_BOOKING_OFFER_CAPACITY = 4

export type BookingOfferEditExistingSlot = {
  id: string
  date: string
  time: string
  capacity: number
  bookedCount: number
  /** booking_offer_reservations 행 수 (있으면 booked_count 와 별개로 잠금 판단에 쓴다) */
  reservationCount?: number
}

export type BookingOfferEditDesiredSlot = {
  date: string
  time: string
}

export type BookingOfferSlotChangePlan =
  | {
      ok: true
      /** 새로 추가할 (날짜·시간) — 날짜·시간 순 */
      toInsert: BookingOfferEditDesiredSlot[]
      /** 삭제할 기존 슬롯 id — 예약 없는 슬롯만 */
      toDelete: string[]
      /** 그대로 유지할 기존 슬롯 id */
      keptIds: string[]
      /** 새 슬롯에 쓸 정원 — 기존 슬롯 정원을 유지하고, 없으면 기본값 */
      capacity: number
    }
  | { ok: false; error: string }

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function slotKey(date: string, time: string): string {
  return `${date}|${time}`
}

/** 시간 문자열 정리 — "9:05" → "09:05", 형식이 틀리면 null */
export function normalizeBookingEditTime(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

/** 날짜 문자열 정리 — 실제 달력에 있는 YYYY-MM-DD 만 허용, 아니면 null */
export function normalizeBookingEditDate(value: string): string | null {
  const trimmed = value.trim()
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  const d = new Date(Date.UTC(year, month - 1, day))
  if (
    Number.isNaN(d.getTime()) ||
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null
  }
  return trimmed
}

/** 2026-12-29 → 12/29(화) */
export function formatBookingEditSlotLabel(slot: BookingOfferEditDesiredSlot): string {
  const match = slot.date.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return `${slot.date} ${slot.time}`
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  if (Number.isNaN(weekday)) return `${slot.date} ${slot.time}`
  return `${month}/${day}(${WEEKDAYS[weekday]}) ${slot.time}`
}

/** 예약자가 있어 삭제하면 안 되는 슬롯인가 */
export function isBookingSlotProtected(slot: {
  bookedCount: number
  reservationCount?: number
}): boolean {
  return slot.bookedCount > 0 || (slot.reservationCount ?? 0) > 0
}

/**
 * 기존 슬롯 + 원하는 (날짜·시간) 목록 → 추가/삭제 계획.
 *  · 예약자가 있는 슬롯을 빼면 error 를 돌려주고 아무것도 바꾸지 않는다.
 */
export function planBookingOfferSlotChanges(
  existing: BookingOfferEditExistingSlot[],
  desired: BookingOfferEditDesiredSlot[],
  options?: { fallbackCapacity?: number },
): BookingOfferSlotChangePlan {
  const wanted: BookingOfferEditDesiredSlot[] = []
  const wantedKeys = new Set<string>()
  for (const raw of desired) {
    const date = normalizeBookingEditDate(raw?.date ?? '')
    const time = normalizeBookingEditTime(raw?.time ?? '')
    if (!date || !time) {
      return { ok: false, error: '날짜·시간 형식이 올바르지 않습니다.' }
    }
    const key = slotKey(date, time)
    if (wantedKeys.has(key)) continue
    wantedKeys.add(key)
    wanted.push({ date, time })
  }

  if (wanted.length === 0) {
    return { ok: false, error: '날짜·시간을 하나 이상 남겨 주세요.' }
  }
  if (wanted.length > MAX_BOOKING_OFFER_SLOTS) {
    return {
      ok: false,
      error: `슬롯이 너무 많습니다. 날짜·시간을 줄여 주세요. (최대 ${MAX_BOOKING_OFFER_SLOTS}개)`,
    }
  }
  wanted.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))

  const existingByKey = new Map<string, BookingOfferEditExistingSlot>()
  for (const slot of existing) {
    existingByKey.set(slotKey(slot.date, slot.time), slot)
  }

  const keptIds: string[] = []
  const toDelete: string[] = []
  const blocked: BookingOfferEditDesiredSlot[] = []

  for (const slot of existing) {
    const key = slotKey(slot.date, slot.time)
    if (wantedKeys.has(key)) {
      keptIds.push(slot.id)
      continue
    }
    if (isBookingSlotProtected(slot)) {
      blocked.push({ date: slot.date, time: slot.time })
      continue
    }
    toDelete.push(slot.id)
  }

  if (blocked.length > 0) {
    blocked.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    return {
      ok: false,
      error: `예약자가 있는 시간은 삭제할 수 없습니다. (${blocked
        .map(formatBookingEditSlotLabel)
        .join(', ')})`,
    }
  }

  const toInsert = wanted.filter((slot) => !existingByKey.has(slotKey(slot.date, slot.time)))

  const firstCapacity = existing.find((slot) => slot.capacity > 0)?.capacity
  const rawCapacity = options?.fallbackCapacity ?? firstCapacity ?? DEFAULT_BOOKING_OFFER_CAPACITY
  const capacity = Math.min(
    8,
    Math.max(1, Math.floor(Number.isFinite(rawCapacity) ? rawCapacity : DEFAULT_BOOKING_OFFER_CAPACITY)),
  )

  return { ok: true, toInsert, toDelete, keptIds, capacity }
}

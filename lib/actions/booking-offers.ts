'use server'

import { randomBytes } from 'node:crypto'
import { after } from 'next/server'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/actions/auth'
import {
  getInstructorForCurrentUser,
  getInstructors,
} from '@/lib/actions/instructors'
import { getLessonsForRange } from '@/lib/actions/lessons'
import { buildBookingOfferUrl } from '@/lib/booking-offer-url'
import {
  formatBookingWhenList,
  reservePublicBookingSlots,
  resolveBookingSlotIds,
  sortBookingSlotsByTime,
} from '@/lib/public-booking-multi'
import { planBookingOfferSlotChanges } from '@/lib/booking-offer-edit'
import { getLessonCalendarDisplayLine } from '@/lib/calendar-utils'
import {
  enrichLessonWithInstructorCatalog,
  resolveLessonDisplayColor,
  resolveLessonInstructorName,
} from '@/lib/instructor-colors'
import {
  isSolapiKakaoChannelReady,
  sendSolapiKakaoBookerNotify,
  sendSolapiKakaoBookingNotify,
} from '@/lib/brand-site/solapi-kakao'
import { normalizeKrPhone } from '@/lib/brand-site/solapi-sms'
import { isKakaoNotifyInstructorName } from '@/lib/lesson-instructor-kakao'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const DEFAULT_CAPACITY = 4

export type BookingOfferSlotInput = {
  date: string
  time: string
}

export type BookingOfferAppliedSlot = {
  date: string
  time: string
  bookedCount: number
}

export type BookingOfferListItem = {
  id: string
  token: string
  url: string
  note: string | null
  status: 'open' | 'closed'
  created_at: string
  openSeatCount: number
  bookedSeatCount: number
  appliedSlots: BookingOfferAppliedSlot[]
}

export type BookingOfferEditableSlot = {
  id: string
  date: string
  time: string
  capacity: number
  bookedCount: number
  status: string
  /** 예약자(신청 기록)가 있어 삭제하면 안 되는 슬롯 — 수정 시 잠금 */
  locked: boolean
}

export type BookingOfferDetail = {
  id: string
  token: string
  url: string
  note: string | null
  status: 'open' | 'closed'
  instructorId: string | null
  slots: BookingOfferEditableSlot[]
}

export type PublicBookingAttendee = {
  name: string
  age: number | null
}

export type PublicBookingSlot = {
  id: string
  date: string
  time: string
  capacity: number
  bookedCount: number
  remaining: number
  attendees: PublicBookingAttendee[]
}

export type PublicBookingOffer = {
  token: string
  note: string | null
  status: 'open' | 'closed'
  expired: boolean
  slots: PublicBookingSlot[]
}

export type CalendarDayRosterItem = {
  id: string
  time: string
  /** 캘린더와 동일: "16:00 장규현(12야구)" */
  displayLine: string
  instructorName: string | null
  color: string
  /** 공개 예약 링크로 들어온 신청 */
  fromBookingLink: boolean
}

const BOOKING_LINK_CONTENT_PREFIX = '공개 예약 링크로 신청'

function normalizeTime(value: string): string | null {
  const trimmed = value.trim()
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function normalizeDate(value: string): string | null {
  const trimmed = value.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null
  const d = new Date(`${trimmed}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  return trimmed
}

function normalizePhone(value: string): string {
  return value.replace(/\D/g, '')
}

function addOneHour(time: string): string {
  const [h, m] = time.split(':').map(Number)
  const next = (h + 1) % 24
  return `${String(next).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function makeToken(): string {
  return randomBytes(12).toString('base64url')
}

function isMissingTableError(error: { message?: string; code?: string } | null) {
  if (!error) return false
  const message = error.message?.toLowerCase() ?? ''
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    message.includes('booking_offers') ||
    message.includes('booking_offer') ||
    message.includes('could not find the table')
  )
}

const TABLE_HINT =
  '예약 링크 테이블이 없습니다. supabase/booking-offers.sql (또는 booking-offers-v2-capacity.sql) 을 실행해주세요.'

/** 특정 날짜 — 캘린더에 잡힌 회원 전부 (반복 일정 포함) */
export async function getCalendarDayRoster(
  date: string,
): Promise<{ items?: CalendarDayRosterItem[]; error?: string }> {
  await requireRole(['admin', 'instructor'])
  const day = normalizeDate(date)
  if (!day) return { error: '날짜가 올바르지 않습니다.' }

  try {
    const [lessons, instructors] = await Promise.all([
      getLessonsForRange(day, day),
      getInstructors({ isActive: true, calendar: true, limit: 80 }),
    ])

    const items: CalendarDayRosterItem[] = lessons
      .filter((lesson) => lesson.attendance_status !== 'cancelled')
      .filter((lesson) => lesson.event_type !== 'recurring_master')
      .map((lesson) => enrichLessonWithInstructorCatalog(lesson, instructors))
      .map((lesson) => {
        const instructorName = resolveLessonInstructorName(lesson, instructors)
        return {
          id: lesson.id,
          time: lesson.start_time ? String(lesson.start_time).slice(0, 5) : '--:--',
          displayLine: getLessonCalendarDisplayLine(lesson),
          instructorName: instructorName === '—' ? null : instructorName,
          color: resolveLessonDisplayColor(lesson, instructors),
          fromBookingLink: Boolean(lesson.content?.startsWith(BOOKING_LINK_CONTENT_PREFIX)),
        }
      })
      .sort((a, b) => a.time.localeCompare(b.time) || a.displayLine.localeCompare(b.displayLine, 'ko'))

    return { items }
  } catch (error) {
    console.error('getCalendarDayRoster:', error)
    return { error: '캘린더 일정을 불러오지 못했습니다.' }
  }
}

export async function createBookingOffer(input: {
  /** 날짜별 시간이 다를 수 있음 — 확정된 (date, time) 쌍 */
  slots: BookingOfferSlotInput[]
  note?: string
  capacity?: number
  instructorId?: string | null
}): Promise<{ url?: string; token?: string; error?: string }> {
  const user = await requireRole(['admin', 'instructor'])
  const capacity = Math.min(
    8,
    Math.max(1, Math.floor(input.capacity ?? DEFAULT_CAPACITY)),
  )

  const slotKey = new Set<string>()
  const slots: BookingOfferSlotInput[] = []
  for (const raw of input.slots ?? []) {
    const date = normalizeDate(raw.date)
    const time = normalizeTime(raw.time)
    if (!date || !time) continue
    const key = `${date}|${time}`
    if (slotKey.has(key)) continue
    slotKey.add(key)
    slots.push({ date, time })
  }
  slots.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))

  if (slots.length === 0) {
    return { error: '날짜·시간을 하나 이상 확정해 주세요.' }
  }
  if (slots.length > 120) {
    return { error: '슬롯이 너무 많습니다. 날짜·시간을 줄여 주세요. (최대 120개)' }
  }

  const supabase = await createClient()
  const requestedInstructorId = input.instructorId?.trim() || ''
  let instructorId: string | null = null
  if (requestedInstructorId) {
    const { data: picked } = await supabase
      .from('instructors')
      .select('id')
      .eq('id', requestedInstructorId)
      .maybeSingle()
    if (!picked) return { error: '담당 강사를 찾을 수 없습니다.' }
    instructorId = picked.id
  } else {
    const instructor = await getInstructorForCurrentUser()
    instructorId = instructor?.id ?? null
  }
  const token = makeToken()

  const { data: offer, error: offerError } = await supabase
    .from('booking_offers')
    .insert({
      token,
      created_by: user.id,
      instructor_id: instructorId,
      note: input.note?.trim() || null,
      status: 'open',
    })
    .select('id, token')
    .single()

  if (offerError || !offer) {
    if (isMissingTableError(offerError)) return { error: TABLE_HINT }
    console.error('createBookingOffer offer:', offerError)
    return { error: '예약 링크 생성에 실패했습니다.' }
  }

  const { error: slotsError } = await supabase.from('booking_offer_slots').insert(
    slots.map((slot) => ({
      offer_id: offer.id,
      slot_date: slot.date,
      start_time: slot.time,
      capacity,
      booked_count: 0,
      status: 'open',
    })),
  )

  if (slotsError) {
    await supabase.from('booking_offers').delete().eq('id', offer.id)
    if (isMissingTableError(slotsError)) return { error: TABLE_HINT }
    console.error('createBookingOffer slots:', slotsError)
    return { error: '예약 슬롯 저장에 실패했습니다.' }
  }

  revalidatePath('/dashboard/calendar')
  return { token: offer.token, url: buildBookingOfferUrl(offer.token) }
}

export async function listMyBookingOffers(): Promise<{
  items?: BookingOfferListItem[]
  error?: string
}> {
  const user = await requireRole(['admin', 'instructor'])
  const supabase = await createClient()

  const { data: offers, error } = await supabase
    .from('booking_offers')
    .select('id, token, note, status, created_at')
    .eq('created_by', user.id)
    .order('created_at', { ascending: false })
    .limit(20)

  if (error) {
    if (isMissingTableError(error)) return { error: TABLE_HINT }
    console.error('listMyBookingOffers:', error)
    return { error: '예약 링크 목록을 불러오지 못했습니다.' }
  }

  const ids = (offers ?? []).map((o) => o.id)
  const counts = new Map<
    string,
    { open: number; booked: number; appliedSlots: BookingOfferAppliedSlot[] }
  >()
  if (ids.length > 0) {
    const { data: slots } = await supabase
      .from('booking_offer_slots')
      .select('offer_id, slot_date, start_time, capacity, booked_count')
      .in('offer_id', ids)
    for (const slot of slots ?? []) {
      const current = counts.get(slot.offer_id) ?? {
        open: 0,
        booked: 0,
        appliedSlots: [],
      }
      const capacity = slot.capacity ?? DEFAULT_CAPACITY
      const booked = slot.booked_count ?? 0
      current.booked += booked
      current.open += Math.max(0, capacity - booked)
      if (booked > 0) {
        current.appliedSlots.push({
          date: slot.slot_date,
          time: String(slot.start_time).slice(0, 5),
          bookedCount: booked,
        })
      }
      counts.set(slot.offer_id, current)
    }
    for (const current of counts.values()) {
      current.appliedSlots.sort(
        (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
      )
    }
  }

  return {
    items: (offers ?? []).map((offer) => {
      const c = counts.get(offer.id) ?? { open: 0, booked: 0, appliedSlots: [] }
      return {
        id: offer.id,
        token: offer.token,
        url: buildBookingOfferUrl(offer.token),
        note: offer.note,
        status: offer.status as 'open' | 'closed',
        created_at: offer.created_at,
        openSeatCount: c.open,
        bookedSeatCount: c.booked,
        appliedSlots: c.appliedSlots,
      }
    }),
  }
}

export async function closeBookingOffer(
  offerId: string,
): Promise<{ ok?: true; error?: string }> {
  const user = await requireRole(['admin', 'instructor'])
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('booking_offers')
    .update({ status: 'closed' })
    .eq('id', offerId)
    .eq('created_by', user.id)
    .select('id')
    .maybeSingle()

  if (error) {
    if (isMissingTableError(error)) return { error: TABLE_HINT }
    return { error: '예약 링크 마감에 실패했습니다.' }
  }
  if (!data) return { error: '예약 링크를 찾을 수 없습니다.' }
  revalidatePath('/dashboard/calendar')
  return { ok: true }
}

export async function reopenBookingOffer(
  offerId: string,
): Promise<{ ok?: true; error?: string }> {
  const user = await requireRole(['admin', 'instructor'])
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('booking_offers')
    .update({ status: 'open' })
    .eq('id', offerId)
    .eq('created_by', user.id)
    .select('id')
    .maybeSingle()

  if (error) {
    if (isMissingTableError(error)) return { error: TABLE_HINT }
    return { error: '예약 링크를 다시 열지 못했습니다.' }
  }
  if (!data) return { error: '예약 링크를 찾을 수 없습니다.' }
  revalidatePath('/dashboard/calendar')
  return { ok: true }
}

/** 예약 링크 보내기 상자 — 이전에 보낸 링크 불러와 수정하기 (본인 링크만) */
export async function getBookingOfferDetail(
  offerId: string,
): Promise<{ offer?: BookingOfferDetail; error?: string }> {
  const user = await requireRole(['admin', 'instructor'])
  const id = offerId?.trim()
  if (!id) return { error: '예약 링크를 찾을 수 없습니다.' }
  const supabase = await createClient()

  const { data: offer, error } = await supabase
    .from('booking_offers')
    .select('id, token, note, status, instructor_id')
    .eq('id', id)
    .eq('created_by', user.id)
    .maybeSingle()

  if (error) {
    if (isMissingTableError(error)) return { error: TABLE_HINT }
    console.error('getBookingOfferDetail offer:', error)
    return { error: '예약 링크를 불러오지 못했습니다.' }
  }
  if (!offer) return { error: '예약 링크를 찾을 수 없습니다.' }

  const { data: slots, error: slotsError } = await supabase
    .from('booking_offer_slots')
    .select('id, slot_date, start_time, capacity, booked_count, status')
    .eq('offer_id', offer.id)
    .order('slot_date', { ascending: true })
    .order('start_time', { ascending: true })

  if (slotsError) {
    if (isMissingTableError(slotsError)) return { error: TABLE_HINT }
    console.error('getBookingOfferDetail slots:', slotsError)
    return { error: '예약 시간을 불러오지 못했습니다.' }
  }

  const slotIds = (slots ?? []).map((slot) => slot.id)
  const reservationCounts = new Map<string, number>()
  if (slotIds.length > 0) {
    const { data: reservations, error: reservationsError } = await supabase
      .from('booking_offer_reservations')
      .select('slot_id')
      .in('slot_id', slotIds)
    if (reservationsError) {
      console.error('getBookingOfferDetail reservations:', reservationsError)
    }
    for (const row of reservations ?? []) {
      reservationCounts.set(row.slot_id, (reservationCounts.get(row.slot_id) ?? 0) + 1)
    }
  }

  return {
    offer: {
      id: offer.id,
      token: offer.token,
      url: buildBookingOfferUrl(offer.token),
      note: offer.note,
      status: offer.status as 'open' | 'closed',
      instructorId: offer.instructor_id ?? null,
      slots: (slots ?? []).map((slot) => {
        const bookedCount = slot.booked_count ?? 0
        const reservationCount = reservationCounts.get(slot.id) ?? 0
        return {
          id: slot.id,
          date: slot.slot_date,
          time: String(slot.start_time).slice(0, 5),
          capacity: slot.capacity ?? DEFAULT_CAPACITY,
          bookedCount,
          status: String(slot.status ?? 'open'),
          locked: bookedCount > 0 || reservationCount > 0,
        }
      }),
    },
  }
}

/**
 * 예약 링크 수정 저장 — 같은 링크(token) 주소는 그대로 두고
 * 메모·담당 강사·날짜/시간 슬롯을 바꾼다.
 *  · 예약자가 있는 슬롯은 삭제할 수 없다(서버에서도 거부).
 *  · 새로 고른 (날짜·시간)은 추가, 선택에서 빠지고 예약이 없는 슬롯은 삭제한다.
 */
export async function updateBookingOffer(input: {
  offerId: string
  slots: BookingOfferSlotInput[]
  note?: string
  instructorId?: string | null
  capacity?: number
}): Promise<{ ok?: true; token?: string; url?: string; error?: string }> {
  const user = await requireRole(['admin', 'instructor'])
  const offerId = input.offerId?.trim()
  if (!offerId) return { error: '예약 링크를 찾을 수 없습니다.' }

  const supabase = await createClient()
  const { data: offer, error: offerError } = await supabase
    .from('booking_offers')
    .select('id, token, note, instructor_id, status')
    .eq('id', offerId)
    .eq('created_by', user.id)
    .maybeSingle()

  if (offerError) {
    if (isMissingTableError(offerError)) return { error: TABLE_HINT }
    console.error('updateBookingOffer offer:', offerError)
    return { error: '예약 링크 수정에 실패했습니다.' }
  }
  if (!offer) return { error: '예약 링크를 찾을 수 없습니다.' }

  const requestedInstructorId = input.instructorId?.trim() || ''
  let nextInstructorId: string | null = null
  if (requestedInstructorId) {
    const { data: picked } = await supabase
      .from('instructors')
      .select('id')
      .eq('id', requestedInstructorId)
      .maybeSingle()
    if (!picked) return { error: '담당 강사를 찾을 수 없습니다.' }
    nextInstructorId = picked.id
  }

  const { data: existingRows, error: slotsError } = await supabase
    .from('booking_offer_slots')
    .select('id, slot_date, start_time, capacity, booked_count, status')
    .eq('offer_id', offer.id)

  if (slotsError) {
    if (isMissingTableError(slotsError)) return { error: TABLE_HINT }
    console.error('updateBookingOffer slots:', slotsError)
    return { error: '예약 시간을 불러오지 못했습니다.' }
  }

  const existingIds = (existingRows ?? []).map((row) => row.id)
  const reservationCounts = new Map<string, number>()
  if (existingIds.length > 0) {
    const { data: reservations, error: reservationsError } = await supabase
      .from('booking_offer_reservations')
      .select('slot_id')
      .in('slot_id', existingIds)
    if (reservationsError) {
      console.error('updateBookingOffer reservations:', reservationsError)
      return { error: '예약 현황을 확인하지 못해 수정을 취소했습니다. 잠시 후 다시 시도해 주세요.' }
    }
    for (const row of reservations ?? []) {
      reservationCounts.set(row.slot_id, (reservationCounts.get(row.slot_id) ?? 0) + 1)
    }
  }

  const plan = planBookingOfferSlotChanges(
    (existingRows ?? []).map((row) => ({
      id: row.id,
      date: row.slot_date,
      time: String(row.start_time).slice(0, 5),
      capacity: row.capacity ?? DEFAULT_CAPACITY,
      bookedCount: row.booked_count ?? 0,
      reservationCount: reservationCounts.get(row.id) ?? 0,
    })),
    input.slots ?? [],
    { fallbackCapacity: input.capacity },
  )
  if (!plan.ok) return { error: plan.error }

  const prevNote = offer.note ?? null
  const prevInstructorId = offer.instructor_id ?? null
  const nextNote = input.note?.trim() || null

  // ① 메모·담당 강사 먼저 저장 (실패하면 슬롯은 그대로)
  const { error: updateOfferError } = await supabase
    .from('booking_offers')
    .update({ note: nextNote, instructor_id: nextInstructorId })
    .eq('id', offer.id)
    .eq('created_by', user.id)
  if (updateOfferError) {
    console.error('updateBookingOffer update offer:', updateOfferError)
    return { error: '예약 링크 수정에 실패했습니다.' }
  }

  const revertOffer = async () => {
    const { error } = await supabase
      .from('booking_offers')
      .update({ note: prevNote, instructor_id: prevInstructorId })
      .eq('id', offer.id)
      .eq('created_by', user.id)
    if (error) console.error('updateBookingOffer revert offer:', error)
  }

  // ② 새 슬롯 추가
  let insertedIds: string[] = []
  if (plan.toInsert.length > 0) {
    const { data: inserted, error: insertError } = await supabase
      .from('booking_offer_slots')
      .insert(
        plan.toInsert.map((slot) => ({
          offer_id: offer.id,
          slot_date: slot.date,
          start_time: slot.time,
          capacity: plan.capacity,
          booked_count: 0,
          status: 'open',
        })),
      )
      .select('id')

    if (insertError) {
      if (isMissingTableError(insertError)) return { error: TABLE_HINT }
      await revertOffer()
      console.error('updateBookingOffer insert:', insertError)
      return {
        error:
          insertError.code === '23505'
            ? '이미 같은 날짜·시간이 있어 추가하지 못했습니다. 새로고침 후 다시 시도해 주세요.'
            : '새 시간을 추가하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      }
    }
    insertedIds = (inserted ?? []).map((row) => row.id)
  }

  // ③ 선택에서 빠진 미예약 슬롯 삭제
  if (plan.toDelete.length > 0) {
    const { error: deleteError } = await supabase
      .from('booking_offer_slots')
      .delete()
      .eq('offer_id', offer.id)
      .in('id', plan.toDelete)
    if (deleteError) {
      console.error('updateBookingOffer delete:', deleteError)
      if (insertedIds.length > 0) {
        const { error: rollbackError } = await supabase
          .from('booking_offer_slots')
          .delete()
          .eq('offer_id', offer.id)
          .in('id', insertedIds)
        if (rollbackError) console.error('updateBookingOffer rollback insert:', rollbackError)
      }
      await revertOffer()
      return { error: '선택을 뺀 시간을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.' }
    }
  }

  revalidatePath('/dashboard/calendar')
  return { ok: true, token: offer.token, url: buildBookingOfferUrl(offer.token) }
}

export async function getPublicBookingOffer(
  token: string,
): Promise<PublicBookingOffer | null> {
  const trimmed = token?.trim()
  if (!trimmed) return null

  const admin = createServiceRoleClient()
  const { data: offer, error } = await admin
    .from('booking_offers')
    .select('id, token, note, status, expires_at')
    .eq('token', trimmed)
    .maybeSingle()

  if (error || !offer) {
    if (error && !isMissingTableError(error)) {
      console.error('getPublicBookingOffer:', error)
    }
    return null
  }

  const expired = Boolean(
    offer.expires_at && new Date(offer.expires_at).getTime() < Date.now(),
  )

  const { data: slots } = await admin
    .from('booking_offer_slots')
    .select('id, slot_date, start_time, capacity, booked_count, status')
    .eq('offer_id', offer.id)
    .order('slot_date', { ascending: true })
    .order('start_time', { ascending: true })

  const visible = (slots ?? [])
    .map((slot) => {
      const capacity = slot.capacity ?? DEFAULT_CAPACITY
      const bookedCount = slot.booked_count ?? 0
      const remaining = Math.max(0, capacity - bookedCount)
      return {
        id: slot.id,
        date: slot.slot_date,
        time: String(slot.start_time).slice(0, 5),
        capacity,
        bookedCount,
        remaining,
        attendees: [],
      }
    })
    .filter(() => offer.status === 'open' && !expired)

  return {
    token: offer.token,
    note: offer.note,
    status: offer.status as 'open' | 'closed',
    expired,
    slots: visible,
  }
}

export type PublicBookingBookedSlot = {
  date: string
  time: string
  bookedAt: string
  bookedAtShort: string
}

export async function submitPublicBooking(input: {
  token: string
  /** 기존 1건 예약 — 하위 호환용 */
  slotId?: string
  /** 여러 날짜·시간 한 번에 예약 (2건 이상) */
  slotIds?: string[]
  name: string
  phone: string
  age?: string
}): Promise<{
  ok?: true
  error?: string
  /** 첫 번째 예약 시간 — 기존 1건 응답과 호환 */
  booked?: PublicBookingBookedSlot
  /** 선택한 모든 예약 시간 — 날짜·시간 순 */
  bookedSlots?: PublicBookingBookedSlot[]
  reservationId?: string
  reservationIds?: string[]
}> {
  const token = input.token?.trim()
  const name = input.name?.trim() ?? ''
  const phoneRaw = input.phone?.trim() ?? ''
  const phone = normalizePhone(phoneRaw)
  const ageRaw = input.age?.trim() ?? ''
  const age = ageRaw ? Number(ageRaw.replace(/[^\d]/g, '')) : null

  if (!token) return { error: '잘못된 예약 링크입니다.' }
  const resolvedSlotIds = resolveBookingSlotIds(input.slotId, input.slotIds)
  if ('error' in resolvedSlotIds) return { error: resolvedSlotIds.error }
  const slotIds = resolvedSlotIds.ids
  if (!name || name.length > 40) return { error: '이름을 올바르게 입력해 주세요.' }
  if (phone.length < 10 || phone.length > 11) {
    return { error: '연락처를 올바르게 입력해 주세요.' }
  }
  if (ageRaw && (age == null || Number.isNaN(age) || age < 1 || age > 100)) {
    return { error: '나이(만)를 올바르게 입력해 주세요.' }
  }

  const admin = createServiceRoleClient()

  const { data: offer, error: offerError } = await admin
    .from('booking_offers')
    .select('id, status, expires_at, created_by, instructor_id')
    .eq('token', token)
    .maybeSingle()

  if (offerError) {
    if (isMissingTableError(offerError)) return { error: TABLE_HINT }
    console.error('submitPublicBooking offer:', offerError)
    return { error: '예약 처리 중 오류가 발생했습니다.' }
  }
  if (!offer) return { error: '예약 링크를 찾을 수 없습니다.' }
  if (offer.status !== 'open') return { error: '마감된 예약 링크입니다.' }
  if (offer.expires_at && new Date(offer.expires_at).getTime() < Date.now()) {
    return { error: '만료된 예약 링크입니다.' }
  }

  // 선택한 슬롯 전부를 이 링크(offer) 소속으로 한 번에 읽는다 — 다른 링크의 슬롯 id 가 섞여도 걸러진다
  const { data: slotRows, error: slotsError } = await admin
    .from('booking_offer_slots')
    .select('id, offer_id, slot_date, start_time, capacity, booked_count, status')
    .eq('offer_id', offer.id)
    .in('id', slotIds)

  if (slotsError) {
    console.error('submitPublicBooking slots:', slotsError)
    return { error: '예약 처리 중 오류가 발생했습니다.' }
  }

  const slotById = new Map((slotRows ?? []).map((row) => [row.id, row]))
  if (slotIds.some((id) => !slotById.has(id))) {
    return { error: '선택한 시간을 찾을 수 없습니다.' }
  }

  const slotPlans = sortBookingSlotsByTime(
    slotIds.map((id) => {
      const row = slotById.get(id)!
      return {
        id: row.id,
        date: row.slot_date,
        time: String(row.start_time).slice(0, 5),
        capacity: row.capacity ?? DEFAULT_CAPACITY,
        bookedCount: row.booked_count ?? 0,
        status: String(row.status ?? 'open'),
      }
    }),
  )

  const bookedNow = new Date()
  const bookedAtLabel = bookedNow.toLocaleTimeString('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const bookedAtShort = (() => {
    const d = new Date(
      bookedNow.toLocaleString('en-US', { timeZone: 'Asia/Seoul' }),
    )
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    const hh = String(d.getHours()).padStart(2, '0')
    const min = String(d.getMinutes()).padStart(2, '0')
    return `${mm}/${dd}/${hh}:${min}`
  })()
  const calendarTitle =
    age != null
      ? `${name}(${age}/${phoneRaw}/${bookedAtLabel})`
      : `${name}(${phoneRaw}/${bookedAtLabel})`
  const content = ['공개 예약 링크로 신청', `이름: ${name}`, `연락처: ${phoneRaw}`]
    .concat(age != null ? [`나이(만): ${age}`] : [])
    .join('\n')

  // 정원 선점 → 캘린더(레슨) 등록. 하나라도 실패하면 이번 요청으로 만든 것 모두 롤백한다.
  const reserved = await reservePublicBookingSlots(slotPlans, {
    claimSlot: async (slot) => {
      const { data: claimed, error } = await admin
        .from('booking_offer_slots')
        .update({
          booked_count: slot.bookedCount + 1,
          status: slot.bookedCount + 1 >= slot.capacity ? 'full' : 'open',
        })
        .eq('id', slot.id)
        .eq('booked_count', slot.bookedCount)
        .lt('booked_count', slot.capacity)
        .select('id')
        .maybeSingle()
      if (error) console.error('submitPublicBooking claim:', error)
      return Boolean(claimed)
    },
    releaseSlot: async (claim) => {
      const { error } = await admin
        .from('booking_offer_slots')
        .update({ booked_count: claim.prevBookedCount, status: 'open' })
        .eq('id', claim.id)
        .eq('booked_count', claim.prevBookedCount + 1)
      if (error) console.error('submitPublicBooking release:', error)
    },
    createLesson: async (slot) => {
      const { data: lesson, error } = await admin
        .from('lessons')
        .insert({
          member_id: null,
          instructor_id: offer.instructor_id,
          lesson_date: slot.date,
          start_time: slot.time,
          end_time: addOneHour(slot.time),
          lesson_type: 'individual',
          title: calendarTitle,
          content,
          attendance_status: 'present',
          session_deducted: false,
          created_by: offer.created_by,
        })
        .select('id')
        .single()
      if (error || !lesson) {
        console.error('submitPublicBooking lesson:', error)
        return null
      }
      return lesson.id
    },
    deleteLesson: async (lessonId) => {
      const { error } = await admin.from('lessons').delete().eq('id', lessonId)
      if (error) console.error('submitPublicBooking rollback lesson:', error)
    },
  })

  if (!reserved.ok) return { error: reserved.error }

  const bookedSlots: PublicBookingBookedSlot[] = reserved.lessons.map((lesson) => ({
    date: lesson.date,
    time: lesson.time,
    bookedAt: bookedAtLabel,
    bookedAtShort,
  }))

  const { data: reservations, error: reservationError } = await admin
    .from('booking_offer_reservations')
    .insert(
      reserved.lessons.map((lesson) => ({
        slot_id: lesson.slotId,
        booked_name: name,
        booked_phone: phoneRaw,
        booked_age: age,
        lesson_id: lesson.lessonId,
      })),
    )
    .select('id')

  if (reservationError) {
    console.error('submitPublicBooking reservation:', reservationError)
    // 정원·레슨은 이미 반영됨 — 예약자 목록만 실패해도 캘린더는 유지
  }

  // 카톡 알림 (실패해도 예약은 유지). void 로 두면 응답 후 함수가 멈춰 발송이 끊기므로 after 로 보낸다.
  // 여러 건이어도 알림은 한 번만 — 일시에 선택한 시간 전체를 나열한다.
  after(async () => {
    try {
      await notifyPublicBooking({
        slots: bookedSlots.map((slot) => ({ date: slot.date, time: slot.time })),
        name,
        phone: phoneRaw,
        age,
        instructorId: offer.instructor_id,
      })
    } catch (error) {
      console.error('notifyPublicBooking:', error)
    }
  })

  revalidatePath('/dashboard/calendar')
  const reservationIds = (reservations ?? []).map((row) => row.id)
  return {
    ok: true,
    booked: bookedSlots[0],
    bookedSlots,
    reservationId: reservationIds[0],
    reservationIds,
  }
}

async function notifyPublicBooking(input: {
  slots: Array<{ date: string; time: string }>
  name: string
  phone: string
  age: number | null
  instructorId: string | null
}) {
  const when = formatBookingWhenList(input.slots)
  const ageLabel = input.age != null ? `만${input.age}세` : '-'
  const payload = {
    when,
    name: input.name,
    ageLabel,
    phone: input.phone,
  }

  const centerPhone = normalizeKrPhone(process.env.BRAND_INQUIRY_SMS_TO ?? '')
  const bookerPhone = normalizeKrPhone(input.phone)
  // Solapi 는 같은 수신번호로 짧은 시간에 반복 발송하면 400(반복 발송 거부)으로 막는다.
  // 그래서 이번 예약 알림에서는 번호당 한 번만 보낸다(예: 대표 번호로 직접 테스트 예약한 경우).
  const notifiedPhones = new Set<string>()

  // 카카오톡만 (문자 대체 없음). 실패해도 예약 자체는 이미 완료된 상태다.
  if (isSolapiKakaoChannelReady()) {
    // ① 예약자 본인 — 자신이 예약한 날짜·시간·이름
    if (bookerPhone.length >= 10) {
      notifiedPhones.add(bookerPhone)
      const bookerKakao = await sendSolapiKakaoBookerNotify(payload)
      if (!bookerKakao.ok) {
        console.error('notifyPublicBooking 예약자 kakao:', bookerKakao.error)
      }
    }

    // ② 센터(대표) — 예약자 번호가 센터 번호와 같으면 위 예약자 알림이 같은 템플릿으로 이미 나갔다
    if (centerPhone.length >= 10 && !notifiedPhones.has(centerPhone)) {
      notifiedPhones.add(centerPhone)
      const kakao = await sendSolapiKakaoBookingNotify(payload)
      if (!kakao.ok) {
        console.error('notifyPublicBooking 센터 kakao:', kakao.error)
      }
    } else if (centerPhone.length < 10) {
      console.warn('notifyPublicBooking: BRAND_INQUIRY_SMS_TO 미설정 — 센터 알림 생략')
    }
  } else {
    console.warn(
      'notifyPublicBooking: 카카오 미설정 — SOLAPI_KAKAO_PF_ID 를 Solapi 카카오 채널 연동 후 넣어 주세요.',
    )
  }

  // ③ 담당 강사 (카카오 알림 대상 강사만 — 이교직은 알림 없음)
  if (!input.instructorId || !isSolapiKakaoChannelReady()) return

  const admin = createServiceRoleClient()
  const { data: instructor } = await admin
    .from('instructors')
    .select('name, phone')
    .eq('id', input.instructorId)
    .maybeSingle()

  if (!instructor || !isKakaoNotifyInstructorName(instructor.name)) return

  const coachPhone = normalizeKrPhone(instructor.phone ?? '')
  if (coachPhone.length < 10) {
    console.warn(`notifyPublicBooking: ${instructor.name} 강사 연락처가 없습니다.`)
    return
  }

  if (notifiedPhones.has(coachPhone)) return

  const coachKakao = await sendSolapiKakaoBookingNotify({
    ...payload,
    toPhone: coachPhone,
  })
  if (!coachKakao.ok) {
    console.error(`notifyPublicBooking ${instructor.name} kakao:`, coachKakao.error)
  }
}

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
import { getLessonCalendarDisplayLine } from '@/lib/calendar-utils'
import {
  enrichLessonWithInstructorCatalog,
  resolveLessonDisplayColor,
  resolveLessonInstructorName,
} from '@/lib/instructor-colors'
import {
  isSolapiKakaoChannelReady,
  isSolapiKakaoConfigured,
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

export async function submitPublicBooking(input: {
  token: string
  slotId: string
  name: string
  phone: string
  age?: string
}): Promise<{
  ok?: true
  error?: string
  booked?: {
    date: string
    time: string
    bookedAt: string
    bookedAtShort: string
  }
  reservationId?: string
}> {
  const token = input.token?.trim()
  const slotId = input.slotId?.trim()
  const name = input.name?.trim() ?? ''
  const phoneRaw = input.phone?.trim() ?? ''
  const phone = normalizePhone(phoneRaw)
  const ageRaw = input.age?.trim() ?? ''
  const age = ageRaw ? Number(ageRaw.replace(/[^\d]/g, '')) : null

  if (!token || !slotId) return { error: '잘못된 예약 링크입니다.' }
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

  const { data: slot, error: slotError } = await admin
    .from('booking_offer_slots')
    .select('id, offer_id, slot_date, start_time, capacity, booked_count, status')
    .eq('id', slotId)
    .eq('offer_id', offer.id)
    .maybeSingle()

  if (slotError || !slot) {
    return { error: '선택한 시간을 찾을 수 없습니다.' }
  }

  const capacity = slot.capacity ?? DEFAULT_CAPACITY
  const bookedCount = slot.booked_count ?? 0
  if (slot.status === 'full' || bookedCount >= capacity) {
    return { error: '정원이 마감된 시간입니다. 다른 시간을 선택해 주세요.' }
  }

  const startTime = String(slot.start_time).slice(0, 5)
  const endTime = addOneHour(startTime)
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

  const { data: claimed, error: claimError } = await admin
    .from('booking_offer_slots')
    .update({
      booked_count: bookedCount + 1,
      status: bookedCount + 1 >= capacity ? 'full' : 'open',
    })
    .eq('id', slot.id)
    .eq('booked_count', bookedCount)
    .lt('booked_count', capacity)
    .select('id')
    .maybeSingle()

  if (claimError || !claimed) {
    return { error: '정원이 마감되었거나 다른 분이 먼저 예약했습니다.' }
  }

  const { data: lesson, error: lessonError } = await admin
    .from('lessons')
    .insert({
      member_id: null,
      instructor_id: offer.instructor_id,
      lesson_date: slot.slot_date,
      start_time: startTime,
      end_time: endTime,
      lesson_type: 'individual',
      title: calendarTitle,
      content,
      attendance_status: 'present',
      session_deducted: false,
      created_by: offer.created_by,
    })
    .select('id')
    .single()

  if (lessonError || !lesson) {
    await admin
      .from('booking_offer_slots')
      .update({
        booked_count: bookedCount,
        status: 'open',
      })
      .eq('id', slot.id)
    console.error('submitPublicBooking lesson:', lessonError)
    return { error: '캘린더 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.' }
  }

  const { data: reservation, error: reservationError } = await admin
    .from('booking_offer_reservations')
    .insert({
      slot_id: slot.id,
      booked_name: name,
      booked_phone: phoneRaw,
      booked_age: age,
      lesson_id: lesson.id,
    })
    .select('id')
    .maybeSingle()

  if (reservationError) {
    console.error('submitPublicBooking reservation:', reservationError)
    // 정원·레슨은 이미 반영됨 — 예약자 목록만 실패해도 캘린더는 유지
  }

  // 카톡 알림 (실패해도 예약은 유지). void 로 두면 응답 후 함수가 멈춰 발송이 끊기므로 after 로 보낸다.
  after(async () => {
    try {
      await notifyStaffPublicBooking({
        date: slot.slot_date,
        time: startTime,
        name,
        phone: phoneRaw,
        age,
        instructorId: offer.instructor_id,
      })
    } catch (error) {
      console.error('notifyStaffPublicBooking:', error)
    }
  })

  revalidatePath('/dashboard/calendar')
  return {
    ok: true,
    booked: {
      date: slot.slot_date,
      time: startTime,
      bookedAt: bookedAtLabel,
      bookedAtShort,
    },
    reservationId: reservation?.id,
  }
}

function formatStaffNotifyDate(date: string): string {
  const d = new Date(`${date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return date
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getMonth() + 1}/${d.getDate()}(${week})`
}

async function notifyStaffPublicBooking(input: {
  date: string
  time: string
  name: string
  phone: string
  age: number | null
  instructorId: string | null
}) {
  const when = `${formatStaffNotifyDate(input.date)} ${input.time}`
  const ageLabel = input.age != null ? `만${input.age}세` : '-'
  const payload = {
    when,
    name: input.name,
    ageLabel,
    phone: input.phone,
  }

  // 카카오톡만 (문자 대체 없음)
  if (isSolapiKakaoConfigured()) {
    const kakao = await sendSolapiKakaoBookingNotify(payload)
    if (!kakao.ok) {
      console.error('notifyStaffPublicBooking kakao:', kakao.error)
    }
  } else {
    console.warn(
      'notifyStaffPublicBooking: 카카오 미설정 — SOLAPI_KAKAO_PF_ID 를 Solapi 카카오 채널 연동 후 넣어 주세요.',
    )
  }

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
    console.warn(`notifyStaffPublicBooking: ${instructor.name} 강사 연락처가 없습니다.`)
    return
  }

  const centerPhone = normalizeKrPhone(process.env.BRAND_INQUIRY_SMS_TO ?? '')
  if (coachPhone === centerPhone) return

  const coachKakao = await sendSolapiKakaoBookingNotify({
    ...payload,
    toPhone: coachPhone,
  })
  if (!coachKakao.ok) {
    console.error(`notifyStaffPublicBooking ${instructor.name} kakao:`, coachKakao.error)
  }
}

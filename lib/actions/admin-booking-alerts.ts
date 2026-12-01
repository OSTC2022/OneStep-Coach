'use server'

import { getCurrentUser } from '@/lib/actions/auth'
import { createStaffDataClient } from '@/lib/supabase/staff-data-client'

export type AdminBookingAlert = {
  id: string
  name: string
  slotLabel: string
  pressedAtShort: string
  bookedAt: string
}

function formatSlotLabel(date: string, time: string): string {
  const d = new Date(`${date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return `${date} ${time}`
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${week}) ${time}`
}

function formatPressedAtShort(iso: string): string {
  const d = new Date(
    new Date(iso).toLocaleString('en-US', { timeZone: 'Asia/Seoul' }),
  )
  if (Number.isNaN(d.getTime())) return ''
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${mm}/${dd}/${hh}:${min}`
}

/** 관리자 전용 — 최근 공개 예약 신청 */
export async function getAdminBookingAlerts(): Promise<AdminBookingAlert[]> {
  const user = await getCurrentUser()
  if (!user || user.role !== 'admin') return []

  try {
    const supabase = await createStaffDataClient()
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const { data, error } = await supabase
      .from('booking_offer_reservations')
      .select(
        'id, booked_name, booked_at, booking_offer_slots(slot_date, start_time)',
      )
      .gte('booked_at', since)
      .order('booked_at', { ascending: false })
      .limit(10)

    if (error) {
      console.error('getAdminBookingAlerts:', error)
      return []
    }

    return (data ?? []).map((row) => {
      const slotRaw = row.booking_offer_slots
      const slot = Array.isArray(slotRaw) ? slotRaw[0] : slotRaw
      const date = slot?.slot_date ? String(slot.slot_date) : ''
      const time = slot?.start_time
        ? String(slot.start_time).slice(0, 5)
        : '--:--'
      return {
        id: row.id,
        name: row.booked_name,
        slotLabel: date ? formatSlotLabel(date, time) : time,
        pressedAtShort: formatPressedAtShort(row.booked_at),
        bookedAt: row.booked_at,
      }
    })
  } catch (error) {
    console.error('getAdminBookingAlerts:', error)
    return []
  }
}

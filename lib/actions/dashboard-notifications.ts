'use server'

import { listPendingAccounts } from '@/lib/actions/auth-registration'
import { getCurrentUser } from '@/lib/actions/auth'
import { listPendingGoogleSyncLessons } from '@/lib/google-calendar/sync'
import { createStaffDataClient } from '@/lib/supabase/staff-data-client'

export type DashboardNotification = {
  id: string
  title: string
  description: string
  href: string
  createdAt: string
}

function formatBookingDate(date: string, time: string): string {
  const d = new Date(`${date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return `${date} ${time}`
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getMonth() + 1}/${d.getDate()}(${week}) ${time}`
}

export async function getDashboardNotifications(): Promise<DashboardNotification[]> {
  const user = await getCurrentUser()
  if (!user) return []

  const notifications: DashboardNotification[] = []

  if (user.role === 'admin' || user.role === 'instructor') {
    try {
      const supabase = await createStaffDataClient()
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const { data: reservations, error } = await supabase
        .from('booking_offer_reservations')
        .select(
          'id, booked_name, booked_age, booked_phone, booked_at, booking_offer_slots(slot_date, start_time)',
        )
        .gte('booked_at', since)
        .order('booked_at', { ascending: false })
        .limit(30)

      if (error) {
        console.error('getDashboardNotifications bookings:', error)
      } else {
        for (const row of reservations ?? []) {
          const slotRaw = row.booking_offer_slots
          const slot = Array.isArray(slotRaw) ? slotRaw[0] : slotRaw
          const date = slot?.slot_date ? String(slot.slot_date) : ''
          const time = slot?.start_time
            ? String(slot.start_time).slice(0, 5)
            : '--:--'
          const age =
            typeof row.booked_age === 'number' ? `만${row.booked_age}세` : null
          const when = date ? formatBookingDate(date, time) : time
          notifications.push({
            id: `booking-offer:${row.id}`,
            title: '예약 링크 신청',
            description: [when, row.booked_name, age, row.booked_phone]
              .filter(Boolean)
              .join(' · '),
            href: '/dashboard/calendar',
            createdAt: row.booked_at,
          })
        }
      }
    } catch (error) {
      console.error('getDashboardNotifications bookings:', error)
    }
  }

  if (user.role === 'admin') {
    const pending = await listPendingAccounts()
    for (const account of pending) {
      notifications.push({
        id: `pending-approval:${account.id}`,
        title: '가입 승인 대기',
        description: `${account.full_name || account.email || '신규 사용자'} · ${account.roleLabel}`,
        href: '/dashboard/settings',
        createdAt: account.created_at,
      })
    }

    const pendingLessons = await listPendingGoogleSyncLessons(20)
    for (const lesson of pendingLessons) {
      const timeLabel = lesson.start_time?.slice(0, 5) ?? '시간 미정'
      notifications.push({
        id: `google-sync-pending:${lesson.id}`,
        title: '구글 캘린더 회원 미연결',
        description: `${lesson.title ?? '제목 없음'} · ${lesson.lesson_date} ${timeLabel}`,
        href: '/dashboard/calendar',
        createdAt: lesson.created_at,
      })
    }
  }

  return notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

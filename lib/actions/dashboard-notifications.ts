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

function calendarNotificationHref(input: {
  date?: string | null
  memberId?: string | null
  memberName?: string | null
}): string {
  const params = new URLSearchParams()
  const date = input.date?.trim().slice(0, 10)
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) params.set('date', date)
  const memberId = input.memberId?.trim()
  if (memberId) params.set('member', memberId)
  else {
    const name = input.memberName?.trim()
    if (name) params.set('q', name)
  }
  const query = params.toString()
  return query ? `/dashboard/calendar?${query}` : '/dashboard/calendar'
}

export async function getDashboardNotifications(): Promise<DashboardNotification[]> {
  const user = await getCurrentUser()
  if (!user) return []

  const notifications: DashboardNotification[] = []

  if (user.role === 'admin') {
    try {
      const supabase = await createStaffDataClient()
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const { data: reservations, error } = await supabase
        .from('booking_offer_reservations')
        .select(
          'id, booked_name, booked_age, booked_phone, booked_at, lesson_id, booking_offer_slots(slot_date, start_time)',
        )
        .gte('booked_at', since)
        .order('booked_at', { ascending: false })
        .limit(30)

      if (error) {
        console.error('getDashboardNotifications bookings:', error)
      } else {
        const lessonIds = (reservations ?? [])
          .map((row) => (row.lesson_id ? String(row.lesson_id) : ''))
          .filter(Boolean)
        const memberByLessonId = new Map<string, string>()
        if (lessonIds.length > 0) {
          const { data: lessonRows } = await supabase
            .from('lessons')
            .select('id, member_id')
            .in('id', lessonIds)
          for (const lesson of lessonRows ?? []) {
            if (lesson.member_id) memberByLessonId.set(String(lesson.id), String(lesson.member_id))
          }
        }

        for (const row of reservations ?? []) {
          const slotRaw = row.booking_offer_slots
          const slot = Array.isArray(slotRaw) ? slotRaw[0] : slotRaw
          const date = slot?.slot_date ? String(slot.slot_date).slice(0, 10) : ''
          const time = slot?.start_time
            ? String(slot.start_time).slice(0, 5)
            : '--:--'
          const age =
            typeof row.booked_age === 'number' ? `만${row.booked_age}세` : null
          const when = date ? formatBookingDate(date, time) : time
          const lessonId = row.lesson_id ? String(row.lesson_id) : ''
          notifications.push({
            id: `booking-offer:${row.id}`,
            title: '예약 링크 신청',
            description: [when, row.booked_name, age, row.booked_phone]
              .filter(Boolean)
              .join(' · '),
            href: calendarNotificationHref({
              date,
              memberId: lessonId ? memberByLessonId.get(lessonId) : null,
              memberName: row.booked_name,
            }),
            createdAt: row.booked_at,
          })
        }
      }
    } catch (error) {
      console.error('getDashboardNotifications bookings:', error)
    }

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
        href: calendarNotificationHref({
          date: lesson.lesson_date,
          memberId: lesson.member_id,
          memberName: lesson.title,
        }),
        createdAt: lesson.created_at,
      })
    }
  }

  return notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

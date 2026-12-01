'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ListChecks, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getInstructors } from '@/lib/actions/instructors'
import type { Instructor, User } from '@/lib/types'

const TRIGGER = 'h-8 shrink-0 text-xs'

function ToolbarFallback({ label }: { label: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={TRIGGER}
      disabled
    >
      <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
      {label}
    </Button>
  )
}

const LessonStatusMemoBoard = dynamic(
  () =>
    import('@/components/lesson-status/lesson-status-memo-board').then(
      (m) => m.LessonStatusMemoBoard,
    ),
  { ssr: false, loading: () => <ToolbarFallback label="알림장" /> },
)

const BookingOfferToolbarButton = dynamic(
  () =>
    import('@/components/dashboard/booking-offer-dialog').then(
      (m) => m.BookingOfferToolbarButton,
    ),
  { ssr: false, loading: () => <ToolbarFallback label="예약 링크" /> },
)

const CoachDayShareToolbarButton = dynamic(
  () =>
    import('@/components/dashboard/coach-day-share-dialog').then(
      (m) => m.CoachDayShareToolbarButton,
    ),
  { ssr: false, loading: () => <ToolbarFallback label="오늘 수업 공유" /> },
)

const RunningScheduleToolbarButton = dynamic(
  () =>
    import('@/components/dashboard/running-schedule-toolbar-button').then(
      (m) => m.RunningScheduleToolbarButton,
    ),
  { ssr: false, loading: () => <ToolbarFallback label="러닝 스케줄" /> },
)

/** 관리자·강사 전역 상단 — 알림장 / 예약·공유(관리자) / 러닝 / 수업현황 */
export function StaffHeaderToolbar({ user }: { user: User }) {
  const pathname = usePathname()
  const isAdmin = user.role === 'admin'
  const isStaff = isAdmin || user.role === 'instructor'
  const [instructors, setInstructors] = useState<Instructor[]>([])
  // 수업현황 페이지에는 자체 알림장이 있어 헤더 중복을 피함
  const hideHeaderMemo = pathname?.startsWith('/dashboard/lesson-status')

  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    void getInstructors({ isActive: true, calendar: true, limit: 80 })
      .then((list) => {
        if (!cancelled) setInstructors(list)
      })
      .catch(() => {
        if (!cancelled) setInstructors([])
      })
    return () => {
      cancelled = true
    }
  }, [isAdmin])

  if (!isStaff) return null

  return (
    <div className="flex max-w-full shrink-0 items-center gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {!hideHeaderMemo ? (
        <LessonStatusMemoBoard
          triggerClassName={TRIGGER}
          persistOpen={false}
        />
      ) : null}
      {isAdmin ? (
        <>
          <BookingOfferToolbarButton triggerClassName={TRIGGER} />
          <CoachDayShareToolbarButton
            triggerClassName={TRIGGER}
            instructors={instructors}
          />
        </>
      ) : null}
      <RunningScheduleToolbarButton triggerClassName={TRIGGER} />
      <Link href="/dashboard/lesson-status">
        <Button type="button" variant="outline" size="sm" className={TRIGGER}>
          <ListChecks className="mr-1 h-3.5 w-3.5" />
          수업현황
        </Button>
      </Link>
    </div>
  )
}

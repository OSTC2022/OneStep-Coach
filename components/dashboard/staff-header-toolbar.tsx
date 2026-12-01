'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ListChecks, Loader2, NotebookPen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { getInstructors } from '@/lib/actions/instructors'
import { buildLessonStatusEntryPath } from '@/lib/lesson-status-date'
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
  const isAdmin = user.role === 'admin'
  const isStaff = isAdmin || user.role === 'instructor'
  const [instructors, setInstructors] = useState<Instructor[]>([])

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
      {/* 헤더 인라인 다이얼로그는 페이지 크래시를 유발 → 수업현황에서 연다 */}
      <Link href={`${buildLessonStatusEntryPath()}&memo=1`}>
        <Button type="button" variant="outline" size="sm" className={TRIGGER}>
          <NotebookPen className="mr-1 h-3.5 w-3.5" />
          알림장
        </Button>
      </Link>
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

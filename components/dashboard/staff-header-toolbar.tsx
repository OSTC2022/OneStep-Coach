'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ListChecks, Loader2, NotebookPen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StaffToolbarErrorBoundary } from '@/components/dashboard/staff-toolbar-error-boundary'
import { getInstructors } from '@/lib/actions/instructors'
import type { Instructor, User } from '@/lib/types'
import { cn } from '@/lib/utils'

const TRIGGER = 'h-8 shrink-0 text-xs'

function ToolbarFallback({ label }: { label: string }) {
  return (
    <Button type="button" variant="outline" size="sm" className={TRIGGER} disabled>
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

/** 클릭 전까지 알림장 청크를 로드하지 않음 — 초기 메뉴 이동을 막지 않음 */
function LazyMemoBoardButton({ className }: { className?: string }) {
  const [active, setActive] = useState(false)

  useEffect(() => {
    // hover 시 미리 받아 두면 첫 클릭 체감이 좋아짐
    void import('@/components/lesson-status/lesson-status-memo-board')
  }, [])

  if (!active) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(TRIGGER, className)}
        onPointerEnter={() => {
          void import('@/components/lesson-status/lesson-status-memo-board')
        }}
        onClick={() => setActive(true)}
      >
        <NotebookPen className="mr-1 h-3.5 w-3.5" />
        알림장
      </Button>
    )
  }

  return (
    <StaffToolbarErrorBoundary fallbackLabel="알림장">
      <LessonStatusMemoBoard
        triggerClassName={cn(TRIGGER, className)}
        persistOpen={false}
        defaultOpen
      />
    </StaffToolbarErrorBoundary>
  )
}

/** 관리자·강사 전역 상단 */
export function StaffHeaderToolbar({ user }: { user: User }) {
  const pathname = usePathname()
  const isAdmin = user.role === 'admin'
  const isStaff = isAdmin || user.role === 'instructor'
  const [instructors, setInstructors] = useState<Instructor[]>([])
  const [coachReady, setCoachReady] = useState(false)
  const hideHeaderMemo = pathname?.startsWith('/dashboard/lesson-status')

  useEffect(() => {
    if (!isAdmin || !coachReady) return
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
  }, [isAdmin, coachReady])

  if (!isStaff) return null

  return (
    <div className="flex max-w-full shrink-0 items-center gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {!hideHeaderMemo ? <LazyMemoBoardButton /> : null}

      {isAdmin ? (
        <StaffToolbarErrorBoundary fallbackLabel="예약 링크">
          <BookingOfferToolbarButton triggerClassName={TRIGGER} />
        </StaffToolbarErrorBoundary>
      ) : null}

      {isAdmin ? (
        coachReady ? (
          <StaffToolbarErrorBoundary fallbackLabel="오늘 수업 공유">
            <CoachDayShareToolbarButton
              triggerClassName={TRIGGER}
              instructors={instructors}
            />
          </StaffToolbarErrorBoundary>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={TRIGGER}
            onClick={() => setCoachReady(true)}
          >
            오늘 수업 공유
          </Button>
        )
      ) : null}

      <StaffToolbarErrorBoundary fallbackLabel="러닝 스케줄">
        <RunningScheduleToolbarButton triggerClassName={TRIGGER} />
      </StaffToolbarErrorBoundary>

      <Link href="/dashboard/lesson-status" prefetch={false}>
        <Button type="button" variant="outline" size="sm" className={TRIGGER}>
          <ListChecks className="mr-1 h-3.5 w-3.5" />
          수업현황
        </Button>
      </Link>
    </div>
  )
}

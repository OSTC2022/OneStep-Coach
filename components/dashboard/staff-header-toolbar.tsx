'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ListChecks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LessonStatusMemoBoard } from '@/components/lesson-status/lesson-status-memo-board'
import { BookingOfferToolbarButton } from '@/components/dashboard/booking-offer-dialog'
import { CoachDayShareToolbarButton } from '@/components/dashboard/coach-day-share-dialog'
import { RunningScheduleToolbarButton } from '@/components/dashboard/running-schedule-toolbar-button'
import { getInstructors } from '@/lib/actions/instructors'
import type { Instructor, User } from '@/lib/types'

const TRIGGER = 'h-8 shrink-0 text-xs'

/** 관리자·강사 전역 상단 — 알림장 / 예약·공유(관리자) / 러닝 / 수업현황 */
export function StaffHeaderToolbar({ user }: { user: User }) {
  const isAdmin = user.role === 'admin'
  const isStaff = isAdmin || user.role === 'instructor'
  const [instructors, setInstructors] = useState<Instructor[]>([])

  useEffect(() => {
    if (!isAdmin) return
    let cancelled = false
    void getInstructors({ isActive: true, calendar: true, limit: 80 }).then(
      (list) => {
        if (!cancelled) setInstructors(list)
      },
    )
    return () => {
      cancelled = true
    }
  }, [isAdmin])

  if (!isStaff) return null

  return (
    <div className="flex max-w-full shrink-0 items-center gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <LessonStatusMemoBoard
        triggerClassName={TRIGGER}
        persistOpen={false}
      />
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

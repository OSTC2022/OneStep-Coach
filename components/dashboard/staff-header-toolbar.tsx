'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Loader2,
  NotebookPen,
  Pencil,
  RotateCcw,
  Share2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StaffToolbarErrorBoundary } from '@/components/dashboard/staff-toolbar-error-boundary'
import { getInstructorForCurrentUser, getInstructors } from '@/lib/actions/instructors'
import {
  STAFF_TOOLBAR_DEFAULT_ORDER,
  moveStaffToolbarItem,
  readStaffToolbarOrder,
  writeStaffToolbarOrder,
  type StaffToolbarItemId,
} from '@/lib/staff-toolbar-order'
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
  { ssr: false, loading: () => <ToolbarFallback label="메모장" /> },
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

/** 클릭 전까지 메모장 청크를 로드하지 않음 — 초기 메뉴 이동을 막지 않음 */
function LazyMemoBoardButton({ className }: { className?: string }) {
  const [active, setActive] = useState(false)

  useEffect(() => {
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
        메모장
      </Button>
    )
  }

  return (
    <StaffToolbarErrorBoundary fallbackLabel="메모장">
      <LessonStatusMemoBoard
        triggerClassName={cn(TRIGGER, className)}
        triggerLabel="메모장"
        persistOpen={false}
        defaultOpen
      />
    </StaffToolbarErrorBoundary>
  )
}

/** 첫 화면부터 아이콘 표시 · 클릭 한 번에 다이얼로그 오픈 */
function LazyCoachDayShareButton({
  className,
  currentUserName,
}: {
  className?: string
  currentUserName?: string | null
}) {
  const [active, setActive] = useState(false)
  const [instructors, setInstructors] = useState<Instructor[]>([])
  const [currentInstructorId, setCurrentInstructorId] = useState<string | null>(null)

  useEffect(() => {
    void import('@/components/dashboard/coach-day-share-dialog')
  }, [])

  useEffect(() => {
    if (!active) return
    let cancelled = false
    void Promise.all([
      getInstructors({ isActive: true, calendar: true, limit: 80 }),
      getInstructorForCurrentUser(),
    ])
      .then(([list, current]) => {
        if (cancelled) return
        setInstructors(list)
        setCurrentInstructorId(current?.id ?? null)
      })
      .catch(() => {
        if (!cancelled) {
          setInstructors([])
          setCurrentInstructorId(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [active])

  if (!active) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(TRIGGER, className)}
        onPointerEnter={() => {
          void import('@/components/dashboard/coach-day-share-dialog')
        }}
        onClick={() => setActive(true)}
      >
        <Share2 className="mr-1 h-3.5 w-3.5" />
        오늘 수업 공유
      </Button>
    )
  }

  return (
    <StaffToolbarErrorBoundary fallbackLabel="오늘 수업 공유">
      <CoachDayShareToolbarButton
        triggerClassName={cn(TRIGGER, className)}
        instructors={instructors}
        currentInstructorId={currentInstructorId}
        currentUserName={currentUserName}
        defaultOpen
      />
    </StaffToolbarErrorBoundary>
  )
}

function roleToolbarIds(isAdmin: boolean): StaffToolbarItemId[] {
  return STAFF_TOOLBAR_DEFAULT_ORDER.filter((id) => {
    if (id === 'booking' || id === 'today-share') return isAdmin
    return true
  })
}

function toolbarItemLabel(id: StaffToolbarItemId) {
  if (id === 'calendar') return '캘린더'
  if (id === 'lesson-status') return '수업현황'
  if (id === 'running-schedule') return '러닝 스케줄'
  if (id === 'booking') return '예약 링크'
  if (id === 'today-share') return '오늘 수업 공유'
  return '메모장'
}

function applyDisplayedOrder(
  full: StaffToolbarItemId[],
  displayed: StaffToolbarItemId[],
): StaffToolbarItemId[] {
  const shown = new Set(displayed)
  let index = 0
  return full.map((id) => (shown.has(id) ? displayed[index++] : id))
}

/** 관리자·강사 전역 상단 */
export function StaffHeaderToolbar({ user }: { user: User }) {
  const pathname = usePathname()
  const isAdmin = user.role === 'admin'
  const isStaff = isAdmin || user.role === 'instructor'
  const hideHeaderMemo = Boolean(pathname?.startsWith('/dashboard/lesson-status'))
  const roleIds = useMemo(() => roleToolbarIds(isAdmin), [isAdmin])
  const [order, setOrder] = useState<StaffToolbarItemId[]>(roleIds)
  const [editMode, setEditMode] = useState(false)
  const [dragId, setDragId] = useState<StaffToolbarItemId | null>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0 })

  useEffect(() => {
    setOrder(readStaffToolbarOrder(user.id, roleIds))
  }, [user.id, roleIds])

  useEffect(() => {
    if (!editMode) return
    function updatePanelPosition() {
      const rect = anchorRef.current?.getBoundingClientRect()
      if (!rect) return
      const width = 224
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
      setPanelPos({ top: rect.bottom + 8, left })
    }
    updatePanelPosition()
    window.addEventListener('resize', updatePanelPosition)
    window.addEventListener('scroll', updatePanelPosition, true)
    return () => {
      window.removeEventListener('resize', updatePanelPosition)
      window.removeEventListener('scroll', updatePanelPosition, true)
    }
  }, [editMode])

  if (!isStaff) return null

  function persist(next: StaffToolbarItemId[]) {
    setOrder(next)
    writeStaffToolbarOrder(user.id, next)
  }

  function renderItem(id: StaffToolbarItemId) {
    if (id === 'calendar') {
      return (
        <Link href="/dashboard/calendar" prefetch={false}>
          <Button type="button" variant="outline" size="sm" className={TRIGGER}>
            <CalendarDays className="mr-1 h-3.5 w-3.5" />
            캘린더
          </Button>
        </Link>
      )
    }
    if (id === 'lesson-status') {
      return (
        <Link href="/dashboard/lesson-status" prefetch={false}>
          <Button type="button" variant="outline" size="sm" className={TRIGGER}>
            <ListChecks className="mr-1 h-3.5 w-3.5" />
            수업현황
          </Button>
        </Link>
      )
    }
    if (id === 'running-schedule') {
      return (
        <StaffToolbarErrorBoundary fallbackLabel="러닝 스케줄">
          <RunningScheduleToolbarButton triggerClassName={TRIGGER} />
        </StaffToolbarErrorBoundary>
      )
    }
    if (id === 'booking') {
      return (
        <StaffToolbarErrorBoundary fallbackLabel="예약 링크">
          <BookingOfferToolbarButton triggerClassName={TRIGGER} />
        </StaffToolbarErrorBoundary>
      )
    }
    if (id === 'today-share') {
      return <LazyCoachDayShareButton currentUserName={user.full_name} />
    }
    return <LazyMemoBoardButton />
  }

  const visibleOrder = order.filter((id) => {
    if (!roleIds.includes(id)) return false
    if (hideHeaderMemo && id === 'memo') return false
    return true
  })

  return (
    <div ref={anchorRef} className="relative flex shrink-0 items-center gap-1">
      {visibleOrder.map((id) => (
        <div key={id} className={cn(editMode && 'pointer-events-none')}>
          {renderItem(id)}
        </div>
      ))}

      <Button
        type="button"
        variant={editMode ? 'secondary' : 'ghost'}
        size="icon"
        className="h-7 w-7"
        aria-label={editMode ? '상단바 배치 편집 닫기' : '상단바 배치 편집'}
        aria-expanded={editMode}
        onClick={() => setEditMode((open) => !open)}
      >
        {editMode ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
      </Button>

      {editMode && typeof document !== 'undefined'
        ? createPortal(
        <div
          className="fixed z-[80] w-56 rounded-md border border-border bg-popover p-2 text-popover-foreground shadow-md"
          style={{ top: panelPos.top, left: panelPos.left }}
        >
          <p className="px-1 pb-2 text-xs text-muted-foreground">화살표로 상단바 순서를 바꿉니다.</p>
          <div className="flex flex-col gap-1">
            {visibleOrder.map((id, index) => (
              <div
                key={id}
                draggable
                onDragStart={() => setDragId(id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  if (!dragId || dragId === id) return
                  const from = visibleOrder.indexOf(dragId)
                  const to = visibleOrder.indexOf(id)
                  if (from < 0 || to < 0) return
                  const next = [...visibleOrder]
                  const [moved] = next.splice(from, 1)
                  next.splice(to, 0, moved)
                  persist(applyDisplayedOrder(order, next))
                  setDragId(null)
                }}
                onDragEnd={() => setDragId(null)}
                className={cn(
                  'flex items-center gap-1 rounded-md border border-border/70 px-1 py-0.5',
                  dragId === id && 'opacity-60',
                )}
              >
                <span className="min-w-0 flex-1 truncate px-1 text-xs">{toolbarItemLabel(id)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  disabled={index === 0}
                  aria-label={`${toolbarItemLabel(id)} 왼쪽으로 이동`}
                  onClick={() =>
                    persist(applyDisplayedOrder(order, moveStaffToolbarItem(visibleOrder, id, -1)))
                  }
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  disabled={index === visibleOrder.length - 1}
                  aria-label={`${toolbarItemLabel(id)} 오른쪽으로 이동`}
                  onClick={() =>
                    persist(applyDisplayedOrder(order, moveStaffToolbarItem(visibleOrder, id, 1)))
                  }
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-2 h-7 w-full text-xs"
            onClick={() => persist([...roleIds])}
          >
            <RotateCcw className="mr-1 h-3.5 w-3.5" />
            기본 순서
          </Button>
        </div>,
        document.body,
      )
        : null}
    </div>
  )
}

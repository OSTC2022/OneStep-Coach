'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  getDateColorClass,
  getWeekdayHeaderColorClass,
  isKoreanHoliday,
  WEEKDAY_LABELS_MON_START,
} from '@/lib/korean-holidays'
import {
  getMonthGridDates,
  isSameDay,
  isSameMonth,
  sortLessonsByTimeThenColor,
  toDateKey,
  type CalendarMemberSearchItem,
  type LessonEditAnchor,
} from '@/lib/calendar-utils'
import { resolveLessonDisplayColor } from '@/lib/instructor-colors'
import type { Instructor, Lesson } from '@/lib/types'
import { MonthDayPanel } from './month-day-panel'
import { CalendarPanelResizeHandle } from './calendar-panel-resize-handle'
import { Button } from '@/components/ui/button'
import { useCalendarPanelSplit } from '@/lib/calendar-panel-split'
import { useIsMobileViewport } from '@/hooks/use-min-md'
import {
  resolveCalendarSwipeDirection,
  shouldCancelCalendarSwipe,
} from '@/lib/calendar-swipe'

import type { MemoQuickAddPayload } from './month-memo-input'

interface MonthViewProps {
  currentDate: Date
  selectedDate: Date
  onSelectDate: (date: Date) => void
  /** `<` `>` 버튼과 동일한 이전(-1)/다음(1) 달 이동 핸들러 */
  onNavigate?: (direction: -1 | 1) => void
  lessons: Lesson[]
  instructors: Instructor[]
  members: CalendarMemberSearchItem[]
  onMemoSubmit: (payload: MemoQuickAddPayload) => Promise<{ error?: string } | void>
  onLessonEdit?: (lesson: Lesson, anchor?: LessonEditAnchor) => void
  onLessonActivate?: (
    lesson: Lesson,
    anchor?: LessonEditAnchor,
    options?: { altKey?: boolean },
  ) => void
  onLessonLineUpdate?: (lesson: Lesson, line: string) => Promise<void>
  onPrepareLessonEdit?: (lesson: Lesson) => Promise<Lesson | null>
  isLessonSelected?: (lessonId: string) => boolean
  onClearLessonSelection?: () => void
}

const WEEKDAY_LABELS = WEEKDAY_LABELS_MON_START
const MAX_LINES = 3
const LINE_HEIGHT = 2
const COLLAPSE_BAR_PX = 36
const WEEKDAY_HEADER_PX = 24
/** 날짜 숫자만 보일 최소 높이 (고무줄로 여기까지 축소 가능) */
const MIN_WEEK_ROW_PX = 20
const MIN_BOTTOM_PX = 160
const MIN_BOTTOM_PX_MOBILE = 160
const DEFAULT_BOTTOM_PX = 420
const DEFAULT_BOTTOM_PX_MOBILE = 420
const RESIZE_HANDLE_PX = 20
/** 스와이프 직후 날짜 칸 클릭(선택 변경) 억제 시간(ms) */
const SWIPE_CLICK_SUPPRESS_MS = 350

export function MonthView({
  currentDate,
  selectedDate,
  onSelectDate,
  onNavigate,
  lessons,
  instructors,
  members,
  onMemoSubmit,
  onLessonEdit,
  onLessonActivate,
  onLessonLineUpdate,
  onPrepareLessonEdit,
  isLessonSelected,
  onClearLessonSelection,
}: MonthViewProps) {
  const isMobile = useIsMobileViewport()
  const [gridExpanded, setGridExpanded] = useState(true)
  const containerRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const swipeRef = useRef<{
    pointerId: number
    x: number
    y: number
    tracking: boolean
  } | null>(null)
  const activePointersRef = useRef<Set<number>>(new Set())
  const lastSwipeAtRef = useRef(0)

  const navigateBySwipe = useCallback(
    (direction: -1 | 1) => {
      if (!onNavigate) return
      lastSwipeAtRef.current = Date.now()
      onNavigate(direction)
      // 짧은 슬라이드 힌트 — transform/opacity만 사용해 레이아웃 흔들림(CLS) 없음
      const el = gridRef.current
      if (
        el &&
        typeof el.animate === 'function' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        el.animate(
          [
            {
              opacity: 0.4,
              transform: `translateX(${direction === 1 ? 16 : -16}px)`,
            },
            { opacity: 1, transform: 'translateX(0)' },
          ],
          { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        )
      }
    },
    [onNavigate],
  )

  const handleGridPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    // window pointerdown 리스너보다 먼저 실행될 수 있어 여기서도 기록한다
    activePointersRef.current.add(e.pointerId)
    // 핀치 줌 등 멀티터치는 무시
    if (activePointersRef.current.size > 1) {
      swipeRef.current = null
      return
    }
    if (e.pointerType === 'mouse' && e.button !== 0) {
      swipeRef.current = null
      return
    }
    swipeRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      tracking: true,
    }
  }, [])

  // 그리드 밖으로 포인터가 나가도 pointerup/cancel을 놓치지 않도록 window에서 추적한다
  useEffect(() => {
    const finishSwipe = (
      pointerId: number,
      clientX: number,
      clientY: number,
      canceled: boolean,
    ) => {
      activePointersRef.current.delete(pointerId)
      const swipe = swipeRef.current
      if (!swipe || swipe.pointerId !== pointerId) return
      swipeRef.current = null
      if (canceled || !swipe.tracking) return
      if (activePointersRef.current.size > 0) return
      const direction = resolveCalendarSwipeDirection(
        clientX - swipe.x,
        clientY - swipe.y,
      )
      if (direction) navigateBySwipe(direction)
    }

    const onPointerDown = (e: PointerEvent) => {
      activePointersRef.current.add(e.pointerId)
      const swipe = swipeRef.current
      // 다른 손가락이 추가로 내려오면 멀티터치(핀치 등)로 보고 취소한다
      if (swipe && swipe.pointerId !== e.pointerId) {
        swipe.tracking = false
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const swipe = swipeRef.current
      if (!swipe || swipe.pointerId !== e.pointerId || !swipe.tracking) return
      // 세로 스크롤이 뚜렷하게 우세해지면 이번 제스처는 스와이프로 보지 않는다
      if (shouldCancelCalendarSwipe(e.clientX - swipe.x, e.clientY - swipe.y)) {
        swipe.tracking = false
      }
    }

    const onPointerUp = (e: PointerEvent) =>
      finishSwipe(e.pointerId, e.clientX, e.clientY, false)
    const onPointerCancel = (e: PointerEvent) =>
      finishSwipe(e.pointerId, e.clientX, e.clientY, true)

    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [navigateBySwipe])

  const gridDates = getMonthGridDates(currentDate)
  const weeks = useMemo(
    () =>
      Array.from({ length: gridDates.length / 7 }, (_, i) =>
        gridDates.slice(i * 7, i * 7 + 7),
      ),
    [gridDates],
  )

  const visibleWeeks = useMemo(() => {
    if (gridExpanded) return weeks
    const selectedKey = toDateKey(selectedDate)
    const week = weeks.find((days) => days.some((d) => toDateKey(d) === selectedKey))
    return week ? [week] : weeks.slice(0, 1)
  }, [gridExpanded, weeks, selectedDate])

  const minCalendarGridPx = useMemo(() => {
    if (!gridExpanded) return 0
    return WEEKDAY_HEADER_PX + visibleWeeks.length * MIN_WEEK_ROW_PX + 4
  }, [gridExpanded, visibleWeeks.length])

  const minTopPx = useMemo(() => {
    if (!gridExpanded) return 0
    return COLLAPSE_BAR_PX + minCalendarGridPx + RESIZE_HANDLE_PX
  }, [gridExpanded, minCalendarGridPx])

  const { bottomPx, isDragging, handleProps } = useCalendarPanelSplit(
    containerRef,
    {
      storageKey: 'month-v2',
      defaultBottomPx: isMobile ? DEFAULT_BOTTOM_PX_MOBILE : DEFAULT_BOTTOM_PX,
      minBottomPx: isMobile ? MIN_BOTTOM_PX_MOBILE : MIN_BOTTOM_PX,
      minTopPx,
    },
  )

  const lessonsByDate = useMemo(() => {
    const map = new Map<string, Lesson[]>()
    for (const lesson of lessons) {
      const key = lesson.lesson_date
      const group = map.get(key) ?? []
      group.push(lesson)
      map.set(key, group)
    }
    for (const [key, group] of map.entries()) {
      map.set(key, sortLessonsByTimeThenColor(group, instructors))
    }
    return map
  }, [lessons, instructors])

  const today = new Date()

  const monthCalendarGrid = (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div
        className="grid shrink-0 grid-cols-7 border-b border-border bg-muted/30"
        style={{ height: WEEKDAY_HEADER_PX }}
      >
        {WEEKDAY_LABELS.map((label, i) => (
          <div
            key={label}
            className={cn(
              'flex items-center justify-center text-[10px] font-medium md:text-xs',
              getWeekdayHeaderColorClass(i),
            )}
          >
            {label}
          </div>
        ))}
      </div>

      <div
        ref={gridRef}
        data-month-calendar-grid
        className="grid min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain"
        style={{
          gridTemplateRows: `repeat(${visibleWeeks.length}, minmax(${MIN_WEEK_ROW_PX}px, 1fr))`,
          touchAction: 'pan-y',
        }}
        onPointerDown={handleGridPointerDown}
      >
        {visibleWeeks.map((week, wi) => (
          <div
            key={wi}
            className="grid min-h-0 grid-cols-7 border-b border-border last:border-b-0"
            style={{ minHeight: MIN_WEEK_ROW_PX }}
          >
            {week.map((date) => {
              const dateKey = toDateKey(date)
              const dayLessons = lessonsByDate.get(dateKey) ?? []
              const inMonth = isSameMonth(date, currentDate)
              const isToday = isSameDay(date, today)
              const isSelected = isSameDay(date, selectedDate)
              const isHoliday = isKoreanHoliday(date)
              const dateColor = getDateColorClass(date, { muted: !inMonth })

              return (
                <button
                  key={dateKey}
                  type="button"
                  className={cn(
                    'flex h-full min-h-0 flex-col overflow-hidden border-r border-border p-0 text-left last:border-r-0',
                    !inMonth && 'bg-muted/20',
                    isToday && !isSelected && 'bg-primary/5',
                    isSelected && 'bg-primary/10 ring-1 ring-inset ring-primary/50',
                  )}
                  onClick={() => {
                    // 스와이프 직후 발생하는 클릭으로 선택 날짜가 바뀌지 않게 한다
                    if (Date.now() - lastSwipeAtRef.current < SWIPE_CLICK_SUPPRESS_MS) {
                      return
                    }
                    onSelectDate(date)
                  }}
                >
                  <div className="flex h-5 shrink-0 items-center justify-center gap-0.5">
                    <span
                      className={cn(
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-medium tabular-nums leading-none md:h-[18px] md:w-[18px] md:text-[11px]',
                        !isSelected && !isToday && dateColor,
                        isToday && !isSelected && 'ring-1 ring-primary/40',
                        isSelected && 'bg-primary text-primary-foreground',
                      )}
                    >
                      {format(date, 'd')}
                    </span>
                    {isHoliday && !isSelected && (
                      <span className="hidden shrink-0 text-[7px] font-medium text-red-500 sm:inline">
                        휴
                      </span>
                    )}
                  </div>

                  <div className="flex min-h-0 flex-1 flex-col justify-end gap-px overflow-hidden px-0.5 pb-px">
                    {dayLessons.slice(0, MAX_LINES).map((lesson) => (
                      <span
                        key={lesson.id}
                        className="block w-full shrink-0 rounded-full"
                        style={{
                          height: LINE_HEIGHT,
                          backgroundColor: resolveLessonDisplayColor(lesson, instructors),
                          opacity:
                            lesson.attendance_status === 'cancelled' ? 0.35 : 1,
                        }}
                      />
                    ))}
                    {dayLessons.length > MAX_LINES && (
                      <span
                        className="block w-full shrink-0 rounded-full bg-muted-foreground/35"
                        style={{ height: LINE_HEIGHT }}
                      />
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )

  const dayPanel = (
    <MonthDayPanel
      selectedDate={selectedDate}
      lessons={lessons}
      instructors={instructors}
      members={members}
      onLessonActivate={(lesson, options) =>
        onLessonActivate?.(lesson, undefined, options)
      }
      onLessonEdit={(lesson) => onLessonEdit?.(lesson)}
      onLessonLineUpdate={onLessonLineUpdate}
      onPrepareLessonEdit={onPrepareLessonEdit}
      onMemoSubmit={onMemoSubmit}
      isLessonSelected={isLessonSelected}
    />
  )

  return (
    <div
      ref={containerRef}
      className={cn(
        'flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-card',
        isDragging && 'select-none',
      )}
    >
      <div className="flex shrink-0 items-center justify-center border-b border-border bg-muted/20 py-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1 text-[11px] text-muted-foreground"
          onClick={() => setGridExpanded((prev) => !prev)}
        >
          {gridExpanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              달력 접기
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              달력 펼치기
            </>
          )}
        </Button>
      </div>

      {gridExpanded ? (
        <>
          <div
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
            style={{
              flex: `1 1 ${minCalendarGridPx}px`,
              minHeight: minCalendarGridPx,
            }}
          >
            {monthCalendarGrid}
          </div>

          <CalendarPanelResizeHandle isDragging={isDragging} {...handleProps} />

          <div
            className="flex min-h-0 shrink-0 flex-col overflow-hidden"
            style={{
              height: bottomPx,
              flex: `0 1 ${bottomPx}px`,
              maxHeight: `calc(100% - ${minTopPx}px)`,
            }}
          >
            {dayPanel}
          </div>
        </>
      ) : (
        <>
          <div
            className="flex shrink-0 flex-col overflow-hidden"
            style={{
              height: WEEKDAY_HEADER_PX + MIN_WEEK_ROW_PX + 4,
            }}
          >
            {monthCalendarGrid}
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{dayPanel}</div>
        </>
      )}
    </div>
  )
}

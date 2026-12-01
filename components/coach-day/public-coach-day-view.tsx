'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type {
  PublicCoachDayLesson,
  PublicCoachDayShare,
} from '@/lib/actions/coach-day-shares'
import { cn } from '@/lib/utils'

const ALL_DATES = '__all__'
const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const

function toDateValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatKoreanDate(value: string): string {
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${week})`
}

function parseDateValue(value: string): { year: number; month: number } | null {
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  return { year: d.getFullYear(), month: d.getMonth() }
}

/** 월요일 시작 월 그리드 */
function buildMonthDays(year: number, monthIndex: number): Array<string | null> {
  const first = new Date(year, monthIndex, 1)
  const mondayOffset = (first.getDay() + 6) % 7
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cells: Array<string | null> = []
  for (let i = 0; i < mondayOffset; i += 1) cells.push(null)
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(toDateValue(new Date(year, monthIndex, day)))
  }
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

function LessonDayBlock({
  date,
  lessons,
  showDateHeading,
}: {
  date: string
  lessons: PublicCoachDayLesson[]
  showDateHeading?: boolean
}) {
  const byTime = useMemo(() => {
    const map = new Map<string, PublicCoachDayLesson[]>()
    for (const lesson of lessons) {
      const list = map.get(lesson.time) ?? []
      list.push(lesson)
      map.set(lesson.time, list)
    }
    return Array.from(map.entries())
  }, [lessons])

  return (
    <div>
      {showDateHeading ? (
        <p className="mb-2 text-sm font-semibold text-zinc-600">
          {formatKoreanDate(date)}
        </p>
      ) : null}

      {lessons.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-200 px-3 py-6 text-center text-sm text-zinc-500">
          이 날짜에 등록된 수업이 없습니다.
        </p>
      ) : (
        <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {byTime.map(([time, timeLessons]) => (
            <div key={`${date}-${time}`} className="px-3 py-3">
              <p className="mb-2 text-xs font-semibold tabular-nums text-zinc-500">
                {time}
                <span className="ml-1 font-normal">· {timeLessons.length}명</span>
              </p>
              <ul className="space-y-1.5">
                {timeLessons.map((lesson) => (
                  <li key={lesson.id} className="flex items-center gap-2.5">
                    <span
                      className="h-4 w-1 shrink-0 rounded-full"
                      style={{ backgroundColor: lesson.color }}
                      aria-hidden
                    />
                    <span className="min-w-0 truncate text-[15px] font-medium">
                      {lesson.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function PublicCoachDayView({ share }: { share: PublicCoachDayShare }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [activeDate, setActiveDate] = useState(ALL_DATES)

  const dates = useMemo(
    () => (share.shareDates.length > 0 ? share.shareDates : [share.shareDate]),
    [share.shareDates, share.shareDate],
  )

  const selectableDates = useMemo(() => new Set(dates), [dates])

  const initialMonth = useMemo(() => {
    const first = dates[0] ? parseDateValue(dates[0]) : null
    if (first) return first
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  }, [dates])

  const [viewMonth, setViewMonth] = useState(initialMonth)

  const monthBounds = useMemo(() => {
    const parsed = dates
      .map(parseDateValue)
      .filter((v): v is { year: number; month: number } => v != null)
    if (parsed.length === 0) return { min: initialMonth, max: initialMonth }
    let min = parsed[0]
    let max = parsed[0]
    for (const item of parsed) {
      const key = item.year * 12 + item.month
      if (key < min.year * 12 + min.month) min = item
      if (key > max.year * 12 + max.month) max = item
    }
    return { min, max }
  }, [dates, initialMonth])

  const canPrevMonth =
    viewMonth.year * 12 + viewMonth.month > monthBounds.min.year * 12 + monthBounds.min.month
  const canNextMonth =
    viewMonth.year * 12 + viewMonth.month < monthBounds.max.year * 12 + monthBounds.max.month

  const monthCells = useMemo(
    () => buildMonthDays(viewMonth.year, viewMonth.month),
    [viewMonth],
  )

  const lessonsByDate = useMemo(() => {
    const map = new Map<string, PublicCoachDayLesson[]>()
    for (const date of dates) map.set(date, [])
    for (const lesson of share.lessons) {
      const list = map.get(lesson.date) ?? []
      list.push(lesson)
      map.set(lesson.date, list)
    }
    return map
  }, [share.lessons, dates])

  const showAll = activeDate === ALL_DATES
  const activeLessons = showAll ? [] : (lessonsByDate.get(activeDate) ?? [])

  if (share.status === 'closed') {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">공유 마감</h1>
        <p className="mt-2 text-sm text-zinc-600">
          이 수업 공유 링크는 마감되었습니다.
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-xl border bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            수업 시간표 · {share.instructorName} 선생님
          </h1>
          <p className="mt-1 text-sm font-medium text-zinc-700">
            ONE STEP TRAINING CENTER
          </p>
          <p className="mt-0.5 text-sm text-zinc-600">
            날짜를 고른 뒤 수업을 확인해 주세요.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          disabled={pending}
          onClick={() => startTransition(() => router.refresh())}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          <span className="ml-1.5">새로고침</span>
        </Button>
      </div>

      {share.note ? (
        <p className="mt-3 rounded-md bg-zinc-100 px-3 py-2 text-sm text-zinc-700">
          {share.note}
        </p>
      ) : null}

      <div className="mt-5 space-y-3">
        <button
          type="button"
          onClick={() => setActiveDate(ALL_DATES)}
          className={cn(
            'w-full rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors',
            showAll
              ? 'border-zinc-900 bg-zinc-900 text-white'
              : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-400',
          )}
        >
          전체 보기
        </button>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">날짜</p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!canPrevMonth}
                onClick={() =>
                  setViewMonth((prev) => {
                    const d = new Date(prev.year, prev.month - 1, 1)
                    return { year: d.getFullYear(), month: d.getMonth() }
                  })
                }
                className="rounded-md px-2 py-1 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 disabled:pointer-events-none disabled:opacity-30"
              >
                이전
              </button>
              <span className="min-w-[4.5rem] text-center text-xs font-semibold tabular-nums text-zinc-700">
                {viewMonth.year}.{viewMonth.month + 1}
              </span>
              <button
                type="button"
                disabled={!canNextMonth}
                onClick={() =>
                  setViewMonth((prev) => {
                    const d = new Date(prev.year, prev.month + 1, 1)
                    return { year: d.getFullYear(), month: d.getMonth() }
                  })
                }
                className="rounded-md px-2 py-1 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 disabled:pointer-events-none disabled:opacity-30"
              >
                다음
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="py-1 text-[11px] font-medium text-zinc-500"
              >
                {label}
              </div>
            ))}
            {monthCells.map((value, index) => {
              if (!value) {
                return <div key={`empty-${index}`} />
              }

              const selectable = selectableDates.has(value)
              const active = activeDate === value
              const dayNum = Number(value.slice(8))

              if (!selectable) {
                return (
                  <div
                    key={value}
                    className="rounded-md py-2 text-sm tabular-nums text-zinc-300"
                  >
                    {dayNum}
                  </div>
                )
              }

              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setActiveDate(value)}
                  className={cn(
                    'rounded-md py-2 text-sm font-semibold tabular-nums transition-colors',
                    active
                      ? 'bg-zinc-900 text-white'
                      : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200',
                  )}
                >
                  {dayNum}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="mt-5">
        {showAll ? (
          share.lessons.length === 0 ? (
            <p className="rounded-lg border border-dashed border-zinc-200 px-3 py-8 text-center text-sm text-zinc-500">
              등록된 수업이 없습니다.
            </p>
          ) : (
            <div className="space-y-5">
              {dates.map((date) => (
                <LessonDayBlock
                  key={date}
                  date={date}
                  lessons={lessonsByDate.get(date) ?? []}
                  showDateHeading
                />
              ))}
            </div>
          )
        ) : (
          <>
            <p className="mb-2 text-sm font-semibold text-zinc-600">
              {formatKoreanDate(activeDate)}
            </p>
            <LessonDayBlock date={activeDate} lessons={activeLessons} />
          </>
        )}
      </div>

      <p className="mt-5 text-center text-[11px] text-zinc-400">
        ONE STEP TRAINING CENTER · 링크만 있으면 로그인 없이 확인
      </p>
    </div>
  )
}

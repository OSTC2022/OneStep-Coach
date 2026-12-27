'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Link2, Loader2, Lock, Pencil, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  closeBookingOffer,
  createBookingOffer,
  getBookingOfferDetail,
  getCalendarDayRoster,
  listMyBookingOffers,
  reopenBookingOffer,
  updateBookingOffer,
  type BookingOfferListItem,
  type CalendarDayRosterItem,
} from '@/lib/actions/booking-offers'
import { getInstructors } from '@/lib/actions/instructors'
import {
  bookingMonthOf,
  isSameBookingMonth,
  resolveBookingDateNavigation,
} from '@/lib/booking-offer-date-nav'
import { isEditableTarget } from '@/lib/calendar-shortcuts'
import { getLessonCalendarDisplayLine } from '@/lib/calendar-utils'
import {
  resolveLessonDisplayColor,
  resolveLessonInstructorName,
} from '@/lib/instructor-colors'
import type { Instructor, Lesson } from '@/lib/types'
import { cn } from '@/lib/utils'

const DEFAULT_TIMES = ['09:00', '11:00', '14:00', '16:00', '18:00', '20:00'] as const

type LockedDay = {
  date: string
  times: string[]
}

function toDateValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatKoreanDate(value: string): string {
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  return `${d.getMonth() + 1}/${d.getDate()}(${['일', '월', '화', '수', '목', '금', '토'][d.getDay()]})`
}

/** 잠금(예약자 있음) 슬롯 조회 키 */
function slotLockKey(date: string, time: string): string {
  return `${date}|${time}`
}

const DEFAULT_SELECTED_TIMES = ['11:00', '14:00']

/** 방향키 날짜 이동을 가로채면 안 되는 포커스 대상 (입력칸·셀렉트 등) */
function isProtectedDateNavTarget(target: EventTarget | null): boolean {
  if (isEditableTarget(target)) return true
  if (!(target instanceof Element)) return false
  // Radix Select(담당 강사) 트리거·열린 목록 — 방향키는 셀렉트 조작에 양보
  return Boolean(target.closest('[data-slot="select-trigger"], [data-slot="select-content"]'))
}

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

function buildRosterFromLessons(
  day: string,
  lessons: Lesson[],
  instructors: Instructor[],
): CalendarDayRosterItem[] {
  return lessons
    .filter((lesson) => lesson.lesson_date === day)
    .filter((lesson) => lesson.attendance_status !== 'cancelled')
    .filter((lesson) => lesson.event_type !== 'recurring_master')
    .map((lesson) => {
      const instructorName = resolveLessonInstructorName(lesson, instructors)
      return {
        id: lesson.id,
        time: lesson.start_time ? String(lesson.start_time).slice(0, 5) : '--:--',
        displayLine: getLessonCalendarDisplayLine(lesson),
        instructorName: instructorName === '—' ? null : instructorName,
        color: resolveLessonDisplayColor(lesson, instructors),
        fromBookingLink: Boolean(lesson.content?.startsWith('공개 예약 링크로 신청')),
      }
    })
    .sort(
      (a, b) =>
        a.time.localeCompare(b.time) || a.displayLine.localeCompare(b.displayLine, 'ko'),
    )
}

export function BookingOfferToolbarButton({
  triggerClassName,
  lessons,
  instructors = [],
}: {
  triggerClassName?: string
  /** 캘린더 현재 일정 — 강사 변경·색상과 동일하게 맞춤 */
  lessons?: Lesson[]
  instructors?: Instructor[]
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [draftDate, setDraftDate] = useState<string | null>(null)
  const [selectedTimes, setSelectedTimes] = useState<string[]>(DEFAULT_SELECTED_TIMES)
  const [customTime, setCustomTime] = useState('')
  const [lockedDays, setLockedDays] = useState<LockedDay[]>([])
  const [note, setNote] = useState('')
  const [coachOptions, setCoachOptions] = useState<Instructor[]>([])
  const [instructorId, setInstructorId] = useState('')
  const [createdUrl, setCreatedUrl] = useState<string | null>(null)
  /** 기존 링크를 불러와 수정 중이면 그 링크 id — null 이면 새 링크 만들기 */
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingUrl, setEditingUrl] = useState<string | null>(null)
  const [editingLoadingId, setEditingLoadingId] = useState<string | null>(null)
  /** 예약자가 있어 뺄 수 없는 시간 — 키 `${date}|${time}` → 예약 인원(최소 1) */
  const [protectedCounts, setProtectedCounts] = useState<Record<string, number>>({})
  const scrollBodyRef = useRef<HTMLDivElement | null>(null)
  const [offers, setOffers] = useState<BookingOfferListItem[]>([])
  const [remoteRoster, setRemoteRoster] = useState<CalendarDayRosterItem[]>([])
  const [rosterLoading, setRosterLoading] = useState(false)
  /** 마지막으로 고른 날짜 — '선택 완료'로 달력이 펼쳐진 뒤에도 그 날짜에서 이어서 방향키 이동 */
  const lastCursorDateRef = useRef<string | null>(null)
  const useLiveLessons = Array.isArray(lessons)
  const today = useMemo(() => toDateValue(new Date()), [])
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })

  const monthCells = useMemo(
    () => buildMonthDays(viewMonth.year, viewMonth.month),
    [viewMonth],
  )

  /** 날짜 선택 중이면 해당 주(가로 한 줄)만 표시 */
  const visibleCells = useMemo(() => {
    if (!draftDate) return monthCells
    const idx = monthCells.findIndex((cell) => cell === draftDate)
    if (idx < 0) return monthCells
    const weekStart = Math.floor(idx / 7) * 7
    return monthCells.slice(weekStart, weekStart + 7)
  }, [monthCells, draftDate])

  const lockedDateSet = useMemo(
    () => new Set(lockedDays.map((day) => day.date)),
    [lockedDays],
  )

  /** 모달을 열었을 때 포커스를 줄 날짜 버튼 — 보이는 주/월에서 첫 번째 선택 가능한 날 */
  const firstEnabledCell = useMemo(
    () => visibleCells.find((cell): cell is string => cell !== null && cell >= today) ?? null,
    [visibleCells, today],
  )
  const firstDateButtonRef = useRef<HTMLButtonElement | null>(null)

  const lockedSlotCount = useMemo(
    () => lockedDays.reduce((sum, day) => sum + day.times.length, 0),
    [lockedDays],
  )

  const draftLocked = useMemo(
    () => (draftDate ? lockedDays.find((day) => day.date === draftDate) ?? null : null),
    [draftDate, lockedDays],
  )

  const isEditing = editingId !== null

  /** 잠금된 날짜의 시간 목록을 바꿨는지 (같으면 기존처럼 잠금 해제) */
  const draftTimesChanged = useMemo(() => {
    if (!draftLocked) return false
    const sorted = [...selectedTimes].sort()
    return !(
      draftLocked.times.length === sorted.length &&
      draftLocked.times.every((time, index) => time === sorted[index])
    )
  }, [draftLocked, selectedTimes])

  function isProtectedTime(date: string, time: string): boolean {
    return protectedCounts[slotLockKey(date, time)] !== undefined
  }

  const liveRoster = useMemo(() => {
    if (!useLiveLessons || !draftDate || !lessons) return []
    return buildRosterFromLessons(draftDate, lessons, instructors)
  }, [useLiveLessons, draftDate, lessons, instructors])

  const roster = useLiveLessons ? liveRoster : remoteRoster

  const rosterByTime = useMemo(() => {
    const map = new Map<string, CalendarDayRosterItem[]>()
    for (const item of roster) {
      const list = map.get(item.time) ?? []
      list.push(item)
      map.set(item.time, list)
    }
    return Array.from(map.entries())
  }, [roster])

  function rosterLabel(item: CalendarDayRosterItem): string {
    return item.displayLine.replace(/^\d{1,2}:\d{2}\s*/, '').trim() || item.displayLine
  }

  async function refreshOffers() {
    const result = await listMyBookingOffers()
    if (result.error) {
      toast.error(result.error)
      return
    }
    setOffers(result.items ?? [])
  }

  useEffect(() => {
    if (!open) return
    void refreshOffers()
    // 열 때마다 새 링크 만들기 상태로 시작 — 이전 수정·선택이 남지 않게 초기화한다.
    // ('선택 안 함'으로 시작 — 강사는 직접 골랐을 때만 담당으로 저장된다.)
    setInstructorId('')
    setEditingId(null)
    setEditingUrl(null)
    setProtectedCounts({})
    setLockedDays([])
    setNote('')
    setCreatedUrl(null)
    setDraftDate(null)
    setRemoteRoster([])
    setRosterLoading(false)
    setSelectedTimes(DEFAULT_SELECTED_TIMES)
    void getInstructors({ isActive: true, calendar: true, limit: 80 }).then((list) => {
      setCoachOptions(list)
    })
  }, [open])

  useEffect(() => {
    if (useLiveLessons) {
      setRosterLoading(false)
      setRemoteRoster([])
      return
    }
    if (!draftDate) {
      setRemoteRoster([])
      setRosterLoading(false)
      return
    }
    let cancelled = false
    setRosterLoading(true)
    void getCalendarDayRoster(draftDate).then((result) => {
      if (cancelled) return
      setRosterLoading(false)
      if (result.error) {
        toast.error(result.error)
        setRemoteRoster([])
        return
      }
      setRemoteRoster(result.items ?? [])
    })
    return () => {
      cancelled = true
    }
  }, [draftDate, useLiveLessons])

  function clearDraft() {
    setDraftDate(null)
    setRemoteRoster([])
    setRosterLoading(false)
  }

  /** 날짜 선택 — 날짜 버튼 클릭과 방향키 이동이 함께 쓰는 단일 상태 갱신 함수 */
  function applyDateSelection(value: string, options?: { toggleSame?: boolean }): boolean {
    if (value < today) return false

    // 같은 날짜 다시 클릭 → 선택 해제 + 캘린더 펼침
    if (options?.toggleSame !== false && draftDate === value) {
      clearDraft()
      return true
    }

    const locked = lockedDays.find((day) => day.date === value)
    if (locked) {
      setSelectedTimes([...locked.times])
    }
    setDraftDate(value)
    lastCursorDateRef.current = value
    // 이동한 날짜가 다른 달이면 표시 월도 함께 전환 (접힌 주간 · 펼친 월간 모두)
    const nextMonth = bookingMonthOf(value)
    setViewMonth((prev) => (isSameBookingMonth(prev, nextMonth) ? prev : nextMonth))
    return true
  }

  function handleDateClick(value: string) {
    applyDateSelection(value)
  }

  /** 모달이 열려 있을 때 방향키(←→ ±1일, ↑↓ ±7일)로 선택 날짜 이동 — 최신 상태를 ref 로 읽는다 */
  const handleDateNavKeyDownRef = useRef<(e: KeyboardEvent) => void>(() => {})
  handleDateNavKeyDownRef.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (isProtectedDateNavTarget(e.target)) return

    const nav = resolveBookingDateNavigation(e.key, {
      draftDate,
      lastDate: lastCursorDateRef.current,
      today,
      viewMonth,
    })
    if (!nav) return
    e.preventDefault()
    if (!nav.changed) return

    if (!isSameBookingMonth(viewMonth, nav.viewMonth)) {
      setViewMonth(nav.viewMonth)
    }
    applyDateSelection(nav.date, { toggleSame: false })
  }

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      handleDateNavKeyDownRef.current(e)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  function toggleTime(value: string) {
    // 예약자가 있는 시간은 선택에서 뺄 수 없다
    if (draftDate && selectedTimes.includes(value) && isProtectedTime(draftDate, value)) {
      toast.error('예약자가 있는 시간은 삭제할 수 없습니다.')
      return
    }
    setSelectedTimes((prev) =>
      prev.includes(value) ? prev.filter((t) => t !== value) : [...prev, value].sort(),
    )
  }

  function addCustomTime() {
    const match = customTime.trim().match(/^(\d{1,2}):(\d{2})$/)
    if (!match) {
      toast.error('시간은 HH:MM 형식으로 입력해 주세요. 예: 10:30')
      return
    }
    const normalized = `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`
    setSelectedTimes((prev) =>
      prev.includes(normalized) ? prev : [...prev, normalized].sort(),
    )
    setCustomTime('')
  }

  function handleLockToggle() {
    if (!draftDate) {
      toast.error('날짜를 선택해 주세요.')
      return
    }
    const date = draftDate

    // 이미 잠긴 날짜
    if (draftLocked) {
      const lockedTimes = draftLocked.times
      const nextTimes = [...selectedTimes].sort()
      const missingProtected = lockedTimes.filter(
        (time) => isProtectedTime(date, time) && !nextTimes.includes(time),
      )
      if (missingProtected.length > 0) {
        toast.error(
          `예약자가 있는 시간은 뺄 수 없습니다. (${missingProtected.join(', ')})`,
        )
        return
      }
      // 시간을 바꾸지 않았으면 기존처럼 잠금 해제 + 캘린더 펼침
      if (!draftTimesChanged) {
        setLockedDays((prev) => prev.filter((day) => day.date !== date))
        toast.message(`${formatKoreanDate(date)} 잠금 해제`)
        clearDraft()
        return
      }
      if (nextTimes.length === 0) {
        toast.error('시간을 하나 이상 선택하거나, 오른쪽 ×로 날짜를 빼 주세요.')
        return
      }
      setLockedDays((prev) =>
        prev
          .map((day) => (day.date === date ? { date, times: nextTimes } : day))
          .sort((a, b) => a.date.localeCompare(b.date)),
      )
      toast.success(`수정 완료 · ${formatKoreanDate(date)} ${nextTimes.join(', ')}`)
      clearDraft()
      return
    }

    if (selectedTimes.length === 0) {
      toast.error('시간을 하나 이상 선택해 주세요.')
      return
    }

    const times = [...selectedTimes].sort()
    setLockedDays((prev) => {
      const without = prev.filter((day) => day.date !== date)
      return [...without, { date, times }].sort((a, b) =>
        a.date.localeCompare(b.date),
      )
    })
    toast.success(
      `선택 완료 · ${formatKoreanDate(date)} ${times.join(', ')}`,
    )
    clearDraft()
  }

  function unlockDay(date: string) {
    const day = lockedDays.find((item) => item.date === date)
    if (!day) return
    const lockedTimes = day.times.filter((time) => isProtectedTime(date, time))
    if (lockedTimes.length > 0) {
      toast.error(
        `예약자가 있는 시간이 있어 날짜 전체를 뺄 수 없습니다. (${lockedTimes.join(', ')})`,
      )
      return
    }
    setLockedDays((prev) => prev.filter((item) => item.date !== date))
    if (draftDate === date) clearDraft()
  }

  async function handleCreate() {
    if (lockedDays.length === 0) {
      toast.error('날짜·시간을 선택 완료로 확정해 주세요.')
      return
    }

    const slots = lockedDays.flatMap((day) =>
      day.times.map((time) => ({ date: day.date, time })),
    )

    setPending(true)
    try {
      const result = await createBookingOffer({
        slots,
        note: note || undefined,
        instructorId: instructorId || null,
      })
      if (result.error || !result.url) {
        toast.error(result.error ?? '생성에 실패했습니다.')
        return
      }
      setCreatedUrl(result.url)
      try {
        await navigator.clipboard.writeText(result.url)
        toast.success('예약 링크가 복사되었습니다.')
      } catch {
        toast.success('예약 링크가 생성되었습니다.')
      }
      await refreshOffers()
    } finally {
      setPending(false)
    }
  }

  /** 이전에 보낸 링크 불러오기 — 같은 주소 그대로 잠금 날짜·메모·강사를 채워 수정 모드로 */
  async function handleStartEdit(offer: BookingOfferListItem) {
    if (editingLoadingId) return
    setEditingLoadingId(offer.id)
    try {
      const result = await getBookingOfferDetail(offer.id)
      if (result.error || !result.offer) {
        toast.error(result.error ?? '예약 링크를 불러오지 못했습니다.')
        return
      }
      const detail = result.offer
      const byDate = new Map<string, string[]>()
      const locked: Record<string, number> = {}
      for (const slot of detail.slots) {
        const times = byDate.get(slot.date) ?? []
        times.push(slot.time)
        byDate.set(slot.date, times)
        if (slot.locked) {
          locked[slotLockKey(slot.date, slot.time)] = Math.max(slot.bookedCount, 1)
        }
      }
      const days: LockedDay[] = Array.from(byDate.entries())
        .map(([date, times]) => ({ date, times: [...times].sort() }))
        .sort((a, b) => a.date.localeCompare(b.date))

      setEditingId(detail.id)
      setEditingUrl(detail.url)
      setLockedDays(days)
      setProtectedCounts(locked)
      setNote(detail.note ?? '')
      setInstructorId(detail.instructorId ?? '')
      setCreatedUrl(null)
      clearDraft()
      setSelectedTimes(DEFAULT_SELECTED_TIMES)
      toast.message('예약 링크를 불러왔습니다. 고친 뒤 "수정 저장"을 눌러 주세요.')
      requestAnimationFrame(() => {
        scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
      })
    } finally {
      setEditingLoadingId(null)
    }
  }

  function resetComposer() {
    setEditingId(null)
    setEditingUrl(null)
    setProtectedCounts({})
    setLockedDays([])
    setNote('')
    setInstructorId('')
    setDraftDate(null)
    setRemoteRoster([])
    setRosterLoading(false)
    setSelectedTimes(DEFAULT_SELECTED_TIMES)
  }

  function handleCancelEdit() {
    resetComposer()
    setCreatedUrl(null)
    toast.message('수정을 취소했습니다.')
  }

  async function handleUpdate() {
    if (!editingId) return
    if (lockedDays.length === 0) {
      toast.error('날짜·시간을 하나 이상 남겨 주세요.')
      return
    }
    const slots = lockedDays.flatMap((day) =>
      day.times.map((time) => ({ date: day.date, time })),
    )

    // 예약자가 있는 슬롯은 빠질 수 없다 — 서버에서도 한 번 더 검사한다
    const missingProtected = lockedDays.length
      ? Object.keys(protectedCounts).filter((key) => {
          const [date, time] = key.split('|')
          return !slots.some((slot) => slot.date === date && slot.time === time)
        })
      : []
    if (missingProtected.length > 0) {
      toast.error('예약자가 있는 시간은 삭제할 수 없습니다.')
      return
    }

    setPending(true)
    try {
      const result = await updateBookingOffer({
        offerId: editingId,
        slots,
        note: note || undefined,
        instructorId: instructorId || null,
      })
      if (result.error || !result.url) {
        toast.error(result.error ?? '수정에 실패했습니다.')
        return
      }
      toast.success('예약 링크를 수정했습니다. 같은 링크 주소가 유지됩니다.')
      resetComposer()
      setCreatedUrl(result.url)
      await refreshOffers()
    } finally {
      setPending(false)
    }
  }

  async function handleCopy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('링크가 복사되었습니다.')
    } catch {
      toast.error('복사에 실패했습니다. 링크를 길게 눌러 복사해 주세요.')
    }
  }

  async function handleCloseOffer(id: string) {
    const result = await closeBookingOffer(id)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success('예약 링크를 마감했습니다.')
    await refreshOffers()
  }

  async function handleReopenOffer(id: string) {
    const result = await reopenBookingOffer(id)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success('예약 링크를 다시 열었습니다.')
    await refreshOffers()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn('h-7 text-[11px] md:h-8 md:text-xs', triggerClassName)}
        >
          <Link2 className="mr-1 h-3 w-3 md:h-3.5 md:w-3.5" />
          예약 링크
        </Button>
      </DialogTrigger>
      <DialogContent
        mobileSheet
        onOpenAutoFocus={(event) => {
          // 열자마자 방향키로 날짜를 옮길 수 있게 첫 선택 가능 날짜에 포커스 (기본 첫 포커스는 담당 강사 셀렉트)
          const target = firstDateButtonRef.current
          if (!target) return
          event.preventDefault()
          target.focus()
        }}
        className="flex max-h-[min(90dvh,880px)] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4 text-left">
          <DialogTitle>{isEditing ? '예약 링크 수정' : '예약 링크 만들기'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? '보냈던 링크의 주소는 그대로 두고 날짜·시간·메모·담당 강사를 고칩니다. 예약자가 있는 시간은 잠겨 있어 삭제할 수 없습니다.'
              : '날짜·시간 고른 뒤 선택 완료로 잠그고, 다른 날도 같은 방식으로 추가한 다음 링크를 만드세요.'}
          </DialogDescription>
        </DialogHeader>

        <div
          ref={scrollBodyRef}
          className="min-h-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto px-5 py-4"
        >
          {isEditing ? (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
              <p className="font-semibold text-amber-800 dark:text-amber-300">
                기존 예약 링크 수정 중
              </p>
              {editingUrl ? (
                <p className="mt-1 break-all text-muted-foreground">{editingUrl}</p>
              ) : null}
              <p className="mt-1 text-muted-foreground">
                같은 링크 주소가 유지됩니다. 예약자가 있는 시간은 잠겨 있어 삭제할 수 없습니다.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 h-7"
                onClick={handleCancelEdit}
              >
                수정 취소
              </Button>
            </div>
          ) : null}
          <div>
            <Label className="mb-2 block">담당 강사</Label>
            <Select
              value={instructorId || '__unset__'}
              onValueChange={(value) => setInstructorId(value === '__unset__' ? '' : value)}
            >
              <SelectTrigger className="h-9">
                <SelectValue placeholder="강사 선택" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__unset__">선택 안 함</SelectItem>
                {coachOptions.map((coach) => (
                  <SelectItem key={coach.id} value={coach.id}>
                    {coach.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              장지용을 고르면 회원이 예약할 때 해당 강사에게도 카톡이 갑니다. (이교직은 카톡 알림 없음)
            </p>
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label>날짜 선택</Label>
              {!draftDate ? (
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      setViewMonth((prev) => {
                        const d = new Date(prev.year, prev.month - 1, 1)
                        return { year: d.getFullYear(), month: d.getMonth() }
                      })
                    }
                  >
                    이전
                  </Button>
                  <span className="px-1 text-xs font-medium leading-7">
                    {viewMonth.year}.{viewMonth.month + 1}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() =>
                      setViewMonth((prev) => {
                        const d = new Date(prev.year, prev.month + 1, 1)
                        return { year: d.getFullYear(), month: d.getMonth() }
                      })
                    }
                  >
                    다음
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                  onClick={() => clearDraft()}
                >
                  캘린더 펼치기
                </button>
              )}
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground">
              {['월', '화', '수', '목', '금', '토', '일'].map((label) => (
                <div key={label} className="py-1 font-medium">
                  {label}
                </div>
              ))}
              {visibleCells.map((value, index) => {
                if (!value) return <div key={`empty-${index}`} />
                const isPast = value < today
                const isLocked = lockedDateSet.has(value)
                const isDraft = draftDate === value
                return (
                  <button
                    key={value}
                    type="button"
                    ref={value === firstEnabledCell ? firstDateButtonRef : undefined}
                    disabled={isPast}
                    onClick={() => handleDateClick(value)}
                    className={cn(
                      'relative rounded-md py-1.5 text-xs font-medium transition-colors',
                      isPast && 'cursor-not-allowed opacity-30',
                      isLocked &&
                        'bg-emerald-600/90 text-white hover:bg-emerald-600',
                      !isLocked &&
                        isDraft &&
                        'bg-primary text-primary-foreground',
                      !isLocked && !isDraft && !isPast && 'hover:bg-muted',
                    )}
                  >
                    {Number(value.slice(8))}
                    {isLocked ? (
                      <Lock className="absolute right-0.5 top-0.5 h-2.5 w-2.5 opacity-90" />
                    ) : null}
                  </button>
                )
              })}
            </div>
            {draftDate ? (
              <p className="mt-2 text-xs text-muted-foreground">
                편집 중: {formatKoreanDate(draftDate)} · 다시 누르면 캘린더 펼침
              </p>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">
                날짜를 누르면 그 주만 남고 명단이 보입니다.
              </p>
            )}

            {draftDate ? (
              <div className="mt-2 max-h-48 overflow-y-auto rounded-md border">
                <p className="sticky top-0 border-b bg-muted/50 px-2.5 py-1.5 text-xs font-semibold">
                  {formatKoreanDate(draftDate)} 예약
                  {!rosterLoading ? (
                    <span className="font-normal text-muted-foreground">
                      {' · '}
                      {roster.length > 0 ? `${roster.length}명` : '일정 없음'}
                    </span>
                  ) : null}
                </p>
                {rosterLoading ? (
                  <p className="flex items-center gap-1.5 px-2.5 py-2.5 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    불러오는 중…
                  </p>
                ) : roster.length === 0 ? (
                  <p className="px-2.5 py-2.5 text-xs text-muted-foreground">
                    등록된 수업 없음
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {rosterByTime.map(([time, items]) => {
                      const appliedCount = items.filter((item) => item.fromBookingLink).length
                      return (
                      <div key={time} className="px-2.5 py-2">
                        <p className="mb-1.5 text-xs font-semibold tabular-nums text-muted-foreground">
                          {time}
                          <span className="ml-1 font-normal">· {items.length}명</span>
                          {appliedCount > 0 ? (
                            <span className="ml-1 font-semibold text-emerald-600">
                              · 신청완료({appliedCount})
                            </span>
                          ) : null}
                        </p>
                        <ul className="space-y-1">
                          {items.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center gap-2 text-[13px] leading-snug"
                            >
                              <span
                                className="h-3.5 w-1 shrink-0 rounded-full"
                                style={{ backgroundColor: item.color }}
                                aria-hidden
                              />
                              <span className="min-w-0 truncate font-medium">
                                {rosterLabel(item)}
                              </span>
                              {item.fromBookingLink ? (
                                <span className="shrink-0 text-[11px] font-semibold text-emerald-600">
                                  신청완료
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div>
            <Label className="mb-2 block">시간 (복수 선택)</Label>
            <div className="flex flex-wrap gap-2">
              {DEFAULT_TIMES.map((time) => {
                const checked = selectedTimes.includes(time)
                return (
                  <label
                    key={time}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs',
                      checked ? 'border-primary bg-primary/5' : 'border-border',
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleTime(time)}
                    />
                    {time}
                  </label>
                )
              })}
              {selectedTimes
                .filter((t) => !(DEFAULT_TIMES as readonly string[]).includes(t))
                .map((time) => (
                  <label
                    key={time}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-primary bg-primary/5 px-2.5 py-1.5 text-xs"
                  >
                    <Checkbox checked onCheckedChange={() => toggleTime(time)} />
                    {time}
                  </label>
                ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Input
                value={customTime}
                onChange={(e) => setCustomTime(e.target.value)}
                placeholder="추가 시간 HH:MM"
                className="h-9"
              />
              <Button type="button" variant="outline" className="h-9" onClick={addCustomTime}>
                추가
              </Button>
            </div>
          </div>

          <Button
            type="button"
            variant={draftLocked && !draftTimesChanged ? 'outline' : 'secondary'}
            className="w-full"
            disabled={
              !draftDate ||
              (draftLocked
                ? draftTimesChanged && selectedTimes.length === 0
                : selectedTimes.length === 0)
            }
            onClick={handleLockToggle}
          >
            <Lock className="mr-1.5 h-3.5 w-3.5" />
            {draftLocked && draftDate && draftTimesChanged ? (
              <span className="truncate">
                수정 완료 · {formatKoreanDate(draftDate)}{' '}
                {selectedTimes.join(', ') || '시간 없음'}
              </span>
            ) : draftLocked && draftDate ? (
              <span className="truncate">
                잠금 해제 · {formatKoreanDate(draftDate)}{' '}
                {draftLocked.times.join(', ')}
              </span>
            ) : draftDate ? (
              <span className="truncate">
                선택 완료 · {formatKoreanDate(draftDate)}{' '}
                {selectedTimes.join(', ') || '시간 없음'}
              </span>
            ) : (
              '선택 완료'
            )}
          </Button>

          {lockedDays.length > 0 ? (
            <div className="space-y-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                선택 완료 · {lockedDays.length}일 · {lockedSlotCount}개 시간
              </p>
              <ul className="space-y-2">
                {lockedDays.map((day) => {
                  const dayHasProtected = day.times.some((time) =>
                    isProtectedTime(day.date, time),
                  )
                  return (
                    <li
                      key={day.date}
                      className="flex items-start justify-between gap-2 rounded-md bg-background/80 px-2.5 py-2"
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left text-xs"
                        onClick={() => handleDateClick(day.date)}
                      >
                        <p className="font-medium">
                          {formatKoreanDate(day.date)}
                        </p>
                        <p className="mt-0.5 flex flex-wrap gap-x-1.5 gap-y-0.5 text-muted-foreground">
                          {day.times.map((time) => {
                            const lockedCount = protectedCounts[slotLockKey(day.date, time)]
                            return (
                              <span
                                key={time}
                                className={cn(
                                  'inline-flex items-center gap-0.5',
                                  lockedCount !== undefined &&
                                    'font-medium text-amber-700 dark:text-amber-400',
                                )}
                              >
                                {lockedCount !== undefined ? (
                                  <Lock className="h-3 w-3" aria-hidden />
                                ) : null}
                                {time}
                                {lockedCount !== undefined ? ` (예약 ${lockedCount}명)` : ''}
                              </span>
                            )
                          })}
                        </p>
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 shrink-0 px-2"
                        disabled={dayHasProtected}
                        title={
                          dayHasProtected
                            ? '예약자가 있는 시간이 있어 날짜 전체를 뺄 수 없습니다'
                            : '이 날짜 빼기'
                        }
                        onClick={() => unlockDay(day.date)}
                      >
                        <X className="h-3.5 w-3.5" />
                        <span className="sr-only">해제</span>
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}

          <div>
            <Label htmlFor="booking-offer-note" className="mb-1.5 block">
              안내 메모 (선택)
            </Label>
            <Input
              id="booking-offer-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="예: 소그룹 / 나이 비슷한 분끼리"
              className="h-9"
            />
          </div>

          <Button
            type="button"
            className="w-full"
            disabled={pending || lockedDays.length === 0}
            onClick={() => (isEditing ? void handleUpdate() : void handleCreate())}
          >
            {pending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {isEditing ? '저장 중…' : '생성 중…'}
              </>
            ) : isEditing ? (
              '수정 저장'
            ) : (
              '링크 만들기'
            )}
          </Button>

          {createdUrl ? (
            <div className="rounded-md border bg-muted/40 p-3">
              <p className="mb-1 text-xs font-medium">생성된 링크</p>
              <p className="break-all text-xs text-muted-foreground">{createdUrl}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => void handleCopy(createdUrl)}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                다시 복사
              </Button>
            </div>
          ) : null}

          {offers.length > 0 ? (
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-semibold">최근 링크</p>
              {offers.map((offer) => (
                <div
                  key={offer.id}
                  className="flex flex-col gap-2 rounded-md border p-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 text-xs">
                    <p className="font-medium">
                      <span
                        className={
                          offer.status === 'open'
                            ? 'text-emerald-600'
                            : 'text-red-600'
                        }
                      >
                        {offer.status === 'open' ? '진행 중' : '마감'}
                      </span>
                      {' · '}남은 자리 {offer.openSeatCount}
                      {offer.bookedSeatCount > 0
                        ? ` · 신청완료(${offer.bookedSeatCount})`
                        : ''}
                    </p>
                    {offer.appliedSlots.length > 0 ? (
                      <ul className="mt-1 space-y-0.5">
                        {offer.appliedSlots.map((slot) => (
                          <li
                            key={`${slot.date}-${slot.time}`}
                            className="text-emerald-700 dark:text-emerald-400"
                          >
                            {formatKoreanDate(slot.date)} {slot.time}{' '}
                            신청완료({slot.bookedCount})
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="truncate text-muted-foreground">{offer.url}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-1.5">
                    <Button
                      type="button"
                      variant={editingId === offer.id ? 'secondary' : 'outline'}
                      size="sm"
                      className="h-8"
                      disabled={editingLoadingId !== null}
                      onClick={() => void handleStartEdit(offer)}
                    >
                      {editingLoadingId === offer.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Pencil className="mr-1 h-3.5 w-3.5" />
                      )}
                      수정
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => void handleCopy(offer.url)}
                    >
                      복사
                    </Button>
                    {offer.status === 'open' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8"
                        onClick={() => void handleCloseOffer(offer.id)}
                      >
                        마감
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8"
                        onClick={() => void handleReopenOffer(offer.id)}
                      >
                        다시 열기
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}

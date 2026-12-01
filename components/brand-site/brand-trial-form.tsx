'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { submitBrandTrialInquiry } from '@/lib/actions/brand-trial-inquiry'
import { PROGRAMS } from '@/lib/brand-site/content'

const INTEREST_OPTIONS = PROGRAMS.map((p) => ({
  value: p.id,
  label: p.nameKo,
}))

const WEEKDAY_TIMES = ['11:00', '14:00', '16:00', '18:00', '20:00'] as const
const WEEKEND_TIMES = ['09:00', '11:00', '14:00', '16:00', '18:00'] as const
/** 월요일 시작 (한글 요일) */
const WEEK_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const
const WEEKDAY_KO = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'] as const

type PreferredSlot = {
  date: string
  time: string
}

function toDateValue(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 당일 제외 — 내일부터 선택 가능 */
function tomorrowDateValue(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  return toDateValue(d)
}

function parseDateValue(value: string): Date {
  return new Date(`${value}T00:00:00`)
}

function formatKoreanDate(dateValue: string): string {
  const d = parseDateValue(dateValue)
  if (Number.isNaN(d.getTime())) return dateValue
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`
}

function formatKoreanWeekday(dateValue: string): string {
  const d = parseDateValue(dateValue)
  if (Number.isNaN(d.getTime())) return ''
  return WEEKDAY_KO[d.getDay()]
}

function isWeekendDate(dateValue: string): boolean {
  if (!dateValue) return false
  const d = parseDateValue(dateValue)
  const day = d.getDay()
  return day === 0 || day === 6
}

function toSlotText(slot: PreferredSlot): string {
  return `${formatKoreanDate(slot.date)} (${formatKoreanWeekday(slot.date)}) ${slot.time}`
}

function buildMonthCells(year: number, monthIndex: number): Array<string | null> {
  const first = new Date(year, monthIndex, 1)
  // JS: 0=일 ... 6=토 → 월요 시작 오프셋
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

const PROGRAM_IDS = new Set(PROGRAMS.map((p) => p.id))

function readProgramFromUrl(): string {
  if (typeof window === 'undefined') return ''
  const value = new URLSearchParams(window.location.search).get('program') ?? ''
  return PROGRAM_IDS.has(value as (typeof PROGRAMS)[number]['id']) ? value : ''
}

/** 체험 신청 → Solapi SMS 전용 */
export function BrandTrialForm() {
  const [pending, setPending] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerDate, setPickerDate] = useState(tomorrowDateValue)
  const [preferredSlots, setPreferredSlots] = useState<PreferredSlot[]>([])
  /** 팝업 안 임시 선택 — 선택 완료 시에만 반영 */
  const [draftSlots, setDraftSlots] = useState<PreferredSlot[]>([])
  const [programId, setProgramId] = useState('')
  const [viewMonth, setViewMonth] = useState(() => {
    const d = parseDateValue(tomorrowDateValue())
    return { year: d.getFullYear(), month: d.getMonth() }
  })

  useEffect(() => {
    setProgramId(readProgramFromUrl())

    const onSelectProgram = (event: Event) => {
      const id = (event as CustomEvent<string>).detail
      if (PROGRAM_IDS.has(id as (typeof PROGRAMS)[number]['id'])) {
        setProgramId(id)
      }
    }

    window.addEventListener('brand-select-program', onSelectProgram)
    return () => {
      window.removeEventListener('brand-select-program', onSelectProgram)
    }
  }, [])

  const selectableTimes = isWeekendDate(pickerDate) ? WEEKEND_TIMES : WEEKDAY_TIMES
  const minDate = tomorrowDateValue()
  const monthCells = useMemo(
    () => buildMonthCells(viewMonth.year, viewMonth.month),
    [viewMonth.year, viewMonth.month],
  )
  const draftTimesForDate = useMemo(
    () =>
      new Set(
        draftSlots
          .filter((slot) => slot.date === pickerDate)
          .map((slot) => slot.time),
      ),
    [draftSlots, pickerDate],
  )

  function mergeSlots(slots: PreferredSlot[]): PreferredSlot[] {
    const deduped = Array.from(
      new Map(slots.map((slot) => [toSlotText(slot), slot])).values(),
    )
    deduped.sort((a, b) => toSlotText(a).localeCompare(toSlotText(b)))
    return deduped.slice(0, 8)
  }

  function openDatePicker() {
    const base = parseDateValue(pickerDate || minDate)
    setViewMonth({ year: base.getFullYear(), month: base.getMonth() })
    setPickerDate((prev) => (prev && prev >= minDate ? prev : minDate))
    setDraftSlots([])
    setPickerOpen(true)
  }

  function closeDatePicker() {
    setDraftSlots([])
    setPickerOpen(false)
  }

  function confirmDatePicker() {
    if (draftSlots.length > 0) {
      setPreferredSlots((prev) => mergeSlots([...prev, ...draftSlots]))
    }
    setDraftSlots([])
    setPickerOpen(false)
  }

  function shiftMonth(delta: number) {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })
  }

  function toggleDraftTime(time: string) {
    if (!pickerDate) return
    setDraftSlots((prev) => {
      const exists = prev.some(
        (slot) => slot.date === pickerDate && slot.time === time,
      )
      if (exists) {
        return prev.filter(
          (slot) => !(slot.date === pickerDate && slot.time === time),
        )
      }
      return mergeSlots([...prev, { date: pickerDate, time }])
    })
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const name = String(data.get('name') ?? '').trim()
    const phone = String(data.get('phone') ?? '').trim()
    const age = String(data.get('age') ?? '').trim()
    const sport = String(data.get('sport') ?? '').trim()
    const programId = String(data.get('program') ?? '').trim()
    const preferredDates = preferredSlots.map((slot) => toSlotText(slot))
    const message = String(data.get('message') ?? '').trim()
    const consent = data.get('consent') === 'on'

    setPending(true)
    try {
      const result = await submitBrandTrialInquiry({
        name,
        phone,
        age: age || undefined,
        sport: sport || undefined,
        programId,
        preferredDates,
        message: message || undefined,
        consent,
      })

      if (result.ok) {
        try {
          await navigator.clipboard.writeText(result.draftMessage)
        } catch {
          /* 클립보드 실패해도 카톡은 열기 */
        }
        // PC 웹의 /chat 은 '페이지 없음'이 자주 나서, 모바일만 채팅 URL 사용
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
        window.open(
          isMobile ? result.chatUrl : result.homeUrl,
          '_blank',
          'noopener,noreferrer',
        )
        toast.success('신청 내용이 복사되었습니다.', {
          description: isMobile
            ? '카톡 채팅창에 붙여넣기 해주세요.'
            : '카톡 앱에서 @onesteptc 채널 채팅을 연 뒤 붙여넣기 해주세요. (PC 웹 채팅은 지원이 불안정합니다)',
          duration: 10000,
        })
        form.reset()
        setProgramId('')
        setPickerDate(tomorrowDateValue())
        setPreferredSlots([])
        return
      }

      toast.error(result.error)
    } catch {
      toast.error('신청 처리 중 오류가 발생했습니다.', {
        description: '잠시 후 다시 시도해 주세요.',
      })
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      className="bs-reveal border border-black/10 bg-white p-5 shadow-sm sm:p-7"
    >
      <h3 className="bs-ko-display mb-5 text-[1.35rem] font-bold tracking-tight text-black sm:text-[1.55rem]">
        체험 수업 신청서
      </h3>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">이름</span>
          <input
            name="name"
            required
            autoComplete="name"
            className="h-11 w-full border border-black/15 bg-[color:var(--bs-off)] px-3 outline-none focus:border-black"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">연락처</span>
          <input
            name="phone"
            required
            type="tel"
            autoComplete="tel"
            placeholder="010-0000-0000"
            className="h-11 w-full border border-black/15 bg-[color:var(--bs-off)] px-3 outline-none focus:border-black"
          />
        </label>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">나이(만)</span>
          <input
            name="age"
            inputMode="numeric"
            placeholder="예: 14세"
            className="h-11 w-full border border-black/15 bg-[color:var(--bs-off)] px-3 outline-none focus:border-black"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">현재 종목</span>
          <input
            name="sport"
            placeholder="예: 육상 축구 야구"
            className="h-11 w-full border border-black/15 bg-[color:var(--bs-off)] px-3 outline-none focus:border-black"
          />
        </label>
      </div>

      <label className="mt-4 block text-sm">
        <span className="mb-1.5 block font-semibold">관심 프로그램</span>
        <select
          name="program"
          required
          value={programId}
          onChange={(e) => setProgramId(e.target.value)}
          className="h-11 w-full border border-black/15 bg-[color:var(--bs-off)] px-3 outline-none focus:border-black"
        >
          <option value="" disabled>
            선택해 주세요
          </option>
          {INTEREST_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="block text-sm font-semibold">
            희망 날짜 선택 (복수 선택 가능)
          </span>
          <button
            type="button"
            className="text-xs font-medium text-black/60 underline underline-offset-2"
            onClick={openDatePicker}
          >
            날짜/시간 선택
          </button>
        </div>
        <div className="space-y-2">
          {preferredSlots.length === 0 ? (
            <button
              type="button"
              onClick={openDatePicker}
              className="w-full rounded border border-dashed border-black/25 px-3 py-3 text-left text-xs text-black/60 hover:border-black/50"
            >
              여기를 눌러 날짜·시간을 선택해 주세요.
            </button>
          ) : null}
          {preferredSlots.map((slot) => {
            const key = toSlotText(slot)
            return (
              <div key={key} className="flex items-center gap-2">
                <input type="hidden" name="preferredDates" value={key} />
                <div className="h-10 flex-1 border border-black/15 bg-[color:var(--bs-off)] px-3 py-2 text-sm">
                  {key}
                </div>
                <button
                  type="button"
                  className="h-10 shrink-0 border border-black/20 px-3 text-xs"
                  onClick={() =>
                    setPreferredSlots((prev) =>
                      prev.filter((item) => toSlotText(item) !== key),
                    )
                  }
                >
                  삭제
                </button>
              </div>
            )
          })}
        </div>
      </div>

      <label className="mt-4 block text-sm">
        <span className="mb-1.5 block font-semibold">상담 내용</span>
        <textarea
          name="message"
          rows={4}
          className="w-full resize-y border border-black/15 bg-[color:var(--bs-off)] px-3 py-2 outline-none focus:border-black"
        />
      </label>

      <label className="mt-4 flex items-start gap-2 text-sm">
        <input name="consent" type="checkbox" required className="mt-1" />
        <span>개인정보 수집 및 이용에 동의합니다. (체험·상담 목적)</span>
      </label>

      <button
        type="submit"
        disabled={pending}
        className="bs-btn bs-btn-dark mt-6 w-full disabled:opacity-60"
      >
        {pending ? '카카오톡 연결 중…' : '카카오톡으로 신청하기'}
      </button>

      {pickerOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/35 sm:items-center sm:justify-center"
          onClick={closeDatePicker}
        >
          <div
            className="w-full border border-black/20 bg-white p-4 shadow-xl sm:w-[30rem] sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold">희망 날짜 · 시간 선택</p>
              <button
                type="button"
                className="text-xs text-black/60 underline underline-offset-2"
                onClick={closeDatePicker}
              >
                닫기
              </button>
            </div>

            <div className="block text-sm">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-medium">날짜 선택</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="h-8 w-8 border border-black/20 text-sm"
                    onClick={() => shiftMonth(-1)}
                    aria-label="이전 달"
                  >
                    ‹
                  </button>
                  <p className="min-w-[8.5rem] text-center text-sm font-semibold tabular-nums">
                    {viewMonth.year}년 {viewMonth.month + 1}월
                  </p>
                  <button
                    type="button"
                    className="h-8 w-8 border border-black/20 text-sm"
                    onClick={() => shiftMonth(1)}
                    aria-label="다음 달"
                  >
                    ›
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-black/55">
                {WEEK_LABELS.map((label, index) => (
                  <div
                    key={label}
                    className={[
                      'py-1',
                      index === 5 ? 'text-blue-600' : '',
                      index === 6 ? 'text-red-600' : '',
                    ].join(' ')}
                  >
                    {label}
                  </div>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-7 gap-1">
                {monthCells.map((dateValue, index) => {
                  if (!dateValue) {
                    return <div key={`empty-${index}`} className="h-10" />
                  }
                  const disabled = dateValue < minDate
                  const selected = dateValue === pickerDate
                  const weekday = parseDateValue(dateValue).getDay()
                  const weekendTone =
                    weekday === 6
                      ? 'text-blue-600'
                      : weekday === 0
                        ? 'text-red-600'
                        : ''
                  return (
                    <button
                      key={dateValue}
                      type="button"
                      disabled={disabled}
                      onClick={() => setPickerDate(dateValue)}
                      className={[
                        'h-10 text-sm tabular-nums',
                        disabled
                          ? 'cursor-not-allowed text-black/25'
                          : `hover:bg-black hover:text-white ${weekendTone}`,
                        selected
                          ? 'bg-black font-semibold text-white'
                          : 'border border-black/15 bg-white',
                      ].join(' ')}
                    >
                      {Number(dateValue.slice(8, 10))}
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-[11px] text-black/50">
                선택일: {formatKoreanDate(pickerDate)} ({formatKoreanWeekday(pickerDate)})
              </p>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-black/70">
                {isWeekendDate(pickerDate) ? '주말 가능 시간' : '평일 가능 시간'}
                <span className="ml-1 font-normal text-black/45">
                  (선택 후 아래에서 완료)
                </span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                {selectableTimes.map((time) => {
                  const selected = draftTimesForDate.has(time)
                  return (
                    <button
                      key={time}
                      type="button"
                      className={[
                        'h-10 border text-sm font-medium',
                        selected
                          ? 'border-black bg-black text-white'
                          : 'border-black/25 hover:bg-black hover:text-white',
                      ].join(' ')}
                      onClick={() => toggleDraftTime(time)}
                    >
                      {time}
                    </button>
                  )
                })}
              </div>
              {draftSlots.length > 0 ? (
                <p className="mt-2 text-[11px] text-black/55">
                  임시 선택 {draftSlots.length}개 · 선택 완료를 눌러 반영합니다
                </p>
              ) : (
                <p className="mt-2 text-[11px] text-black/50">
                  평일: 11:00 14:00 16:00 18:00 20:00 / 주말: 09:00 11:00 14:00
                  16:00 18:00
                </p>
              )}
            </div>

            <button
              type="button"
              className="bs-btn bs-btn-dark mt-5 w-full disabled:opacity-50"
              disabled={draftSlots.length === 0}
              onClick={confirmDatePicker}
            >
              선택 완료
              {draftSlots.length > 0 ? ` (${draftSlots.length})` : ''}
            </button>
          </div>
        </div>
      ) : null}
    </form>
  )
}

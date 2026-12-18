'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Loader2, MessageCircle, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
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
  closeCoachDayShare,
  createCoachDayShare,
  listMyCoachDayShares,
  previewCoachDayLessons,
  reopenCoachDayShare,
  previewCoachDayAll,
  sendCoachDayKakao,
  sendCoachDayKakaoAll,
  type CoachDayAllPreviewItem,
  type CoachDayShareListItem,
} from '@/lib/actions/coach-day-shares'
import type { Instructor } from '@/lib/types'
import { cn } from '@/lib/utils'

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

function formatShareDatesLabel(dates: string[]): string {
  if (dates.length === 0) return ''
  if (dates.length === 1) return formatKoreanDate(dates[0])
  if (dates.length <= 3) return dates.map(formatKoreanDate).join(', ')
  return `${formatKoreanDate(dates[0])} 외 ${dates.length - 1}일`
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

function pickDefaultInstructorId(
  instructors: Instructor[],
  currentInstructorId?: string | null,
  currentUserName?: string | null,
): string {
  if (currentInstructorId && instructors.some((i) => i.id === currentInstructorId)) {
    return currentInstructorId
  }
  const name = currentUserName?.trim()
  if (name) {
    const byName = instructors.find((i) => i.name.trim() === name)
    if (byName) return byName.id
  }
  return instructors[0]?.id ?? ''
}

export function CoachDayShareToolbarButton({
  instructors,
  currentInstructorId,
  currentUserName,
  triggerClassName,
  defaultOpen = false,
}: {
  instructors: Instructor[]
  currentInstructorId?: string | null
  currentUserName?: string | null
  triggerClassName?: string
  defaultOpen?: boolean
}) {
  const today = useMemo(() => toDateValue(new Date()), [])
  const [open, setOpen] = useState(false)
  const didAutoOpenRef = useRef(false)
  const [instructorId, setInstructorId] = useState(() =>
    pickDefaultInstructorId(instructors, currentInstructorId, currentUserName),
  )
  const [selectedDates, setSelectedDates] = useState<string[]>([today])
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [kakaoPending, setKakaoPending] = useState(false)
  const [createdUrl, setCreatedUrl] = useState<string | null>(null)
  const [shares, setShares] = useState<CoachDayShareListItem[]>([])
  const [previewLabels, setPreviewLabels] = useState<string[]>([])
  const [previewLoading, setPreviewLoading] = useState(false)
  const [allItems, setAllItems] = useState<CoachDayAllPreviewItem[]>([])
  const [allLoading, setAllLoading] = useState(false)
  const [allPending, setAllPending] = useState(false)

  const selectedInstructor = instructors.find((i) => i.id === instructorId)
  const monthCells = useMemo(
    () => buildMonthDays(viewMonth.year, viewMonth.month),
    [viewMonth],
  )

  async function refreshShares() {
    const result = await listMyCoachDayShares()
    if (result.error) {
      toast.error(result.error)
      return
    }
    setShares(result.items ?? [])
  }

  useEffect(() => {
    if (!instructors.length) return
    setInstructorId((prev) => {
      if (
        currentInstructorId &&
        instructors.some((item) => item.id === currentInstructorId)
      ) {
        return currentInstructorId
      }
      if (prev && instructors.some((item) => item.id === prev)) return prev
      return pickDefaultInstructorId(instructors, currentInstructorId, currentUserName)
    })
  }, [instructors, currentInstructorId, currentUserName])

  useEffect(() => {
    if (!defaultOpen || didAutoOpenRef.current) return
    didAutoOpenRef.current = true
    const timer = window.setTimeout(() => setOpen(true), 60)
    return () => window.clearTimeout(timer)
  }, [defaultOpen])

  useEffect(() => {
    if (!open) return
    void refreshShares()
  }, [open])

  useEffect(() => {
    if (!open || !instructorId || selectedDates.length === 0) {
      setPreviewLabels([])
      return
    }
    let cancelled = false
    setPreviewLoading(true)
    void previewCoachDayLessons({ instructorId, dates: selectedDates }).then(
      (result) => {
        if (cancelled) return
        setPreviewLoading(false)
        if (result.error) {
          setPreviewLabels([])
          return
        }
        setPreviewLabels(result.labels ?? [])
      },
    )
    return () => {
      cancelled = true
    }
  }, [open, instructorId, selectedDates])

  useEffect(() => {
    if (!open || selectedDates.length === 0) {
      setAllItems([])
      return
    }
    let cancelled = false
    setAllLoading(true)
    void previewCoachDayAll({ dates: selectedDates }).then((result) => {
      if (cancelled) return
      setAllLoading(false)
      setAllItems(result.error ? [] : (result.items ?? []))
    })
    return () => {
      cancelled = true
    }
  }, [open, selectedDates])

  async function handleKakaoAll() {
    if (selectedDates.length === 0) {
      toast.error('날짜를 하나 이상 선택해 주세요.')
      return
    }
    const names = allItems.map((i) => i.instructorName).join(', ')
    if (
      !window.confirm(
        `${formatShareDatesLabel(selectedDates)} 수업을 강사별로 정리해 ${names}에게 카톡을 1통씩 보낼까요?`,
      )
    ) {
      return
    }
    setAllPending(true)
    try {
      const result = await sendCoachDayKakaoAll({ dates: selectedDates })
      if (result.error) {
        toast.error(result.error)
        return
      }
      if (result.sent && result.sent.length > 0) {
        toast.success(`카톡 발송 완료: ${result.sent.join(', ')}`)
      }
      if (result.skipped && result.skipped.length > 0) {
        toast.warning(`보내지 못함: ${result.skipped.join(', ')}`)
      }
      if (result.failed && result.failed.length > 0) {
        toast.error(result.failed.join(' / '))
      }
    } finally {
      setAllPending(false)
    }
  }

  function toggleDate(value: string) {
    setSelectedDates((prev) =>
      prev.includes(value)
        ? prev.filter((d) => d !== value).sort()
        : [...prev, value].sort(),
    )
  }

  async function handleCreate() {
    if (!instructorId) {
      toast.error('강사를 선택해 주세요.')
      return
    }
    if (selectedDates.length === 0) {
      toast.error('날짜를 하나 이상 선택해 주세요.')
      return
    }
    setPending(true)
    try {
      const result = await createCoachDayShare({
        instructorId,
        dates: selectedDates,
        note: note || undefined,
      })
      if (result.error || !result.url) {
        toast.error(result.error ?? '생성에 실패했습니다.')
        return
      }
      setCreatedUrl(result.url)
      try {
        await navigator.clipboard.writeText(result.url)
        toast.success('수업 공유 링크가 복사되었습니다.')
      } catch {
        toast.success('수업 공유 링크가 생성되었습니다.')
      }
      await refreshShares()
    } finally {
      setPending(false)
    }
  }

  async function handleKakao() {
    if (!instructorId) {
      toast.error('강사를 선택해 주세요.')
      return
    }
    if (selectedDates.length === 0) {
      toast.error('날짜를 하나 이상 선택해 주세요.')
      return
    }
    setKakaoPending(true)
    try {
      const result = await sendCoachDayKakao({
        instructorId,
        dates: selectedDates,
        shareUrl: createdUrl ?? undefined,
      })
      if (result.error) {
        toast.error(result.error)
        return
      }
      toast.success('카카오톡으로 수업 목록을 보냈습니다.')
    } finally {
      setKakaoPending(false)
    }
  }

  async function handleCopy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('링크가 복사되었습니다.')
    } catch {
      toast.error('복사에 실패했습니다.')
    }
  }

  async function handleClose(id: string) {
    const result = await closeCoachDayShare(id)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success('공유 링크를 마감했습니다.')
    await refreshShares()
  }

  async function handleReopen(id: string) {
    const result = await reopenCoachDayShare(id)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success('공유 링크를 다시 열었습니다.')
    await refreshShares()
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
          <Share2 className="mr-1 h-3 w-3 md:h-3.5 md:w-3.5" />
          오늘 수업 공유
        </Button>
      </DialogTrigger>
      <DialogContent
        mobileSheet
        className="flex max-h-[min(90dvh,880px)] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-4 text-left">
          <DialogTitle>강사 일일 수업 공유</DialogTitle>
          <DialogDescription>
            강사와 날짜(복수)를 고르면 실시간 수업 목록 링크를 만들고, 카카오톡으로도 보낼 수
            있습니다.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
          <div>
            <Label className="mb-1.5 block">강사</Label>
            <Select value={instructorId} onValueChange={setInstructorId}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="강사 선택" />
              </SelectTrigger>
              <SelectContent>
                {instructors.map((instructor) => (
                  <SelectItem key={instructor.id} value={instructor.id}>
                    {instructor.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label>날짜 (복수 선택)</Label>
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
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground">
              {['월', '화', '수', '목', '금', '토', '일'].map((label) => (
                <div key={label} className="py-1 font-medium">
                  {label}
                </div>
              ))}
              {monthCells.map((value, index) =>
                value ? (
                  <button
                    key={value}
                    type="button"
                    onClick={() => toggleDate(value)}
                    className={cn(
                      'rounded-md py-1.5 text-xs font-medium transition-colors',
                      selectedDates.includes(value)
                        ? 'bg-primary text-primary-foreground'
                        : 'hover:bg-muted',
                    )}
                  >
                    {Number(value.slice(8))}
                  </button>
                ) : (
                  <div key={`empty-${index}`} />
                ),
              )}
            </div>
            {selectedDates.length > 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                선택: {formatShareDatesLabel(selectedDates)}
              </p>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">날짜를 눌러 선택하세요.</p>
            )}
          </div>

          <div>
            <Label htmlFor="coach-day-note" className="mb-1.5 block">
              메모 (선택)
            </Label>
            <Input
              id="coach-day-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="예: 이번 주 일정 확인용"
              className="h-9"
            />
          </div>

          <div className="rounded-md border">
            <p className="border-b bg-muted/40 px-3 py-1.5 text-xs font-semibold">
              {selectedInstructor?.name ?? '강사'} · {formatShareDatesLabel(selectedDates) || '날짜 없음'}{' '}
              미리보기
              {!previewLoading ? (
                <span className="font-normal text-muted-foreground">
                  {' · '}
                  {previewLabels.length}건
                </span>
              ) : null}
            </p>
            {previewLoading ? (
              <p className="flex items-center gap-1.5 px-3 py-2.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                불러오는 중…
              </p>
            ) : previewLabels.length === 0 ? (
              <p className="px-3 py-2.5 text-xs text-muted-foreground">수업 없음</p>
            ) : (
              <ul className="max-h-40 space-y-1 overflow-y-auto px-3 py-2 text-[13px]">
                {previewLabels.map((label) => (
                  <li key={label} className="truncate font-medium">
                    {label}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              type="button"
              className="w-full"
              disabled={pending || !instructorId || selectedDates.length === 0}
              onClick={() => void handleCreate()}
            >
              {pending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  생성 중…
                </>
              ) : (
                '링크 만들고 복사'
              )}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={
                kakaoPending ||
                !instructorId ||
                selectedDates.length === 0 ||
                previewLabels.length === 0
              }
              onClick={() => void handleKakao()}
            >
              {kakaoPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  보내는 중…
                </>
              ) : (
                <>
                  <MessageCircle className="mr-1.5 h-4 w-4" />
                  카카오로 보내기
                </>
              )}
            </Button>
          </div>

          <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
            <p className="text-sm font-semibold">그날 수업 한번에 보내기</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              선택한 날짜에 수업이 있는 강사 모두에게, 각자 수업을 정리한 카톡 1통씩 보냅니다.
            </p>
            {allLoading ? (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                불러오는 중…
              </p>
            ) : allItems.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">보낼 수업 없음</p>
            ) : (
              <ul className="mt-2 space-y-0.5 text-xs">
                {allItems.map((item) => (
                  <li key={item.instructorId}>
                    <span className="font-medium">{item.instructorName}</span> · {item.count}건
                    {item.hasPhone ? null : (
                      <span className="text-red-600"> (연락처 없음)</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Button
              type="button"
              className="mt-3 w-full"
              disabled={
                allPending ||
                allLoading ||
                allItems.filter((i) => i.hasPhone).length === 0
              }
              onClick={() => void handleKakaoAll()}
            >
              {allPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  보내는 중…
                </>
              ) : (
                <>
                  <MessageCircle className="mr-1.5 h-4 w-4" />
                  전체 강사에게 한번에 보내기
                </>
              )}
            </Button>
          </div>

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

          {shares.length > 0 ? (
            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-semibold">최근 공유</p>
              {shares.map((share) => (
                <div
                  key={share.id}
                  className="flex flex-col gap-2 rounded-md border p-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 text-xs">
                    <p className="font-medium">
                      <span
                        className={
                          share.status === 'open'
                            ? 'text-emerald-600'
                            : 'text-red-600'
                        }
                      >
                        {share.status === 'open' ? '진행 중' : '마감'}
                      </span>
                      {' · '}
                      {share.instructorName} ·{' '}
                      {formatShareDatesLabel(share.shareDates)}
                    </p>
                    <p className="truncate text-muted-foreground">{share.url}</p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => void handleCopy(share.url)}
                    >
                      복사
                    </Button>
                    {share.status === 'open' ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8"
                        onClick={() => void handleClose(share.id)}
                      >
                        마감
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8"
                        onClick={() => void handleReopen(share.id)}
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

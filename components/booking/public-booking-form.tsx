'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Clock, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  submitPublicBooking,
  type PublicBookingOffer,
} from '@/lib/actions/booking-offers'
import {
  MAX_BOOKING_SLOTS,
  sortBookingSlotsByTime,
  type BookingSlotKey,
} from '@/lib/public-booking-multi'
import { formatBookingMemberHeadline } from '@/lib/booking-offer-member'
import {
  BOOKING_LINK_EXPIRED_NOTICE,
  BOOKING_LINK_EXPIRY_NOTICE,
} from '@/lib/booking-offer-copy'
import { cn } from '@/lib/utils'

function formatKoreanDate(value: string): string {
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${week})`
}

function formatShortDate(value: string): string {
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  const week = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()]
  return `${d.getMonth() + 1}/${d.getDate()}(${week})`
}

function formatPressedAtShort(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${mm}/${dd}/${hh}:${min}`
}

export function PublicBookingForm({
  offer,
}: {
  offer: PublicBookingOffer
}) {
  const router = useRouter()
  /** 여러 날짜·시간을 골라 한 번에 예약 — 슬롯 id 를 토글로 쌓는다 */
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([])
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [age, setAge] = useState('')
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState<{
    slots: BookingSlotKey[]
    name: string
    bookedAtShort?: string
  } | null>(null)

  const slotsByDate = useMemo(() => {
    const map = new Map<string, typeof offer.slots>()
    for (const slot of offer.slots) {
      const list = map.get(slot.date) ?? []
      list.push(slot)
      map.set(slot.date, list)
    }
    return Array.from(map.entries())
  }, [offer.slots])

  const [activeDate, setActiveDate] = useState(
    () =>
      slotsByDate.find(([, slots]) => slots.some((slot) => slot.remaining > 0))?.[0] ??
      slotsByDate[0]?.[0] ??
      '',
  )

  // 다른 분이 먼저 예약해 마감됐거나 수정된 슬롯은 선택에서 조용히 뺀다
  useEffect(() => {
    setSelectedSlotIds((prev) => {
      const next = prev.filter((id) => {
        const slot = offer.slots.find((item) => item.id === id)
        return Boolean(slot && slot.remaining > 0)
      })
      return next.length === prev.length ? prev : next
    })
  }, [offer.slots])

  const activeSlots = useMemo(() => {
    const key = activeDate || slotsByDate[0]?.[0]
    return slotsByDate.find(([date]) => date === key)?.[1] ?? []
  }, [activeDate, slotsByDate])

  const bookableCount = useMemo(
    () => offer.slots.filter((slot) => slot.remaining > 0).length,
    [offer.slots],
  )

  /** 선택한 슬롯 전체 — 날짜·시간 순 정렬 */
  const selectedSlots = useMemo(() => {
    const idSet = new Set(selectedSlotIds)
    return sortBookingSlotsByTime(offer.slots.filter((slot) => idSet.has(slot.id)))
  }, [offer.slots, selectedSlotIds])

  /** 날짜별 선택 개수 — 날짜 버튼에 표시 */
  const selectedCountByDate = useMemo(() => {
    const counts = new Map<string, number>()
    for (const slot of selectedSlots) {
      counts.set(slot.date, (counts.get(slot.date) ?? 0) + 1)
    }
    return counts
  }, [selectedSlots])

  const selectedSlotIdSet = useMemo(() => new Set(selectedSlotIds), [selectedSlotIds])
  const selectedDateCount = selectedCountByDate.size

  const activeBookableIds = useMemo(
    () => activeSlots.filter((slot) => slot.remaining > 0).map((slot) => slot.id),
    [activeSlots],
  )
  const allActiveSelected =
    activeBookableIds.length > 0 &&
    activeBookableIds.every((id) => selectedSlotIdSet.has(id))

  function toggleSlot(slotId: string) {
    if (selectedSlotIdSet.has(slotId)) {
      setSelectedSlotIds(selectedSlotIds.filter((id) => id !== slotId))
      return
    }
    if (selectedSlotIds.length >= MAX_BOOKING_SLOTS) {
      toast.error(`한 번에 최대 ${MAX_BOOKING_SLOTS}개 시간까지 선택할 수 있습니다.`)
      return
    }
    setSelectedSlotIds([...selectedSlotIds, slotId])
  }

  /** 지금 보고 있는 날짜의 받을 수 있는 시간을 한 번에 고르거나 빼기 */
  function toggleActiveDateAll() {
    if (activeBookableIds.length === 0) return
    if (allActiveSelected) {
      const removeSet = new Set(activeBookableIds)
      setSelectedSlotIds(selectedSlotIds.filter((id) => !removeSet.has(id)))
      return
    }
    const missing = activeBookableIds.filter((id) => !selectedSlotIdSet.has(id))
    const room = MAX_BOOKING_SLOTS - selectedSlotIds.length
    if (room <= 0) {
      toast.error(`한 번에 최대 ${MAX_BOOKING_SLOTS}개 시간까지 선택할 수 있습니다.`)
      return
    }
    if (missing.length > room) {
      toast.error(`최대 ${MAX_BOOKING_SLOTS}개까지만 선택할 수 있어 ${room}개만 추가했습니다.`)
    }
    setSelectedSlotIds([...selectedSlotIds, ...missing.slice(0, room)])
  }

  function clearSelection() {
    setSelectedSlotIds([])
  }

  if (offer.status !== 'open' || offer.expired) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">예약 불가</h1>
        <p className="mt-2 text-sm text-zinc-600">
          {offer.expired
            ? '만료된 예약 링크입니다.'
            : '마감된 예약 링크입니다. 센터에 다시 문의해 주세요.'}
        </p>
        {offer.expired ? (
          <p className="mt-2 rounded-md bg-zinc-50 px-3 py-2 text-[12px] leading-relaxed text-zinc-600">
            {BOOKING_LINK_EXPIRED_NOTICE}
          </p>
        ) : null}
      </div>
    )
  }

  if (offer.slots.length === 0 || bookableCount === 0) {
    const appliedSlots = offer.slots.filter((slot) => slot.bookedCount > 0)
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">예약 마감</h1>
        <p className="mt-2 text-sm text-zinc-600">
          선택 가능한 시간이 모두 예약되었습니다.
        </p>
        {appliedSlots.length > 0 ? (
          <ul className="mt-4 space-y-1.5">
            {appliedSlots.map((slot) => (
              <li key={slot.id} className="text-sm text-zinc-800">
                {formatShortDate(slot.date)} {slot.time}{' '}
                <span className="font-semibold text-emerald-700">
                  신청완료({slot.bookedCount})
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    )
  }

  if (done) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">
          예약 완료 ({done.slots.length}건)
          {done.bookedAtShort ? (
            <span className="ml-1 text-[12px] font-normal tabular-nums text-zinc-600">
              ({done.bookedAtShort})
            </span>
          ) : null}
        </h1>

        <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3">
          <p className="text-xs font-medium text-zinc-500">
            신청한 예약 시간 {done.slots.length}건
          </p>
          <ul className="mt-1.5 space-y-1">
            {done.slots.map((slot) => (
              <li
                key={`${slot.date}-${slot.time}`}
                className="text-base font-bold tracking-tight text-zinc-900"
              >
                {formatKoreanDate(slot.date)} {slot.time}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm font-semibold text-zinc-700">{done.name}</p>
        </div>

        <p className="mt-3 text-[12px] leading-relaxed text-zinc-600">
          입력하신 연락처로 예약 날짜·시간·이름이 담긴 카카오톡 안내가 발송됩니다.
          <br />
          카카오톡을 받지 못하신 경우 센터로 문의해 주세요.
        </p>
        <p className="mt-2 text-[12px] leading-relaxed text-zinc-600">
          다른 분이 먼저 예약을 마치신 경우에는
          <br />
          부득이하게 예약이 취소될 수 있는 점 양해 부탁드립니다.
        </p>
      </div>
    )
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (selectedSlots.length === 0) {
      toast.error('날짜와 시간을 선택해 주세요.')
      return
    }
    // 지정 회원 링크 — 이름·나이는 회원 저장값을 쓰고 시간만 고른다
    if (!offer.member) {
      if (!name.trim()) {
        toast.error('이름을 입력해 주세요.')
        return
      }
      if (!age.trim()) {
        toast.error('나이(만)를 입력해 주세요.')
        return
      }
    } else if (offer.member.phoneRequired && !phone.trim()) {
      toast.error('연락처를 입력해 주세요.')
      return
    }
    setPending(true)
    try {
      const result = await submitPublicBooking({
        token: offer.token,
        slotIds: selectedSlots.map((slot) => slot.id),
        name: offer.member?.name ?? name,
        phone,
        age: offer.member ? undefined : age,
      })
      if (result.error || !result.booked) {
        toast.error(result.error ?? '예약에 실패했습니다.')
        // 방금 다른 분이 마감했을 수 있으니 남은 자리를 다시 불러온다
        router.refresh()
        return
      }
      const bookedSlots =
        result.bookedSlots && result.bookedSlots.length > 0
          ? result.bookedSlots
          : [result.booked]
      const now = new Date()
      setDone({
        slots: bookedSlots.map((slot) => ({ date: slot.date, time: slot.time })),
        name: offer.member?.name ?? name.trim(),
        bookedAtShort:
          result.booked.bookedAtShort || formatPressedAtShort(now),
      })
    } catch {
      toast.error('예약 처리 중 오류가 발생했습니다.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      className="rounded-xl border bg-white p-5 shadow-sm sm:p-6"
    >
      <h1 className="text-xl font-bold tracking-tight">수업 예약</h1>
      <p className="mt-1 text-sm text-zinc-600">
        ONE STEP TRAINING CENTER · 날짜를 고른 뒤 시간을 선택해 주세요.
      </p>
      <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
        다른 날짜의 시간도 함께 골라 한 번에 예약할 수 있어요. (최대 {MAX_BOOKING_SLOTS}건)
      </p>
      <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-relaxed text-zinc-500">
        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
        <span>{BOOKING_LINK_EXPIRY_NOTICE}</span>
      </p>
      {offer.member ? (
        <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3">
          <p className="text-[11px] font-medium text-zinc-500">예약자</p>
          <p className="mt-0.5 break-keep text-base font-bold leading-snug tracking-tight text-zinc-900">
            {formatBookingMemberHeadline(offer.member)}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-zinc-600">
            이름·나이 입력 없이 시간만 선택하면 바로 예약됩니다.
          </p>
        </div>
      ) : null}
      {offer.note ? (
        <p className="mt-3 rounded-md bg-zinc-100 px-3 py-2 text-sm text-zinc-700">
          {offer.note}
        </p>
      ) : null}

      <div className="mt-6">
        <p className="mb-2 text-sm font-semibold">날짜</p>
        <div className="flex flex-wrap gap-2">
          {slotsByDate.map(([date, slots]) => {
            const active = (activeDate || slotsByDate[0]?.[0]) === date
            const appliedCount = slots.reduce(
              (sum, slot) => sum + slot.bookedCount,
              0,
            )
            const selectedCount = selectedCountByDate.get(date) ?? 0
            const dateFull = slots.every((slot) => slot.remaining <= 0)
            return (
              <button
                key={date}
                type="button"
                disabled={dateFull}
                onClick={() => setActiveDate(date)}
                className={cn(
                  'min-w-[5.5rem] rounded-lg border px-3 py-2.5 text-center transition-colors',
                  active
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white hover:border-zinc-400',
                  dateFull && 'cursor-not-allowed bg-zinc-100 opacity-70 hover:border-zinc-200',
                )}
              >
                <span className="block text-sm font-semibold">
                  {formatShortDate(date)}
                </span>
                {dateFull ? (
                  <span
                    className={cn(
                      'mt-0.5 block text-[11px] font-semibold',
                      active ? 'text-red-200' : 'text-red-600',
                    )}
                  >
                    마감
                  </span>
                ) : appliedCount > 0 ? (
                  <span
                    className={cn(
                      'mt-0.5 block text-[11px] font-semibold',
                      active ? 'text-emerald-200' : 'text-emerald-700',
                    )}
                  >
                    신청완료({appliedCount})
                  </span>
                ) : null}
                {selectedCount > 0 ? (
                  <span
                    className={cn(
                      'mt-0.5 block text-[11px] font-semibold',
                      active ? 'text-[#AAFF00]' : 'text-zinc-900',
                    )}
                  >
                    선택 {selectedCount}개
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            시간
            {(activeDate || slotsByDate[0]?.[0]) ? (
              <span className="ml-1 font-normal text-zinc-500">
                · {formatKoreanDate(activeDate || slotsByDate[0][0])}
              </span>
            ) : null}
          </p>
          {activeBookableIds.length > 1 ? (
            <button
              type="button"
              onClick={toggleActiveDateAll}
              className="shrink-0 rounded-md border border-zinc-300 px-2 py-1 text-[11px] font-semibold text-zinc-700 transition-colors hover:border-zinc-900 hover:text-zinc-900"
            >
              {allActiveSelected ? '이 날짜 선택 해제' : '이 날짜 모두 선택'}
            </button>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {activeSlots.map((slot) => {
            const selected = selectedSlotIdSet.has(slot.id)
            const full = slot.remaining <= 0
            const applied = slot.bookedCount > 0
            return (
              <button
                key={slot.id}
                type="button"
                disabled={full}
                aria-pressed={selected}
                onClick={() => toggleSlot(slot.id)}
                className={cn(
                  'rounded-lg border px-3 py-3 text-center transition-colors',
                  full && 'cursor-not-allowed opacity-70',
                  selected
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white hover:border-zinc-400',
                  full && !selected && 'hover:border-zinc-200',
                )}
              >
                <span className="flex items-center justify-center gap-1 text-base font-semibold tabular-nums">
                  {selected ? <Check className="h-4 w-4" aria-hidden /> : null}
                  {slot.time}
                </span>
                {applied ? (
                  <span
                    className={cn(
                      'mt-0.5 block text-[11px] font-semibold',
                      selected ? 'text-emerald-200' : 'text-emerald-700',
                    )}
                  >
                    신청완료({slot.bookedCount})
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>

      {selectedSlots.length > 0 ? (
        <div className="mt-4 rounded-md bg-zinc-50 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-zinc-700">
              선택:{' '}
              <span className="font-semibold">
                {selectedDateCount}일 · {selectedSlots.length}건
              </span>
            </p>
            <button
              type="button"
              onClick={clearSelection}
              className="shrink-0 text-[11px] font-semibold text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline"
            >
              모두 해제
            </button>
          </div>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {selectedSlots.map((slot) => (
              <li key={slot.id}>
                <button
                  type="button"
                  onClick={() => toggleSlot(slot.id)}
                  aria-label={`${formatShortDate(slot.date)} ${slot.time} 선택 해제`}
                  className="inline-flex items-center gap-1 rounded-full border border-zinc-900 bg-zinc-900 px-2.5 py-1 text-xs font-semibold tabular-nums text-white transition-colors hover:bg-zinc-700"
                >
                  {formatShortDate(slot.date)} {slot.time}
                  <X className="h-3 w-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!offer.member || offer.member.phoneRequired ? (
        <div className="mt-6 grid gap-3">
          {!offer.member ? (
            <>
              <div>
                <Label htmlFor="book-name" className="mb-1.5 block text-zinc-900">
                  이름
                </Label>
                <Input
                  id="book-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoComplete="name"
                  className="h-11 border-zinc-300 bg-white text-base text-zinc-900 shadow-none placeholder:text-zinc-500 focus-visible:border-zinc-900 focus-visible:ring-zinc-900/15 [&:-webkit-autofill]:[-webkit-text-fill-color:#18181b] [&:-webkit-autofill]:[box-shadow:inset_0_0_0_1000px_#fff]"
                />
              </div>
              <div>
                <Label htmlFor="book-age" className="mb-1.5 block text-zinc-900">
                  나이 (만)
                </Label>
                <Input
                  id="book-age"
                  value={age}
                  onChange={(e) => setAge(e.target.value.replace(/[^\d]/g, ''))}
                  required
                  inputMode="numeric"
                  placeholder="예: 12"
                  className="h-11 border-zinc-300 bg-white text-base text-zinc-900 shadow-none placeholder:text-zinc-500 focus-visible:border-zinc-900 focus-visible:ring-zinc-900/15 [&:-webkit-autofill]:[-webkit-text-fill-color:#18181b] [&:-webkit-autofill]:[box-shadow:inset_0_0_0_1000px_#fff]"
                />
              </div>
            </>
          ) : null}
          <div>
            <Label htmlFor="book-phone" className="mb-1.5 block text-zinc-900">
              연락처
            </Label>
            <Input
              id="book-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              type="tel"
              autoComplete="tel"
              placeholder="010-0000-0000"
              className="h-11 border-zinc-300 bg-white text-base text-zinc-900 shadow-none placeholder:text-zinc-500 focus-visible:border-zinc-900 focus-visible:ring-zinc-900/15 [&:-webkit-autofill]:[-webkit-text-fill-color:#18181b] [&:-webkit-autofill]:[box-shadow:inset_0_0_0_1000px_#fff]"
            />
          </div>
        </div>
      ) : null}

      <Button
        type="submit"
        className="mt-6 h-11 w-full"
        disabled={pending || selectedSlots.length === 0}
      >
        {pending ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            예약 중…
          </>
        ) : selectedSlots.length === 0 ? (
          '시간을 선택해 주세요'
        ) : selectedSlots.length === 1 ? (
          '이 시간으로 예약하기'
        ) : (
          `${selectedDateCount}일 ${selectedSlots.length}건 예약하기`
        )}
      </Button>
      {offer.member && !offer.member.phoneRequired ? (
        <p className="mt-2 text-center text-[12px] leading-relaxed text-zinc-500">
          시간만 선택하면 바로 예약돼요.
        </p>
      ) : null}
    </form>
  )
}

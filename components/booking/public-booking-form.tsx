'use client'

import { useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  submitPublicBooking,
  type PublicBookingOffer,
} from '@/lib/actions/booking-offers'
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
  const [slotId, setSlotId] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [age, setAge] = useState('')
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState<{
    date: string
    time: string
    name: string
    bookedAt?: string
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

  const [activeDate, setActiveDate] = useState(() => slotsByDate[0]?.[0] ?? '')

  const activeSlots = useMemo(() => {
    const key = activeDate || slotsByDate[0]?.[0]
    return slotsByDate.find(([date]) => date === key)?.[1] ?? []
  }, [activeDate, slotsByDate])

  const bookableCount = useMemo(
    () => offer.slots.filter((slot) => slot.remaining > 0).length,
    [offer.slots],
  )

  const selectedSlot = useMemo(
    () => offer.slots.find((s) => s.id === slotId) ?? null,
    [offer.slots, slotId],
  )

  if (offer.status !== 'open' || offer.expired) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">예약 불가</h1>
        <p className="mt-2 text-sm text-zinc-600">
          {offer.expired
            ? '만료된 예약 링크입니다.'
            : '마감된 예약 링크입니다. 센터에 다시 문의해 주세요.'}
        </p>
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
          예약이 완료되었습니다
          {done.bookedAtShort ? (
            <span className="ml-1 text-[12px] font-normal tabular-nums text-zinc-600">
              ({done.bookedAtShort})
            </span>
          ) : null}
        </h1>

        <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3">
          <p className="text-xs font-medium text-zinc-500">신청한 예약 시간</p>
          <p className="mt-1 text-lg font-bold tracking-tight text-zinc-900">
            {formatKoreanDate(done.date)} {done.time} {done.name}
          </p>
        </div>

        <p className="mt-3 text-[12px] leading-relaxed text-zinc-600">
          다른 분이 먼저 예약을 마치신 경우에는
          <br />
          부득이하게 예약이 취소될 수 있는 점 양해 부탁드립니다.
        </p>
      </div>
    )
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!slotId || !selectedSlot || selectedSlot.remaining <= 0) {
      toast.error('날짜와 시간을 선택해 주세요.')
      return
    }
    if (!age.trim()) {
      toast.error('나이(만)를 입력해 주세요.')
      return
    }
    setPending(true)
    try {
      const result = await submitPublicBooking({
        token: offer.token,
        slotId,
        name,
        phone,
        age,
      })
      if (result.error || !result.booked) {
        toast.error(result.error ?? '예약에 실패했습니다.')
        return
      }
      const now = new Date()
      setDone({
        ...result.booked,
        name: name.trim(),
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
            return (
              <button
                key={date}
                type="button"
                onClick={() => {
                  setActiveDate(date)
                  if (selectedSlot?.date !== date) setSlotId('')
                }}
                className={cn(
                  'min-w-[5.5rem] rounded-lg border px-3 py-2.5 text-center transition-colors',
                  active
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white hover:border-zinc-400',
                )}
              >
                <span className="block text-sm font-semibold">
                  {formatShortDate(date)}
                </span>
                {appliedCount > 0 ? (
                  <span
                    className={cn(
                      'mt-0.5 block text-[11px] font-semibold',
                      active ? 'text-emerald-200' : 'text-emerald-700',
                    )}
                  >
                    신청완료({appliedCount})
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-5">
        <p className="mb-2 text-sm font-semibold">
          시간
          {(activeDate || slotsByDate[0]?.[0]) ? (
            <span className="ml-1 font-normal text-zinc-500">
              · {formatKoreanDate(activeDate || slotsByDate[0][0])}
            </span>
          ) : null}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {activeSlots.map((slot) => {
            const selected = slotId === slot.id
            const full = slot.remaining <= 0
            const applied = slot.bookedCount > 0
            return (
              <button
                key={slot.id}
                type="button"
                disabled={full}
                onClick={() => setSlotId(slot.id)}
                className={cn(
                  'rounded-lg border px-3 py-3 text-center transition-colors',
                  full && 'cursor-not-allowed opacity-70',
                  selected
                    ? 'border-zinc-900 bg-zinc-900 text-white'
                    : 'border-zinc-200 bg-white hover:border-zinc-400',
                  full && !selected && 'hover:border-zinc-200',
                )}
              >
                <span className="block text-base font-semibold tabular-nums">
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

      {selectedSlot ? (
        <p className="mt-4 rounded-md bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
          선택:{' '}
          <span className="font-semibold">
            {formatShortDate(selectedSlot.date)} {selectedSlot.time}
          </span>
        </p>
      ) : null}

      <div className="mt-6 grid gap-3">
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

      <Button type="submit" className="mt-6 h-11 w-full" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            예약 중…
          </>
        ) : (
          '이 시간으로 예약하기'
        )}
      </Button>
    </form>
  )
}

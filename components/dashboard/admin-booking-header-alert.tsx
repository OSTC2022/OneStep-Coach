'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  getAdminBookingAlerts,
  type AdminBookingAlert,
} from '@/lib/actions/admin-booking-alerts'
import { cn } from '@/lib/utils'

export function AdminBookingHeaderAlert() {
  const [latest, setLatest] = useState<AdminBookingAlert | null>(null)
  const [count, setCount] = useState(0)

  const load = useCallback(async () => {
    const items = await getAdminBookingAlerts()
    setLatest(items[0] ?? null)
    setCount(items.length)
  }, [])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => {
      void load()
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [load])

  if (!latest) return null

  return (
    <Link
      href="/dashboard/calendar"
      className={cn(
        'min-w-0 flex-1 rounded-md border border-border/70 bg-muted/40 px-2.5 py-1.5',
        'transition-colors hover:bg-muted/70',
      )}
      title="캘린더에서 예약 확인"
    >
      <p className="truncate text-[12px] font-semibold leading-tight text-foreground">
        예약이 완료되었습니다
        {latest.pressedAtShort ? (
          <span className="ml-1 font-normal tabular-nums text-muted-foreground">
            ({latest.pressedAtShort})
          </span>
        ) : null}
        {count > 1 ? (
          <span className="ml-1 font-normal text-muted-foreground">
            · 최근 {count}건
          </span>
        ) : null}
      </p>
      <p className="mt-0.5 truncate text-[11px] leading-tight text-muted-foreground">
        {latest.slotLabel} {latest.name}
      </p>
    </Link>
  )
}

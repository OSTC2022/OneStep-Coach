'use client'

import { useEffect, useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Loader2, Watch } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { getMyGarminConnectionStatus } from '@/lib/actions/garmin'
import type { GarminConnectionPublic } from '@/lib/garmin/types'
import { cn } from '@/lib/utils'

const EMPTY_STATUS: GarminConnectionPublic = {
  connected: false,
  garminUserId: null,
  connectedAt: null,
  permissions: [],
  configured: true,
}

function useGarminConnection(initial?: GarminConnectionPublic) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [status, setStatus] = useState<GarminConnectionPublic>(initial ?? EMPTY_STATUS)
  const [loading, setLoading] = useState(!initial)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (initial) {
      setStatus(initial)
      setLoading(false)
      return
    }
    let cancelled = false
    void getMyGarminConnectionStatus()
      .then((next) => {
        if (!cancelled) setStatus(next)
      })
      .catch(() => {
        if (!cancelled) setStatus(EMPTY_STATUS)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [initial])

  useEffect(() => {
    const flag = searchParams.get('garmin')
    if (!flag) return

    if (flag === 'connected') {
      toast.success('가민(Garmin) 연동이 완료되었습니다.')
      setStatus((current) => ({ ...current, connected: true, configured: true }))
    } else if (flag === 'error') {
      toast.error('가민 연동에 실패했습니다.')
    }

    const next = new URLSearchParams(searchParams.toString())
    next.delete('garmin')
    next.delete('reason')
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [pathname, router, searchParams])

  function connect() {
    const returnPath = pathname.startsWith('/dashboard/running-portal')
      ? '/dashboard/running-portal'
      : pathname.startsWith('/dashboard/profile') || pathname.startsWith('/dashboard/my/profile')
        ? pathname
        : '/dashboard/my'
    window.location.href = `/api/garmin/connect?return=${encodeURIComponent(returnPath)}`
  }

  function disconnect() {
    startTransition(async () => {
      try {
        const response = await fetch('/api/garmin/disconnect', { method: 'POST' })
        const json = (await response.json()) as { ok?: boolean; error?: string }
        if (!response.ok || !json.ok) {
          toast.error('연동 해제에 실패했습니다.', { description: json.error })
          return
        }
        setStatus((current) => ({
          ...current,
          connected: false,
          garminUserId: null,
          connectedAt: null,
          permissions: [],
        }))
        toast.success('가민 연동을 해제했습니다.')
        router.refresh()
      } catch (error) {
        toast.error('연동 해제에 실패했습니다.', {
          description: error instanceof Error ? error.message : undefined,
        })
      }
    })
  }

  return { status, loading, pending, connect, disconnect }
}

function GarminStatusLight({
  connected,
  loading,
}: {
  connected: boolean
  loading: boolean
}) {
  const label = loading ? '가민 연동 확인 중' : connected ? '가민 연동됨' : '가민 미연동'

  return (
    <span
      className={cn(
        'h-2.5 w-2.5 shrink-0 rounded-full',
        loading
          ? 'bg-zinc-500'
          : connected
            ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]'
            : 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.95)]',
      )}
      title={label}
      aria-hidden
    />
  )
}

/** 상단 헤더용 콤팩트 버튼 */
export function GarminHeaderButton({
  className,
  initial,
}: {
  className?: string
  initial?: GarminConnectionPublic
}) {
  const { status, loading, pending, connect, disconnect } = useGarminConnection(initial)

  const label = status.connected ? '가민 연동됨' : '가민 연동하기'
  const statusLabel = loading
    ? '가민 연동 확인 중'
    : status.connected
      ? '가민 연동됨'
      : '가민 미연동'

  function handleHeaderClick() {
    if (status.connected) {
      if (window.confirm('가민 연동을 해제할까요?')) disconnect()
      return
    }
    connect()
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(
        'h-8 shrink-0 gap-1.5 border-[#AAFF00]/50 px-2.5 text-[#AAFF00] hover:bg-[#AAFF00]/10 hover:text-[#AAFF00]',
        status.connected && 'bg-[#AAFF00]/10',
        className,
      )}
      disabled={loading || pending}
      onClick={handleHeaderClick}
      aria-label={`${label}, ${statusLabel}`}
      title={statusLabel}
    >
      {loading || pending ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#AAFF00]" />
      ) : (
        <Watch className="h-4 w-4 shrink-0 text-[#AAFF00]" />
      )}
      <span>{label}</span>
      <GarminStatusLight connected={status.connected} loading={loading} />
    </Button>
  )
}

/** 프로필·포털용 카드 */
export function GarminConnectCard({
  initial,
  className,
  compact = false,
}: {
  initial?: GarminConnectionPublic
  className?: string
  compact?: boolean
}) {
  const { status, loading, pending, connect, disconnect } = useGarminConnection(initial)

  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-xl border border-border bg-card px-3 py-3',
        compact ? null : 'sm:flex-row sm:items-center sm:justify-between sm:gap-3',
        className,
      )}
    >
      <div className="min-w-0 space-y-0.5">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Watch className="h-4 w-4 shrink-0 text-[#AAFF00]" />
          {status.connected ? '가민 연동됨' : '가민(Garmin) 연동'}
          <GarminStatusLight connected={status.connected} loading={loading} />
        </p>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {status.connected
            ? '연동 이후 새로 기록한 러닝이 마일리지 챌린지·랭킹에 자동 반영됩니다.'
            : '가민 커넥트를 연결하면 러닝 기록이 자동으로 반영됩니다.'}
        </p>
      </div>
      <div className={cn('flex shrink-0 items-center gap-2', compact && 'justify-end')}>
        {loading ? (
          <Button type="button" variant="outline" size="sm" className="h-8" disabled>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          </Button>
        ) : status.connected ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={pending}
            onClick={disconnect}
          >
            {pending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            연동 해제
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="h-8 text-xs"
            onClick={connect}
          >
            가민 연동하기
          </Button>
        )}
      </div>
    </div>
  )
}

'use client'

import { useEffect, useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Activity, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { getMyStravaConnectionStatus } from '@/lib/actions/strava'
import type { StravaConnectionPublic } from '@/lib/strava/types'
import { cn } from '@/lib/utils'

const EMPTY_STATUS: StravaConnectionPublic = {
  connected: false,
  athleteId: null,
  connectedAt: null,
  configured: true,
}

export const STRAVA_CONNECT_HINT =
  '애플워치·갤럭시워치·NRC 사용자는 Strava 앱에 기록을 연결한 뒤 여기서 1회만 연동하면 자동 반영됩니다.'

export const STRAVA_DUPLICATE_HINT =
  '가민과 Strava를 둘 다 연결하면 같은 날짜·10분 안의 같은 거리 기록은 한 번만 저장됩니다.'

function useStravaConnection(initial?: StravaConnectionPublic) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [status, setStatus] = useState<StravaConnectionPublic>(initial ?? EMPTY_STATUS)
  const [loading, setLoading] = useState(!initial)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    if (initial) {
      setStatus(initial)
      setLoading(false)
      return
    }
    let cancelled = false
    void getMyStravaConnectionStatus()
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
    const flag = searchParams.get('strava')
    if (!flag) return

    if (flag === 'connected') {
      toast.success('Strava 연동이 완료되었습니다.')
      setStatus((current) => ({ ...current, connected: true, configured: true }))
    } else if (flag === 'error') {
      toast.error('Strava 연동에 실패했습니다.')
    }

    const next = new URLSearchParams(searchParams.toString())
    next.delete('strava')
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
    window.location.href = `/api/strava/connect?return=${encodeURIComponent(returnPath)}`
  }

  function disconnect() {
    startTransition(async () => {
      try {
        const response = await fetch('/api/strava/disconnect', { method: 'POST' })
        const json = (await response.json()) as { ok?: boolean; error?: string }
        if (!response.ok || !json.ok) {
          toast.error('연동 해제에 실패했습니다.', { description: json.error })
          return
        }
        setStatus((current) => ({
          ...current,
          connected: false,
          athleteId: null,
          connectedAt: null,
        }))
        toast.success('Strava 연동을 해제했습니다.')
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

function StravaStatusLight({
  connected,
  loading,
}: {
  connected: boolean
  loading: boolean
}) {
  const label = loading ? 'Strava 연동 확인 중' : connected ? 'Strava 연동됨' : 'Strava 미연동'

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

export function StravaHeaderButton({
  className,
  initial,
}: {
  className?: string
  initial?: StravaConnectionPublic
}) {
  const { status, loading, pending, connect, disconnect } = useStravaConnection(initial)

  const label = status.connected ? 'Strava 연동됨' : 'Strava 연동'
  const statusLabel = loading
    ? 'Strava 연동 확인 중'
    : status.connected
      ? 'Strava 연동됨'
      : 'Strava 미연동'

  function handleHeaderClick() {
    if (status.connected) {
      if (window.confirm('Strava 연동을 해제할까요?')) disconnect()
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
        'h-8 shrink-0 gap-1.5 border-[#FC4C02]/60 px-2.5 text-[#FC4C02] hover:bg-[#FC4C02]/10 hover:text-[#FC4C02]',
        status.connected && 'bg-[#FC4C02]/10',
        className,
      )}
      disabled={loading || pending}
      onClick={handleHeaderClick}
      aria-label={`${label}, ${statusLabel}`}
      title={`${statusLabel}. ${STRAVA_CONNECT_HINT}`}
    >
      {loading || pending ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#FC4C02]" />
      ) : (
        <Activity className="h-4 w-4 shrink-0 text-[#FC4C02]" />
      )}
      <span>{label}</span>
      <StravaStatusLight connected={status.connected} loading={loading} />
    </Button>
  )
}

export function StravaConnectCard({
  initial,
  className,
  compact = false,
}: {
  initial?: StravaConnectionPublic
  className?: string
  compact?: boolean
}) {
  const { status, loading, pending, connect, disconnect } = useStravaConnection(initial)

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
          <Activity className="h-4 w-4 shrink-0 text-[#FC4C02]" />
          {status.connected ? 'Strava 연동됨' : 'Strava 연동 (애플·갤럭시·NRC)'}
          <StravaStatusLight connected={status.connected} loading={loading} />
        </p>
        {compact ? null : (
          <>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {status.connected
                ? '연동 이후 새로 기록한 러닝이 마일리지 챌린지·랭킹에 자동 반영됩니다.'
                : STRAVA_CONNECT_HINT}
            </p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">{STRAVA_DUPLICATE_HINT}</p>
          </>
        )}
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
          <Button type="button" size="sm" className="h-8 text-xs" onClick={connect}>
            {compact ? 'Strava 연동하기' : 'Strava 연동 (애플·갤럭시·NRC)'}
          </Button>
        )}
      </div>
    </div>
  )
}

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

/** 상단 헤더용 콤팩트 버튼 */
export function GarminHeaderButton({
  className,
  initial,
}: {
  className?: string
  initial?: GarminConnectionPublic
}) {
  const { status, loading, pending, connect, disconnect } = useGarminConnection(initial)

  if (loading) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn('h-8 shrink-0 gap-1.5 px-2.5', className)}
        disabled
        aria-label="가민 연동"
      >
        <Loader2 className="h-4 w-4 animate-spin" />
        <span className="hidden sm:inline">가민</span>
      </Button>
    )
  }

  if (status.connected) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn('h-8 shrink-0 gap-1.5 border-lime-500/40 px-2.5 text-lime-700 dark:text-lime-300', className)}
        disabled={pending}
        onClick={disconnect}
        aria-label="가민 연동 해제"
      >
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Watch className="h-4 w-4 shrink-0" />
        )}
        <span className="hidden sm:inline">가민 연동됨</span>
      </Button>
    )
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(
        'h-8 shrink-0 gap-1.5 border-[#AAFF00] bg-[#AAFF00] px-2.5 font-semibold text-black shadow-[0_0_12px_rgba(170,255,0,0.45)] hover:bg-[#b8ff33] hover:text-black',
        className,
      )}
      onClick={connect}
      aria-label="가민 연동하기"
    >
      <Watch className="h-4 w-4 shrink-0" />
      <span className="inline">가민 연동하기</span>
    </Button>
  )
}

/** 프로필·포털용 카드 */
export function GarminConnectCard({
  initial,
  className,
}: {
  initial?: GarminConnectionPublic
  className?: string
}) {
  const { status, loading, pending, connect, disconnect } = useGarminConnection(initial)

  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-xl border border-[#AAFF00]/40 bg-[#AAFF00]/10 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3',
        className,
      )}
    >
      <div className="min-w-0 space-y-0.5">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-[#AAFF00]">
          <Watch className="h-4 w-4 shrink-0 text-[#AAFF00]" />
          {status.connected ? '가민 연동됨' : '가민(Garmin) 연동'}
        </p>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {status.connected
            ? '연동 이후 새로 기록한 러닝이 마일리지 챌린지·랭킹에 자동 반영됩니다.'
            : '가민 커넥트를 연결하면 러닝 기록이 자동으로 반영됩니다.'}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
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
            className="h-8 border-[#AAFF00] bg-[#AAFF00] text-xs font-semibold text-black shadow-[0_0_12px_rgba(170,255,0,0.4)] hover:bg-[#b8ff33] hover:text-black"
            onClick={connect}
          >
            가민 연동하기
          </Button>
        )}
      </div>
    </div>
  )
}

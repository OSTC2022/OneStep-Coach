'use client'

import { useEffect, useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Loader2, Watch } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { GarminConnectionPublic } from '@/lib/garmin/types'
import { cn } from '@/lib/utils'

export function GarminConnectCard({
  initial,
  className,
}: {
  initial: GarminConnectionPublic
  className?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [status, setStatus] = useState(initial)
  const [pending, startTransition] = useTransition()

  useEffect(() => {
    setStatus(initial)
  }, [initial])

  useEffect(() => {
    const flag = searchParams.get('garmin')
    if (!flag) return

    if (flag === 'connected') {
      toast.success('가민(Garmin) 연동이 완료되었습니다.')
      setStatus((current) => ({ ...current, connected: true }))
    } else if (flag === 'error') {
      const reason = searchParams.get('reason') || 'unknown'
      toast.error('가민 연동에 실패했습니다.', {
        description: reason === 'not_configured' ? '서버 환경변수를 확인해주세요.' : reason,
      })
    }

    const next = new URLSearchParams(searchParams.toString())
    next.delete('garmin')
    next.delete('reason')
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [pathname, router, searchParams])

  function handleConnect() {
    const returnPath = pathname.startsWith('/dashboard/running-portal')
      ? '/dashboard/running-portal'
      : '/dashboard/my'
    window.location.href = `/api/garmin/connect?return=${encodeURIComponent(returnPath)}`
  }

  function handleDisconnect() {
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

  if (!status.configured && !status.connected) {
    return null
  }

  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-xl border border-lime-500/20 bg-black/40 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3',
        className,
      )}
    >
      <div className="min-w-0 space-y-0.5">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-lime-100">
          <Watch className="h-4 w-4 shrink-0 text-lime-400" />
          {status.connected ? '가민 연동됨' : '가민(Garmin) 연동'}
        </p>
        <p className="text-[11px] leading-relaxed text-zinc-400">
          {status.connected
            ? '연동 이후 새로 기록한 러닝이 마일리지 챌린지·랭킹에 자동 반영됩니다.'
            : '가민 커넥트를 연결하면 러닝 기록이 자동으로 반영됩니다.'}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {status.connected ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 border-zinc-600 text-xs"
            disabled={pending}
            onClick={handleDisconnect}
          >
            {pending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            연동 해제
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="h-8 bg-lime-500 text-xs font-semibold text-black hover:bg-lime-400"
            onClick={handleConnect}
          >
            가민 연동하기
          </Button>
        )}
      </div>
    </div>
  )
}

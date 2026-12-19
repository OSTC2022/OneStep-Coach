'use client'

import { Suspense, useEffect, useId, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { GarminConnectCard } from '@/components/dashboard/garmin-connect-button'
import {
  StravaConnectCard,
  STRAVA_CONNECT_HINT,
  STRAVA_DUPLICATE_HINT,
} from '@/components/dashboard/strava-connect-button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

function WatchConnectIcon() {
  const rawId = useId().replace(/:/g, '')
  const ring = `watch-ring-${rawId}`
  const face = `watch-face-${rawId}`
  return (
    <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden>
      <defs>
        <linearGradient id={ring} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="45%" stopColor="#a3e635" />
          <stop offset="100%" stopColor="#fb923c" />
        </linearGradient>
        <linearGradient id={face} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0%" stopColor="#27272a" />
          <stop offset="100%" stopColor="#18181b" />
        </linearGradient>
      </defs>
      <rect x="15.2" y="3.2" width="9.6" height="6.2" rx="2" fill="#38bdf8" />
      <rect x="15.2" y="30.6" width="9.6" height="6.2" rx="2" fill="#fb923c" />
      <circle cx="20" cy="20" r="13.4" fill={`url(#${face})`} stroke={`url(#${ring})`} strokeWidth="2.4" />
      <circle cx="20" cy="20" r="10.2" fill="#09090b" />
      <path d="M20 20V12.4" stroke="#facc15" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M20 20l5.4 3.2" stroke="#f472b6" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="20" cy="20" r="1.5" fill="#a3e635" />
      <circle cx="20" cy="11.2" r="0.9" fill="#38bdf8" />
      <circle cx="28.6" cy="20" r="0.9" fill="#fb923c" />
      <circle cx="20" cy="28.8" r="0.9" fill="#a3e635" />
      <circle cx="11.4" cy="20" r="0.9" fill="#f472b6" />
    </svg>
  )
}

function WatchConnectQueryOpener({ onOpen }: { onOpen: () => void }) {
  const searchParams = useSearchParams()

  useEffect(() => {
    if (searchParams.get('garmin') || searchParams.get('strava')) onOpen()
  }, [onOpen, searchParams])

  return null
}

export function PortalHeaderWatchConnect({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Suspense fallback={null}>
        <WatchConnectQueryOpener onOpen={() => setOpen(true)} />
      </Suspense>
      <button
        id="portal-header-watch-connect"
        type="button"
        onClick={() => setOpen(true)}
        aria-label="시계 연동 열기"
        className={cn(
          'inline-flex flex-col items-center justify-center gap-0.5 rounded-2xl border border-lime-500/25 bg-lime-500/5 px-2 py-1.5 transition-transform hover:scale-105 hover:bg-lime-500/10 active:scale-95',
          className,
        )}
      >
        <span className="inline-flex h-10 w-10 items-center justify-center drop-shadow-[0_0_10px_rgba(56,189,248,0.35)]">
          <WatchConnectIcon />
        </span>
        <span className="whitespace-nowrap text-[10px] font-semibold leading-none text-lime-200">
          시계 연동
        </span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          mobileSheet
          showCloseButton
          className="max-h-[min(92dvh,760px)] gap-0 overflow-y-auto border-lime-500/25 bg-zinc-950 p-0 sm:max-w-md"
        >
          <DialogHeader className="border-b border-lime-500/15 px-5 pb-3 pt-5 text-left">
            <DialogTitle className="text-lg text-lime-100">시계 연동</DialogTitle>
            <DialogDescription className="text-zinc-400">
              가민과 Strava를 연결하면 러닝 기록이 마일리지 챌린지·랭킹에 자동 반영됩니다.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 px-4 py-4">
            <p className="text-[11px] leading-relaxed text-zinc-400">{STRAVA_CONNECT_HINT}</p>
            <p className="text-[11px] leading-relaxed text-zinc-400">{STRAVA_DUPLICATE_HINT}</p>
            {open ? (
              <Suspense fallback={<p className="text-sm text-zinc-400">연동 상태를 확인하는 중입니다.</p>}>
                <GarminConnectCard compact />
                <StravaConnectCard compact />
              </Suspense>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

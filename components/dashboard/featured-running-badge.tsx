'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { listFeaturedRunningBadges } from '@/lib/actions/running-badges'
import {
  runningBadgeDefinition,
  type FeaturedRunningBadgeInfo,
} from '@/lib/running-badges/catalog'
import { RunningBadgeEmblem } from '@/components/dashboard/running-badge-emblem'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

const REFRESH_EVENT = 'onestep-badges-refresh'

const FeaturedRunningBadgeContext = createContext<Record<string, FeaturedRunningBadgeInfo>>({})

export function FeaturedRunningBadgeProvider({ children }: { children: ReactNode }) {
  const [badges, setBadges] = useState<Record<string, FeaturedRunningBadgeInfo>>({})

  useEffect(() => {
    let cancelled = false
    const load = () => {
      void listFeaturedRunningBadges().then((next) => {
        if (!cancelled) setBadges(next)
      })
    }
    load()
    window.addEventListener(REFRESH_EVENT, load)
    return () => {
      cancelled = true
      window.removeEventListener(REFRESH_EVENT, load)
    }
  }, [])

  return (
    <FeaturedRunningBadgeContext.Provider value={badges}>
      {children}
    </FeaturedRunningBadgeContext.Provider>
  )
}

function formatEarnedAt(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date)
}

function BadgeDetail({
  title,
  shortLabel,
  description,
  earnedAt,
  accent,
}: {
  title: string
  shortLabel: string
  description: string
  earnedAt: string
  accent: string
}) {
  const earnedLabel = formatEarnedAt(earnedAt)
  return (
    <div className="max-w-[14rem] space-y-1 text-left">
      <p className="text-[12px] font-bold" style={{ color: accent }}>
        {title}
        <span className="ml-1 font-semibold text-white/70">· {shortLabel}</span>
      </p>
      {earnedLabel ? (
        <p className="text-[11px] text-white/70">획득일 {earnedLabel}</p>
      ) : null}
      <p className="text-[11px] leading-relaxed text-white/85">{description}</p>
    </div>
  )
}

export function FeaturedRunningBadgeMark({
  memberId,
  className,
  size = 18,
}: {
  memberId: string
  className?: string
  size?: 18 | 20
}) {
  const badges = useContext(FeaturedRunningBadgeContext)
  const info = badges[memberId]
  const [open, setOpen] = useState(false)
  if (!info) return null

  const definition = runningBadgeDefinition(info.code)
  const emblem = size === 20 ? 'h-4 w-4' : 'h-3.5 w-3.5'
  const detail = (
    <BadgeDetail
      title={definition.title}
      shortLabel={definition.shortLabel}
      description={definition.description}
      earnedAt={info.earnedAt}
      accent={definition.accent}
    />
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <span
              role="button"
              tabIndex={0}
              aria-label={`${definition.title} 대표 뱃지, ${definition.shortLabel}`}
              className={cn(
                'inline-flex max-w-[6.25rem] flex-shrink-0 shrink-0 cursor-pointer items-center gap-0.5 rounded-full border px-1 py-0.5 outline-none',
                size === 20 ? 'h-[22px]' : 'h-5',
                className,
              )}
              style={{
                borderColor: `${definition.accent}99`,
                backgroundColor: `${definition.accent}22`,
                color: definition.accent,
              }}
              onClick={(event) => {
                event.stopPropagation()
              }}
              onPointerDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.stopPropagation()
                setOpen((current) => !current)
              }}
            >
              <RunningBadgeEmblem code={info.code} className={cn('shrink-0', emblem)} />
              <span className="truncate text-[10px] font-extrabold leading-none tracking-tight">
                {definition.shortLabel}
              </span>
            </span>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          className="border border-white/10 bg-[#0A0F14] px-2.5 py-2 text-white shadow-lg"
        >
          {detail}
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        side="top"
        align="center"
        className="w-auto border-white/10 bg-[#0A0F14] px-2.5 py-2 text-white"
        onClick={(event) => event.stopPropagation()}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {detail}
      </PopoverContent>
    </Popover>
  )
}

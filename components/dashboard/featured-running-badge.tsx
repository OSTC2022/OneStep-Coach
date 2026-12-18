'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { listFeaturedRunningBadges } from '@/lib/actions/running-badges'
import { runningBadgeDefinition, type RunningBadgeCode } from '@/lib/running-badges/catalog'
import { RunningBadgeEmblem } from '@/components/dashboard/running-badge-emblem'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

const REFRESH_EVENT = 'onestep-badges-refresh'

const FeaturedRunningBadgeContext = createContext<Record<string, RunningBadgeCode>>({})

export function FeaturedRunningBadgeProvider({ children }: { children: ReactNode }) {
  const [badges, setBadges] = useState<Record<string, RunningBadgeCode>>({})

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
  const code = badges[memberId]
  const [open, setOpen] = useState(false)
  if (!code) return null

  const title = runningBadgeDefinition(code).title
  const box = size === 20 ? 'h-5 w-5' : 'h-[18px] w-[18px]'

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <span
              role="button"
              tabIndex={0}
              aria-label={`${title} 대표 뱃지`}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full outline-none',
                box,
                className,
              )}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
              }}
              onPointerDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                event.stopPropagation()
                setOpen((current) => !current)
              }}
            >
              <RunningBadgeEmblem code={code} className={box} />
            </span>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" className="px-2 py-1 text-[11px]">
          {title}
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        side="top"
        align="center"
        className="w-auto border-[#A3E635]/30 bg-[#0A0F14] px-2.5 py-1.5 text-[11px] font-semibold text-[#A3E635]"
        onClick={(event) => event.stopPropagation()}
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {title}
      </PopoverContent>
    </Popover>
  )
}

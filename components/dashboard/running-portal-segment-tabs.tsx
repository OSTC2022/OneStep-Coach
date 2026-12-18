'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  RUNNING_PORTAL_TABS,
  parseRunningPortalTab,
  type RunningPortalTabId,
} from '@/lib/running-portal-tabs'
import { cn } from '@/lib/utils'

export function useRunningPortalTab(): {
  tab: RunningPortalTabId
  setTab: (tab: RunningPortalTabId) => void
} {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const tab = parseRunningPortalTab(searchParams.get('tab'))

  function setTab(next: RunningPortalTabId) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('tab', next)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  return { tab, setTab }
}

export function RunningPortalSegmentTabs({
  tab,
  onTabChange,
}: {
  tab: RunningPortalTabId
  onTabChange: (tab: RunningPortalTabId) => void
}) {
  return (
    <div
      role="tablist"
      aria-label="러닝 포털 메뉴"
      className="grid grid-cols-5 gap-1 rounded-2xl border border-lime-400/25 bg-zinc-950/80 p-1"
    >
      {RUNNING_PORTAL_TABS.map((item) => {
        const active = item.id === tab
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onTabChange(item.id)}
            className={cn(
              'min-h-11 rounded-xl px-0.5 text-[10px] font-semibold leading-tight sm:px-1 sm:text-xs',
              active
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-primary/10 hover:text-foreground',
            )}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { preloadRouteChunk } from '@/lib/chunk-preload'

const DESKTOP_PREFETCH_ROUTES = [
  '/dashboard/lesson-status',
  '/dashboard/calendar',
  '/dashboard/attendance',
  '/dashboard/members',
  '/dashboard/sessions',
  '/dashboard/instructors',
  '/dashboard/lessons',
  '/dashboard/settings/center-contact',
] as const

const PREFETCH_START_DELAY_MS = 15_000
const PREFETCH_GAP_MS = 1_000

function isMobileViewport() {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(max-width: 767px)').matches
}

function prefetchRoute(router: ReturnType<typeof useRouter>, href: string) {
  router.prefetch(href)
  preloadRouteChunk(href)
}

/** 데스크톱에서만, 첫 진입 15초 뒤 1초 간격으로 메뉴를 미리 받는다. */
export function NavPrefetch() {
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (isMobileViewport() || document.hidden) return

    const timers: number[] = []
    const startTimer = window.setTimeout(() => {
      if (document.hidden || isMobileViewport()) return

      DESKTOP_PREFETCH_ROUTES.forEach((href, index) => {
        if (href === pathname) return
        timers.push(
          window.setTimeout(() => {
            if (document.hidden || isMobileViewport()) return
            prefetchRoute(router, href)
          }, index * PREFETCH_GAP_MS),
        )
      })
    }, PREFETCH_START_DELAY_MS)

    return () => {
      window.clearTimeout(startTimer)
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [pathname, router])

  return null
}

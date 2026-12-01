'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

const HIDE_AFTER_PATH_MS = 450
/** soft nav가 멈추면 바가 영구 점등되지 않도록 */
const FAILSAFE_HIDE_MS = 3500
/** 이 시간이 지나도 경로가 안 바뀌면 하드 이동으로 메뉴 먹통 해제 */
const HARD_RECOVERY_MS = 8000

/** 메뉴 탭 후 화면이 바뀌는 동안 상단에 짧은 표시 (체감 속도) */
export function RouteTapIndicator() {
  const pathname = usePathname()
  const [active, setActive] = useState(false)
  const failsafeRef = useRef<number | null>(null)
  const recoveryRef = useRef<number | null>(null)
  const pathHideRef = useRef<number | null>(null)
  const pendingHrefRef = useRef<string | null>(null)

  function clearTimers() {
    if (failsafeRef.current != null) {
      window.clearTimeout(failsafeRef.current)
      failsafeRef.current = null
    }
    if (recoveryRef.current != null) {
      window.clearTimeout(recoveryRef.current)
      recoveryRef.current = null
    }
    if (pathHideRef.current != null) {
      window.clearTimeout(pathHideRef.current)
      pathHideRef.current = null
    }
  }

  function showPending(href?: string | null) {
    pendingHrefRef.current = href ?? null
    setActive(true)
    if (failsafeRef.current != null) window.clearTimeout(failsafeRef.current)
    if (recoveryRef.current != null) window.clearTimeout(recoveryRef.current)
    failsafeRef.current = window.setTimeout(() => {
      setActive(false)
      failsafeRef.current = null
    }, FAILSAFE_HIDE_MS)
    recoveryRef.current = window.setTimeout(() => {
      const pending = pendingHrefRef.current
      recoveryRef.current = null
      pendingHrefRef.current = null
      setActive(false)
      if (!pending) return
      const pendingPath = pending.split('?')[0] ?? pending
      if (pendingPath === window.location.pathname) return
      window.location.assign(pending)
    }, HARD_RECOVERY_MS)
  }

  function hideSoon() {
    if (pathHideRef.current != null) window.clearTimeout(pathHideRef.current)
    pathHideRef.current = window.setTimeout(() => {
      setActive(false)
      pendingHrefRef.current = null
      pathHideRef.current = null
    }, HIDE_AFTER_PATH_MS)
  }

  useEffect(() => {
    // 경로가 바뀌면 짧게 보여주고 끔 (전환 완료)
    if (pendingHrefRef.current) {
      pendingHrefRef.current = null
    }
    setActive(true)
    if (failsafeRef.current != null) {
      window.clearTimeout(failsafeRef.current)
      failsafeRef.current = null
    }
    hideSoon()
    return clearTimers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const anchor = (event.target as HTMLElement).closest(
        'a[href^="/dashboard"]',
      )
      if (!anchor) return
      const href = anchor.getAttribute('href')
      if (!href) return
      const nextPath = href.split('?')[0] ?? href
      if (nextPath === pathname) return
      showPending(href)
    }

    function onPageShow() {
      setActive(false)
      pendingHrefRef.current = null
      clearTimers()
    }

    document.addEventListener('pointerdown', onPointerDown, { capture: true })
    window.addEventListener('pageshow', onPageShow)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, {
        capture: true,
      })
      window.removeEventListener('pageshow', onPageShow)
      clearTimers()
    }
  }, [pathname])

  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 bg-primary transition-opacity duration-150',
        active ? 'opacity-100' : 'opacity-0',
      )}
    />
  )
}

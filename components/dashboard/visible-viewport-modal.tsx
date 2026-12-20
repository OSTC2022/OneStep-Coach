'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { XIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

type ViewportBox = {
  top: number
  maxHeight: number
  mode: 'fixed' | 'absolute'
}

function measureVisibleViewport(): ViewportBox {
  const margin = 24

  try {
    const frame = window.frameElement
    if (frame && window.parent !== window) {
      const rect = frame.getBoundingClientRect()
      const parentViewport = window.parent.visualViewport
      const parentHeight = parentViewport?.height ?? window.parent.innerHeight
      const parentOffset = parentViewport?.offsetTop ?? 0
      const visibleTop = Math.max(0, parentOffset - rect.top)
      const visibleBottom = Math.min(rect.height, parentOffset + parentHeight - rect.top)
      const visibleHeight = Math.max(220, visibleBottom - visibleTop)
      return {
        mode: 'absolute',
        top: visibleTop + margin,
        maxHeight: Math.max(200, visibleHeight - margin * 2),
      }
    }
  } catch {
    // 교차 출처 iframe이면 부모 좌표를 읽을 수 없다.
  }

  const viewport = window.visualViewport
  const offsetTop = viewport?.offsetTop ?? 0
  const height = viewport?.height ?? window.innerHeight
  return {
    mode: 'fixed',
    top: offsetTop + margin,
    maxHeight: Math.max(200, height - margin * 2),
  }
}

export function VisibleViewportModal({
  open,
  title,
  onClose,
  children,
  className,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
}) {
  const [mounted, setMounted] = useState(false)
  const [box, setBox] = useState<ViewportBox>({
    top: 24,
    maxHeight: 640,
    mode: 'fixed',
  })

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!open) return

    const sync = () => setBox(measureVisibleViewport())
    sync()

    window.addEventListener('resize', sync)
    window.addEventListener('scroll', sync, true)
    window.visualViewport?.addEventListener('resize', sync)
    window.visualViewport?.addEventListener('scroll', sync)

    return () => {
      window.removeEventListener('resize', sync)
      window.removeEventListener('scroll', sync, true)
      window.visualViewport?.removeEventListener('resize', sync)
      window.visualViewport?.removeEventListener('scroll', sync)
    }
  }, [open])

  if (!mounted || !open) return null

  return createPortal(
    <div>
      <button
        type="button"
        aria-label="닫기"
        className="fixed inset-0 z-[80] bg-black/55"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'z-[81] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto rounded-lg border border-[#A3E635]/25 bg-[#0A0F14] p-4 text-white shadow-lg',
          className,
        )}
        style={{
          position: box.mode,
          top: box.top,
          left: '50%',
          transform: 'translateX(-50%)',
          maxHeight: box.maxHeight,
        }}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold leading-none">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xs p-1 text-white/70 hover:text-white"
            aria-label="닫기"
          >
            <XIcon className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

/** 레슨 기록 화면 안에서는 바로가기 배너를 숨긴다 */
export function MyLessonsBannerGate({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  if (pathname.startsWith('/dashboard/my/lessons')) return null
  return <>{children}</>
}

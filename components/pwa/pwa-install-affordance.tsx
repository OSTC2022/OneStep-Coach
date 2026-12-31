'use client'

import { usePathname } from 'next/navigation'
import { InstallAppButton } from '@/components/pwa/install-app-button'
import { ShareWebsiteButton } from '@/components/pwa/share-website-button'
import { shouldHidePwaInstallAffordance } from '@/lib/pwa/affordance-visibility'

/** 대시보드 헤더가 없는 화면(로그인·승인 대기 등)용 고정 설치 버튼 */
export function PwaInstallAffordance() {
  const pathname = usePathname() ?? ''

  // 대시보드·브랜드 홈·공개 가이드(/guides)는 자체 헤더 CTA가 있어 고정 버튼을 숨김
  if (shouldHidePwaInstallAffordance(pathname)) return null

  const showShare = pathname.startsWith('/auth/login')
  const pinBottomRight = pathname === '/apply' || pathname.startsWith('/apply/')

  return (
    <div
      className={
        pinBottomRight
          ? 'pointer-events-none fixed bottom-20 right-4 z-[70] flex justify-end'
          : 'pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-end gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-4'
      }
    >
      <div className="pointer-events-auto flex items-center gap-2">
        {showShare ? <ShareWebsiteButton /> : null}
        <InstallAppButton showLabel={!pinBottomRight} className="shadow-sm" />
      </div>
    </div>
  )
}

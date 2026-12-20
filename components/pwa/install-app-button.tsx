'use client'

import { useEffect, useMemo, useState } from 'react'
import { Copy, ExternalLink, Share, Smartphone, SquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { toast } from 'sonner'
import {
  getDeferredInstallPrompt,
  isStandaloneDisplay,
  triggerPwaInstall,
  waitForInstallPrompt,
} from '@/lib/pwa/install-prompt'
import {
  buildAndroidChromeIntentUrl,
  detectInstallSurface,
  getInAppBrowserKind,
  isIosDevice,
  isIosSafari,
  type InstallSurface,
} from '@/lib/pwa/install-environment'
import { cn } from '@/lib/utils'

type GuideKind = 'ios' | 'mac-safari' | 'chromium' | 'in-app' | null

export function InstallAppButton({
  className,
  variant = 'outline',
  size = 'sm',
  showLabel = true,
}: {
  className?: string
  variant?: React.ComponentProps<typeof Button>['variant']
  size?: React.ComponentProps<typeof Button>['size']
  /** false면 작은 화면에서 아이콘만 표시 */
  showLabel?: boolean
}) {
  const [mounted, setMounted] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [canPrompt, setCanPrompt] = useState(false)
  const [guide, setGuide] = useState<GuideKind>(null)
  const [surface, setSurface] = useState<InstallSurface>('other')

  useEffect(() => {
    setMounted(true)
    if (isStandaloneDisplay()) {
      setHidden(true)
      return
    }

    setSurface(detectInstallSurface())

    function syncPrompt() {
      setCanPrompt(Boolean(getDeferredInstallPrompt()))
    }

    function onInstalled() {
      setHidden(true)
    }

    syncPrompt()
    window.addEventListener('beforeinstallprompt', syncPrompt)
    window.addEventListener('onestep-install-available', syncPrompt)
    window.addEventListener('appinstalled', onInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', syncPrompt)
      window.removeEventListener('onestep-install-available', syncPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const inAppKind = useMemo(() => getInAppBrowserKind(), [guide, surface])
  const pageUrl = typeof window === 'undefined' ? '' : window.location.href
  const iosNeedsSafari = surface === 'ios' && !isIosSafari()

  if (!mounted || hidden) return null

  async function handleInstall() {
    if (isStandaloneDisplay()) {
      setHidden(true)
      return
    }

    const nextSurface = detectInstallSurface()
    setSurface(nextSurface)

    if (nextSurface === 'in-app') {
      setGuide('in-app')
      return
    }
    if (nextSurface === 'ios') {
      setGuide('ios')
      return
    }
    if (nextSurface === 'mac-safari') {
      setGuide('mac-safari')
      return
    }

    setInstalling(true)
    try {
      const ready = getDeferredInstallPrompt() ?? (await waitForInstallPrompt(1800))
      if (!ready) {
        setGuide('chromium')
        return
      }
      const outcome = await triggerPwaInstall()
      if (outcome === 'accepted') {
        toast.success('홈 화면에 추가되었습니다.')
        setHidden(true)
        return
      }
      if (outcome === 'dismissed') return
      setGuide('chromium')
    } finally {
      setInstalling(false)
      setCanPrompt(Boolean(getDeferredInstallPrompt()))
    }
  }

  async function copyPageUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success('주소를 복사했습니다.')
    } catch {
      toast.error('주소를 복사하지 못했습니다. 주소창의 링크를 직접 복사해 주세요.')
    }
  }

  function openInChrome() {
    window.location.href = buildAndroidChromeIntentUrl(window.location.href)
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={showLabel ? size : 'icon'}
        className={cn(!showLabel && 'h-9 w-9', className)}
        disabled={installing}
        onClick={() => void handleInstall()}
        aria-label="홈 화면에 추가"
        title="홈 화면에 추가"
      >
        <Smartphone className={cn('h-4 w-4 shrink-0', showLabel && 'mr-1.5')} />
        {showLabel ? (
          <span>{canPrompt ? '홈 화면 추가' : '앱 설치'}</span>
        ) : (
          <span className="sr-only">앱 설치</span>
        )}
      </Button>

      <Dialog open={guide !== null} onOpenChange={(open) => !open && setGuide(null)}>
        <DialogContent
          mobileSheet
          overlayClassName="z-[80]"
          className="z-[80] sm:max-w-md"
        >
          {guide === 'ios' ? (
            <>
              <DialogHeader>
                <DialogTitle>홈 화면에 추가</DialogTitle>
                <DialogDescription>
                  {iosNeedsSafari
                    ? '아이폰·아이패드에서는 Safari에서 설치할 수 있습니다. Safari로 연 뒤 아래 순서로 추가해 주세요.'
                    : 'Safari 공유 메뉴에서 홈 화면에 추가해 주세요.'}
                </DialogDescription>
              </DialogHeader>
              <ol className="space-y-3 text-sm">
                <li className="flex gap-3 rounded-lg border border-border/70 bg-muted/30 p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-background">
                    <Share className="h-4 w-4" />
                  </span>
                  <span>
                    <strong className="block">1. 공유 버튼</strong>
                    아이폰은 화면 하단, 아이패드는 상단의 공유(□↑)를 누릅니다.
                  </span>
                </li>
                <li className="flex gap-3 rounded-lg border border-border/70 bg-muted/30 p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-background">
                    <SquarePlus className="h-4 w-4" />
                  </span>
                  <span>
                    <strong className="block">2. 홈 화면에 추가</strong>
                    목록에서 「홈 화면에 추가」를 선택한 뒤 추가를 누릅니다.
                  </span>
                </li>
              </ol>
            </>
          ) : null}

          {guide === 'mac-safari' ? (
            <>
              <DialogHeader>
                <DialogTitle>홈 화면에 추가</DialogTitle>
                <DialogDescription>
                  Mac Safari에서는 공유 버튼으로 독 또는 홈 화면에 추가할 수 있습니다.
                </DialogDescription>
              </DialogHeader>
              <ol className="space-y-3 text-sm">
                <li className="flex gap-3 rounded-lg border border-border/70 bg-muted/30 p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-background">
                    <Share className="h-4 w-4" />
                  </span>
                  <span>
                    <strong className="block">1. 공유 버튼</strong>
                    Safari 상단 도구 막대의 공유(□↑)를 누릅니다.
                  </span>
                </li>
                <li className="flex gap-3 rounded-lg border border-border/70 bg-muted/30 p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-background">
                    <SquarePlus className="h-4 w-4" />
                  </span>
                  <span>
                    <strong className="block">2. Dock에 추가</strong>
                    「Dock에 추가」 또는 「홈 화면에 추가」를 선택합니다.
                  </span>
                </li>
              </ol>
            </>
          ) : null}

          {guide === 'chromium' ? (
            <>
              <DialogHeader>
                <DialogTitle>앱 설치</DialogTitle>
                <DialogDescription>
                  브라우저 메뉴에서 앱을 설치할 수 있습니다.
                </DialogDescription>
              </DialogHeader>
              <ol className="space-y-3 text-sm">
                <li className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <strong className="block">Chrome · Edge · 삼성 인터넷</strong>
                  오른쪽 위 메뉴(⋮)를 연 뒤 「앱 설치」 또는 「홈 화면에 추가」를 선택해 주세요.
                </li>
                <li className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  주소창 오른쪽의 설치 아이콘이 보이면 그 아이콘을 눌러도 됩니다.
                </li>
              </ol>
            </>
          ) : null}

          {guide === 'in-app' ? (
            <>
              <DialogHeader>
                <DialogTitle>외부 브라우저에서 열어 주세요</DialogTitle>
                <DialogDescription>
                  카카오톡·인스타그램·네이버 같은 앱 안 브라우저에서는 홈 화면 설치가 되지 않습니다.
                  Safari 또는 Chrome으로 연 뒤 설치해 주세요.
                </DialogDescription>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">
                {inAppKind === 'kakao'
                  ? '카카오톡에서는 오른쪽 아래 또는 메뉴의 「다른 브라우저로 열기」를 사용할 수 있습니다.'
                  : inAppKind === 'instagram'
                    ? '인스타그램에서는 오른쪽 위 메뉴에서 외부 브라우저 열기를 선택해 주세요.'
                    : inAppKind === 'naver'
                      ? '네이버 앱에서는 메뉴의 「다른 브라우저로 열기」를 선택해 주세요.'
                      : '지금 보고 있는 주소를 외부 브라우저에 붙여 넣어 주세요.'}
              </p>
              <p className="break-all rounded-md border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                {pageUrl}
              </p>
              <DialogFooter className="gap-2 sm:justify-start">
                {!isIosDevice() ? (
                  <Button type="button" onClick={openInChrome}>
                    <ExternalLink className="h-4 w-4" />
                    Chrome으로 열기
                  </Button>
                ) : null}
                <Button type="button" variant="outline" onClick={() => void copyPageUrl()}>
                  <Copy className="h-4 w-4" />
                  주소 복사
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

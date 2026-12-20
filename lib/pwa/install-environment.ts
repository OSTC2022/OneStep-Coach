export type InstallSurface =
  | 'standalone'
  | 'in-app'
  | 'ios'
  | 'mac-safari'
  | 'chromium'
  | 'other'

export type InAppBrowserKind = 'kakao' | 'instagram' | 'naver' | 'other'

function readUserAgent(): string {
  if (typeof navigator === 'undefined') return ''
  return navigator.userAgent || ''
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function isIosDevice(ua = readUserAgent()): boolean {
  if (/iPad|iPhone|iPod/.test(ua)) return true
  if (typeof navigator === 'undefined') return false
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
}

export function isInAppBrowser(ua = readUserAgent()): boolean {
  return /KAKAOTALK|KAKAOSTORY|Instagram|NAVER\(inapp|NAVER\/|FBAN|FBAV|Line\/|DaumApps|everytimeApp|Snapchat|Twitter/i.test(
    ua,
  )
}

export function getInAppBrowserKind(ua = readUserAgent()): InAppBrowserKind {
  if (/KAKAOTALK|KAKAOSTORY/i.test(ua)) return 'kakao'
  if (/Instagram/i.test(ua)) return 'instagram'
  if (/NAVER\(inapp|NAVER\//i.test(ua)) return 'naver'
  return 'other'
}

export function isMacSafari(ua = readUserAgent()): boolean {
  if (isIosDevice(ua)) return false
  if (!/Macintosh|Mac OS X/.test(ua)) return false
  if (/Chrome|Chromium|CriOS|Edg|OPR|Firefox|SamsungBrowser/.test(ua)) return false
  return /Safari/.test(ua)
}

export function isIosSafari(ua = readUserAgent()): boolean {
  if (!isIosDevice(ua)) return false
  if (isInAppBrowser(ua)) return false
  return /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(ua)
}

export function detectInstallSurface(): InstallSurface {
  if (isStandaloneDisplay()) return 'standalone'
  const ua = readUserAgent()
  if (isInAppBrowser(ua)) return 'in-app'
  if (isIosDevice(ua)) return 'ios'
  if (isMacSafari(ua)) return 'mac-safari'
  if (/Chrome|Chromium|CriOS|Edg|SamsungBrowser/.test(ua)) return 'chromium'
  return 'other'
}

export function buildAndroidChromeIntentUrl(pageUrl: string): string {
  const parsed = new URL(pageUrl)
  const path = `${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`
  return `intent://${path}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(pageUrl)};end`
}

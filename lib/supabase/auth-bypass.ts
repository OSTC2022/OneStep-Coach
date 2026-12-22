/** 세션 갱신(`getUser`) 없이 바로 통과시킬 정적 파일·공개 웹훅 */
export function shouldBypassSupabaseSession(pathname: string) {
  if (
    pathname.startsWith('/_next/static') ||
    pathname.startsWith('/_next/image') ||
    pathname === '/favicon.ico' ||
    pathname === '/sw.js' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/manifest.json' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml'
  ) {
    return true
  }

  if (/\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|otf|eot)$/i.test(pathname)) {
    return true
  }

  if (
    pathname === '/api/garmin' ||
    pathname === '/api/garmin/webhook' ||
    pathname.startsWith('/api/garmin/webhook/')
  ) {
    return true
  }

  if (
    pathname === '/api/google-calendar/webhook' ||
    pathname.startsWith('/api/google-calendar/webhook/')
  ) {
    return true
  }

  if (pathname === '/api/cron' || pathname.startsWith('/api/cron/')) {
    return true
  }

  return false
}

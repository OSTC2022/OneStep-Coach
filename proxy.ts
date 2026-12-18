import { updateSession } from '@/lib/supabase/update-session'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/auth/')) {
    return NextResponse.next()
  }
  // Garmin webhook — 로그인 세션과 무관하게 즉시 통과
  if (
    request.nextUrl.pathname === '/api/garmin/webhook' ||
    request.nextUrl.pathname.startsWith('/api/garmin/webhook/')
  ) {
    return NextResponse.next()
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    // HMR·청크·RSC 내부 요청은 proxy 제외 — 코드 저장 후 먹통 방지
    '/((?!_next|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

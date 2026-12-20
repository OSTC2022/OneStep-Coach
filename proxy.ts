import { updateSession } from '@/lib/supabase/update-session'
import { shouldBypassSupabaseSession } from '@/lib/supabase/auth-bypass'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/auth/')) {
    return NextResponse.next()
  }
  // 정적 리소스·공개 웹훅은 세션 쿠키를 읽거나 갱신하지 않는다.
  if (shouldBypassSupabaseSession(request.nextUrl.pathname)) {
    return NextResponse.next()
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|api/garmin/webhook|api/google-calendar/webhook|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|otf|eot)$).*)',
  ],
}

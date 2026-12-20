import { updateSession } from '@/lib/supabase/update-session'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/auth/')) {
    return NextResponse.next()
  }
  // Garmin·Google webhook, Vercel cron — 로그인 세션과 무관하게 즉시 통과
  if (
    request.nextUrl.pathname === '/api/garmin/webhook' ||
    request.nextUrl.pathname.startsWith('/api/garmin/webhook/') ||
    request.nextUrl.pathname === '/api/google-calendar/webhook' ||
    request.nextUrl.pathname.startsWith('/api/cron/')
  ) {
    return NextResponse.next()
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|api/garmin/webhook|api/google-calendar/webhook|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf|otf|eot)$).*)',
  ],
}

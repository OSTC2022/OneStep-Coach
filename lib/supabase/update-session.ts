import { createServerClient } from '@supabase/ssr'
import type { User } from '@supabase/supabase-js'
import { applySupabaseAuthCookieClears } from '@/lib/supabase/auth-session'
import { NextResponse, type NextRequest } from 'next/server'
import { isProtectedAdminAccount } from '@/lib/protected-admin'
import {
  getEffectiveApprovalStatus,
  isProfileAccessAllowed,
} from '@/lib/profile-approval'
import {
  canAccessPath,
  getDefaultDashboardPath,
  profileRoleToAppRole,
  type AppRole,
} from '@/lib/roles'
import type { ProfileApprovalStatus } from '@/lib/types'
import { getPublicSupabaseEnv, hasPublicSupabaseEnv } from '@/lib/supabase/env'
import { buildLoginRedirectUrl, getSafeNextPath } from '@/lib/auth/safe-next-path'
import {
  SUPABASE_AUTH_COOKIE_OPTIONS,
  getRememberMeFromCookieList,
  mergeSupabaseAuthCookieOptions,
} from '@/lib/auth/remember-me'
import { shouldBypassSupabaseSession } from '@/lib/supabase/auth-bypass'

const AUTH_STATUS_PATHS = ['/auth/pending', '/auth/rejected'] as const

function isPublicCarbCalculatorPath(pathname: string) {
  return pathname === '/carb-calculator' || pathname.startsWith('/carb-calculator/')
}

/** 공개 개인정보처리방침 — Garmin 심사·외부 방문자용 (로그인 불필요) */
function isPublicPrivacyPath(pathname: string) {
  return pathname === '/privacy' || pathname.startsWith('/privacy/')
}

/** Garmin Push Webhook — 가민 서버가 로그인 없이 POST */
function isPublicGarminWebhookPath(pathname: string) {
  return pathname === '/api/garmin/webhook' || pathname.startsWith('/api/garmin/webhook/')
}

/** Google Calendar Push와 Vercel Cron — 로그인 없이 호출 */
function isPublicGoogleCalendarSyncPath(pathname: string) {
  return (
    pathname === '/api/google-calendar/webhook' ||
    pathname.startsWith('/api/cron/')
  )
}

/** 공식 브랜드 홈 — 비로그인 공개 (기존 앱 로그인 게이트와 분리) */
function isPublicBrandHomePath(pathname: string) {
  return pathname === '/' || pathname === '/home' || pathname.startsWith('/home/')
}

/** 공개 예약 링크 — 로그인 없이 슬롯 선택 */
function isPublicBookingPath(pathname: string) {
  return pathname === '/book' || pathname.startsWith('/book/')
}

/** 강사 일일 수업 공유 — 로그인 없이 일정 확인 */
function isPublicCoachDayPath(pathname: string) {
  return pathname === '/coach-day' || pathname.startsWith('/coach-day/')
}

/** 공개 트레이닝 랩(/pace) — 로그인 없이도 체험(개인 기록은 로그인한 본인만) */
function isPublicPacePath(pathname: string) {
  return pathname === '/pace' || pathname.startsWith('/pace/')
}

/** 공개 수강·체험 신청 — 로그인 없이 이용 */
function isPublicApplyPath(pathname: string) {
  return pathname === '/apply' || pathname.startsWith('/apply/')
}

/** 비밀번호 설정 링크 — 로그인 여부와 관계없이 통과. 토큰은 저장 시에만 검증한다. */
function isPublicSetPasswordPath(pathname: string) {
  return pathname === '/auth/set-password' || pathname.startsWith('/auth/set-password/')
}

/** 로그인·콜백·비밀번호 재설정은 비로그인 상태에서도 통과한다. */
function isPublicAuthRecoveryPath(pathname: string) {
  return (
    pathname === '/auth/login' ||
    pathname.startsWith('/auth/login/') ||
    pathname === '/auth/callback' ||
    pathname.startsWith('/auth/callback/') ||
    pathname === '/auth/reset-password' ||
    pathname.startsWith('/auth/reset-password/') ||
    isPublicSetPasswordPath(pathname)
  )
}

function isDevEnvironment() {
  return process.env.NODE_ENV === 'development'
}

function resolveRoleFromMetadata(
  email: string | null | undefined,
  user: User,
): AppRole | null {
  if (isProtectedAdminAccount(email)) return 'admin'
  const metadataRole = user.user_metadata?.role as string | undefined
  if (!metadataRole) return null
  return profileRoleToAppRole(metadataRole)
}

/** JWT 메타데이터에 승인·역할이 있으면 DB 조회 없이 대시보드 통과 (로컬 dev와 동일) */
function shouldUseMetadataDashboardFastPath(
  request: NextRequest,
  user: User,
  fastApproval: ProfileApprovalStatus | null,
): boolean {
  if (!fastApproval || !isProfileAccessAllowed(fastApproval, user.email)) {
    return false
  }
  if (!request.nextUrl.pathname.startsWith('/dashboard')) return false

  const role = resolveRoleFromMetadata(user.email, user)
  if (!role) return false

  return canAccessPath(role, request.nextUrl.pathname)
}

function shouldUseDevDashboardFastPath(
  request: NextRequest,
  user: User,
  fastApproval: ProfileApprovalStatus | null,
) {
  if (!isDevEnvironment() || !fastApproval) return false
  if (!request.nextUrl.pathname.startsWith('/dashboard')) return false
  return isProfileAccessAllowed(fastApproval, user.email)
}

function isRscPrefetch(request: NextRequest) {
  return (
    request.headers.get('RSC') === '1' ||
    request.headers.get('Next-Router-Prefetch') === '1' ||
    request.headers.get('Purpose') === 'prefetch'
  )
}

function isAuthStatusPath(pathname: string) {
  return AUTH_STATUS_PATHS.some((p) => pathname.startsWith(p))
}

function resolveApprovalFast(
  userEmail: string | null | undefined,
  metadataStatus?: ProfileApprovalStatus | string | null,
): ProfileApprovalStatus | null {
  if (isProtectedAdminAccount(userEmail)) return 'approved'
  if (
    metadataStatus === 'approved' ||
    metadataStatus === 'rejected' ||
    metadataStatus === 'pending' ||
    metadataStatus === 'on_hold'
  ) {
    return metadataStatus
  }
  return null
}

async function getProfileApprovalStatus(
  supabase: ReturnType<typeof createServerClient>,
  userId: string,
  userEmail: string | null | undefined,
  metadataStatus?: ProfileApprovalStatus | string | null,
): Promise<ProfileApprovalStatus> {
  const fast = resolveApprovalFast(userEmail, metadataStatus)
  if (fast) return fast

  const { data: profile } = await supabase
    .from('profiles')
    .select('approval_status, email')
    .eq('id', userId)
    .maybeSingle()

  return getEffectiveApprovalStatus(
    userEmail ?? profile?.email,
    profile?.approval_status as ProfileApprovalStatus | null | undefined,
    metadataStatus as ProfileApprovalStatus | undefined,
  )
}

function resolveSessionRole(
  email: string | null | undefined,
  profileRole: string | null | undefined,
  legacyRole?: string | null,
) {
  if (isProtectedAdminAccount(email)) return 'admin' as const
  if (profileRole) return profileRoleToAppRole(profileRole)
  return profileRoleToAppRole(legacyRole ?? 'member')
}

async function resolveUserSessionRole(
  supabase: ReturnType<typeof createServerClient>,
  user: User,
): Promise<AppRole> {
  const metadataRole = resolveRoleFromMetadata(user.email, user)
  if (metadataRole) return metadataRole

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, email')
    .eq('id', user.id)
    .maybeSingle()

  let legacyRole: string | null = null
  if (!profile?.role) {
    const { data: legacy } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()
    legacyRole = legacy?.role ?? null
  }

  return resolveSessionRole(
    user.email ?? profile?.email,
    profile?.role ?? null,
    legacyRole,
  )
}

function missingSupabaseEnvResponse() {
  return new NextResponse(
    [
      'Supabase environment variables are not configured.',
      'Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'in Vercel → Project → Settings → Environment Variables, then redeploy.',
    ].join(' '),
    {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    },
  )
}

function finalizeProxyResponse(
  request: NextRequest,
  response: NextResponse,
  staleSession: boolean,
) {
  return applySupabaseAuthCookieClears(request, response, staleSession)
}

function copySessionCookies(
  request: NextRequest,
  from: NextResponse,
  to: NextResponse,
) {
  const rememberMe = getRememberMeFromCookieList(request.cookies.getAll())
  from.cookies.getAll().forEach((cookie) => {
    const { name, value, domain: _domain, ...options } = cookie
    to.cookies.set(
      name,
      value,
      mergeSupabaseAuthCookieOptions(name, options, rememberMe, value),
    )
  })
  for (const header of ['cache-control', 'expires', 'pragma'] as const) {
    const value = from.headers.get(header)
    if (value) to.headers.set(header, value)
  }
  return to
}

function redirectWithSessionCookies(
  url: URL,
  request: NextRequest,
  supabaseResponse: NextResponse,
) {
  return copySessionCookies(
    request,
    supabaseResponse,
    NextResponse.redirect(url),
  )
}

export async function updateSession(request: NextRequest) {
  if (
    request.nextUrl.pathname.startsWith('/_next') ||
    shouldBypassSupabaseSession(request.nextUrl.pathname)
  ) {
    return NextResponse.next({ request })
  }

  // 회원용 공개 링크·가민 웹훅은 로그인 쿠키를 읽거나 갱신하지 않는다.
  // 같은 브라우저에 켜 둔 센터 앱 세션이 같이 끊기는 것을 막는다.
  if (
    isPublicBookingPath(request.nextUrl.pathname) ||
    isPublicCoachDayPath(request.nextUrl.pathname) ||
    isPublicGarminWebhookPath(request.nextUrl.pathname) ||
    isPublicGoogleCalendarSyncPath(request.nextUrl.pathname) ||
    isPublicPacePath(request.nextUrl.pathname) ||
    isPublicApplyPath(request.nextUrl.pathname) ||
    isPublicAuthRecoveryPath(request.nextUrl.pathname)
  ) {
    return NextResponse.next({ request })
  }

  if (!hasPublicSupabaseEnv()) {
    console.error('[proxy] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY', {
      vercel_env: process.env.VERCEL_ENV ?? null,
    })
    return missingSupabaseEnvResponse()
  }

  const { url: supabaseUrl, anonKey: supabaseAnonKey } = getPublicSupabaseEnv({ log: true })

  let supabaseResponse = NextResponse.next({
    request,
  })

  try {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookieOptions: {
        path: SUPABASE_AUTH_COOKIE_OPTIONS.path,
        sameSite: SUPABASE_AUTH_COOKIE_OPTIONS.sameSite,
        httpOnly: SUPABASE_AUTH_COOKIE_OPTIONS.httpOnly,
        secure: SUPABASE_AUTH_COOKIE_OPTIONS.secure,
        maxAge: SUPABASE_AUTH_COOKIE_OPTIONS.maxAge,
      },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          const rememberMe = getRememberMeFromCookieList(request.cookies.getAll())
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(
              name,
              value,
              mergeSupabaseAuthCookieOptions(name, options, rememberMe, value),
            )
          })
          Object.entries(headers).forEach(([key, value]) => {
            supabaseResponse.headers.set(key, value)
          })
        },
      },
    })

    const {
      data: { user },
    } = await supabase.auth.getUser()
    const staleSession = false

    // 루트(/) — 이미 로그인된 회원은 브랜드 랜딩·대시보드를 거치지 않고 바로 본인 화면으로 직행.
    // · 회원/학부모/성인회원 → /dashboard/my (회원 포털 홈)
    // · 관리자/강사 → /dashboard
    // 비로그인 방문자는 아래 공개 브랜드 홈 분기로 빠져 랜딩(SEO)을 그대로 본다.
    // 공식 홈을 직접 보고 싶은 로그인 회원은 /home 으로 들어가면 된다(리다이렉트 없음).
    if (user && request.nextUrl.pathname === '/') {
      const metadataStatus = user.user_metadata?.approval_status as
        | ProfileApprovalStatus
        | undefined
      const approvalStatus = await getProfileApprovalStatus(
        supabase,
        user.id,
        user.email,
        metadataStatus,
      )
      const url = request.nextUrl.clone()
      url.search = ''

      if (!isProfileAccessAllowed(approvalStatus, user.email)) {
        url.pathname =
          approvalStatus === 'rejected' ? '/auth/rejected' : '/auth/pending'
      } else {
        const role = await resolveUserSessionRole(supabase, user)
        url.pathname = getDefaultDashboardPath(role)
      }

      const response = redirectWithSessionCookies(url, request, supabaseResponse)
      // 세션별로 갈라지는 응답이라 공유 캐시(CDN·브라우저)에 남기지 않는다.
      response.headers.set(
        'Cache-Control',
        'private, no-cache, no-store, max-age=0, must-revalidate',
      )
      return response
    }

    if (
      isPublicCarbCalculatorPath(request.nextUrl.pathname) ||
      isPublicPrivacyPath(request.nextUrl.pathname) ||
      isPublicBrandHomePath(request.nextUrl.pathname) ||
      isPublicBookingPath(request.nextUrl.pathname) ||
      isPublicCoachDayPath(request.nextUrl.pathname) ||
      isPublicGarminWebhookPath(request.nextUrl.pathname) ||
      isPublicGoogleCalendarSyncPath(request.nextUrl.pathname) ||
      isPublicPacePath(request.nextUrl.pathname) ||
      isPublicApplyPath(request.nextUrl.pathname) ||
      isPublicSetPasswordPath(request.nextUrl.pathname)
    ) {
      return finalizeProxyResponse(request, supabaseResponse, staleSession)
    }

    if (
      request.nextUrl.pathname.startsWith('/dashboard') &&
      !user
    ) {
      return redirectWithSessionCookies(
        new URL(
          buildLoginRedirectUrl(
            request.nextUrl.pathname,
            request.nextUrl.search,
          ),
          request.nextUrl.origin,
        ),
        request,
        supabaseResponse,
      )
    }

    if (user) {
      const metadataStatus = user.user_metadata?.approval_status as
        | ProfileApprovalStatus
        | undefined
      const fastApproval = resolveApprovalFast(user.email, metadataStatus)

      if (
        shouldUseMetadataDashboardFastPath(request, user, fastApproval) ||
        shouldUseDevDashboardFastPath(request, user, fastApproval) ||
        (fastApproval &&
          isRscPrefetch(request) &&
          request.nextUrl.pathname.startsWith('/dashboard') &&
          isProfileAccessAllowed(fastApproval, user.email))
      ) {
        return finalizeProxyResponse(request, supabaseResponse, staleSession)
      }

      const approvalStatus = await getProfileApprovalStatus(
        supabase,
        user.id,
        user.email,
        metadataStatus,
      )

      if (
        !isProfileAccessAllowed(approvalStatus, user.email) &&
        (request.nextUrl.pathname.startsWith('/dashboard') ||
          request.nextUrl.pathname.startsWith('/auth/login'))
      ) {
        const url = request.nextUrl.clone()
        url.pathname =
          approvalStatus === 'rejected' ? '/auth/rejected' : '/auth/pending'
        return redirectWithSessionCookies(url, request, supabaseResponse)
      }

      if (
        isAuthStatusPath(request.nextUrl.pathname) &&
        isProfileAccessAllowed(approvalStatus, user.email)
      ) {
        const role = await resolveUserSessionRole(supabase, user)
        const url = request.nextUrl.clone()
        url.pathname = getDefaultDashboardPath(role)
        return redirectWithSessionCookies(url, request, supabaseResponse)
      }
    }

    if (user && request.nextUrl.pathname.startsWith('/dashboard')) {
      const role = await resolveUserSessionRole(supabase, user)

      if (!canAccessPath(role, request.nextUrl.pathname)) {
        const url = request.nextUrl.clone()
        const hasEventMatch = url.searchParams.has('eventMatch')
        if (hasEventMatch && canAccessPath(role, '/dashboard/my')) {
          url.pathname = '/dashboard/my'
        } else if (
          hasEventMatch &&
          canAccessPath(role, '/dashboard/running-portal')
        ) {
          url.pathname = '/dashboard/running-portal'
        } else {
          url.pathname = getDefaultDashboardPath(role)
        }
        return redirectWithSessionCookies(url, request, supabaseResponse)
      }
    }

    if (
      request.nextUrl.pathname.startsWith('/auth/login') &&
      user
    ) {
      const role = await resolveUserSessionRole(supabase, user)
      const nextPath = getSafeNextPath(
        request.nextUrl.searchParams.get('next'),
        getDefaultDashboardPath(role),
      )
      const url = request.nextUrl.clone()
      const [pathname, search = ''] = nextPath.split('?')
      url.pathname = pathname
      url.search = search ? `?${search}` : ''
      return redirectWithSessionCookies(url, request, supabaseResponse)
    }

    return finalizeProxyResponse(request, supabaseResponse, staleSession)
  } catch (error) {
    console.error('[proxy] updateSession failed:', error)
    return supabaseResponse
  }
}

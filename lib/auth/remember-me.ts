/** 자동 로그인 유지 기간 (쿠키) — 태블릿 장기 사용 */
export const REMEMBER_ME_MAX_AGE_SECONDS = 60 * 60 * 24 * 90

export const REMEMBER_ME_COOKIE = 'onestep-remember-me'
export const REMEMBER_ME_STORAGE_KEY = 'onestep-remember-me'
export const LOGIN_IDENTIFIER_STORAGE_KEY = 'onestep-login-identifier'

export function isRememberMeEnabled(value: string | undefined | null): boolean {
  return value === '1'
}

/** 명시적으로 끈 경우만 false — 쿠키가 없으면 로그인 유지로 간주 */
export function shouldPersistAuthSession(
  cookies: ReadonlyArray<{ name: string; value: string }>,
): boolean {
  const remember = cookies.find((cookie) => cookie.name === REMEMBER_ME_COOKIE)
  if (!remember) return true
  return remember.value !== '0'
}

export function getRememberMeFromCookieList(
  cookies: ReadonlyArray<{ name: string; value: string }>,
): boolean {
  return shouldPersistAuthSession(cookies)
}

type CookieOptionBag = {
  maxAge?: number
  expires?: Date | number
  path?: string
  sameSite?: 'lax' | 'strict' | 'none' | boolean
  secure?: boolean
  httpOnly?: boolean
  domain?: string
}

/**
 * Supabase sb-* 쿠키에 자동로그인 기간을 강제합니다.
 * refresh 시 Supabase가 짧은 expires를 넣어도 90일로 다시 맞춥니다.
 */
export function applyRememberMeToSupabaseCookieOptions<T extends CookieOptionBag>(
  name: string,
  options: T,
  rememberMe: boolean,
): T {
  if (!name.startsWith('sb-')) return options

  if (!rememberMe) {
    // 세션 쿠키: 브라우저/앱을 완전히 닫으면 만료
    const next = { ...options } as T & CookieOptionBag
    delete next.maxAge
    delete next.expires
    return next as T
  }

  const next = { ...options } as T & CookieOptionBag
  next.maxAge = REMEMBER_ME_MAX_AGE_SECONDS
  // 짧은 expires가 남아 있으면 브라우저가 maxAge보다 expires를 우선할 수 있음
  delete next.expires
  if (!next.path) next.path = '/'
  if (!next.sameSite) next.sameSite = 'lax'
  return next as T
}

/** 서버·브라우저 Supabase 클라이언트가 같이 쓰는 인증 쿠키 옵션. Domain은 넣지 않는다. */
export const SUPABASE_AUTH_COOKIE_OPTIONS = {
  path: '/',
  sameSite: 'lax' as const,
  httpOnly: false,
  secure: process.env.NODE_ENV === 'production',
  maxAge: REMEMBER_ME_MAX_AGE_SECONDS,
}

function isCookieRemoval(options: CookieOptionBag | undefined, value?: string) {
  if (value === '') return true
  if (options?.maxAge === 0) return true
  if (options?.expires instanceof Date && options.expires.getTime() <= Date.now()) {
    return true
  }
  if (typeof options?.expires === 'number' && options.expires <= Date.now()) {
    return true
  }
  return false
}

/**
 * Supabase가 넘긴 쿠키 옵션 위에 자동 로그인 기간을 다시 씌웁니다.
 * `@supabase/ssr`는 cookieOptions.maxAge를 400일로 덮어쓰므로, set 직전에 반드시 호출합니다.
 * 삭제(maxAge 0)에는 90일을 다시 넣지 않습니다.
 */
export function mergeSupabaseAuthCookieOptions<T extends CookieOptionBag>(
  name: string,
  options: T | undefined,
  rememberMe: boolean,
  value?: string,
): T {
  const incoming = { ...(options ?? {}) } as T & CookieOptionBag
  delete incoming.domain

  if (!name.startsWith('sb-')) return incoming as T

  if (isCookieRemoval(incoming, value)) {
    return {
      ...incoming,
      path: '/',
      sameSite: 'lax',
      secure: SUPABASE_AUTH_COOKIE_OPTIONS.secure,
      httpOnly: false,
      maxAge: 0,
      expires: new Date(0),
    } as T
  }

  if (!rememberMe) {
    const sessionCookie = {
      ...incoming,
      path: '/',
      sameSite: 'lax' as const,
      secure: SUPABASE_AUTH_COOKIE_OPTIONS.secure,
      httpOnly: false,
    }
    delete sessionCookie.maxAge
    delete sessionCookie.expires
    return sessionCookie as T
  }

  const persisted = {
    ...incoming,
    ...SUPABASE_AUTH_COOKIE_OPTIONS,
  }
  delete persisted.expires
  return persisted as T
}

/** 브라우저에서 자동 로그인 여부를 읽습니다. 쿠키가 없으면 유지가 기본값입니다. */
export function readBrowserRememberMe(): boolean {
  if (typeof document === 'undefined') return true

  const prefix = `${REMEMBER_ME_COOKIE}=`
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (!trimmed.startsWith(prefix)) continue
    try {
      return decodeURIComponent(trimmed.slice(prefix.length)) !== '0'
    } catch {
      return trimmed.slice(prefix.length) !== '0'
    }
  }

  try {
    if (window.localStorage.getItem(REMEMBER_ME_STORAGE_KEY) === '0') return false
  } catch {
    // ignore storage errors
  }

  return true
}

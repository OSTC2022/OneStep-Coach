import { createBrowserClient } from '@supabase/ssr'
import { getPublicSupabaseEnv } from '@/lib/supabase/env'
import {
  SUPABASE_AUTH_COOKIE_OPTIONS,
  mergeSupabaseAuthCookieOptions,
  readBrowserRememberMe,
} from '@/lib/auth/remember-me'

function readBrowserCookies() {
  if (typeof document === 'undefined') return []
  if (!document.cookie) return []

  return document.cookie.split(';').flatMap((part) => {
    const trimmed = part.trim()
    if (!trimmed) return []
    const separator = trimmed.indexOf('=')
    const name = separator === -1 ? trimmed : trimmed.slice(0, separator)
    const rawValue = separator === -1 ? '' : trimmed.slice(separator + 1)
    try {
      return [{ name, value: decodeURIComponent(rawValue) }]
    } catch {
      return [{ name, value: rawValue }]
    }
  })
}

function serializeBrowserCookie(
  name: string,
  value: string,
  options: {
    path?: string
    sameSite?: 'lax' | 'strict' | 'none' | boolean
    secure?: boolean
    maxAge?: number
    expires?: Date
  },
) {
  const parts = [`${name}=${encodeURIComponent(value)}`]
  parts.push(`Path=${options.path || '/'}`)
  if (typeof options.maxAge === 'number') {
    parts.push(`Max-Age=${options.maxAge}`)
  }
  if (options.expires instanceof Date) {
    parts.push(`Expires=${options.expires.toUTCString()}`)
  }
  const sameSite =
    options.sameSite === true
      ? 'Strict'
      : options.sameSite === false
        ? undefined
        : options.sameSite
  if (sameSite) {
    parts.push(`SameSite=${sameSite}`)
  }
  if (options.secure) parts.push('Secure')
  return parts.join('; ')
}

export function createClient() {
  const { url, anonKey } = getPublicSupabaseEnv({ log: true })
  return createBrowserClient(url, anonKey, {
    cookieOptions: {
      path: SUPABASE_AUTH_COOKIE_OPTIONS.path,
      sameSite: SUPABASE_AUTH_COOKIE_OPTIONS.sameSite,
      httpOnly: SUPABASE_AUTH_COOKIE_OPTIONS.httpOnly,
      secure: SUPABASE_AUTH_COOKIE_OPTIONS.secure,
      maxAge: SUPABASE_AUTH_COOKIE_OPTIONS.maxAge,
    },
    cookies: {
      getAll() {
        return readBrowserCookies()
      },
      setAll(cookiesToSet) {
        if (typeof document === 'undefined') return
        const rememberMe = readBrowserRememberMe()
        for (const { name, value, options } of cookiesToSet) {
          document.cookie = serializeBrowserCookie(
            name,
            value,
            mergeSupabaseAuthCookieOptions(name, options, rememberMe, value),
          )
        }
      },
    },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
}

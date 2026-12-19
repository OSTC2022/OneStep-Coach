import { createBrowserClient } from '@supabase/ssr'
import { getPublicSupabaseEnv } from '@/lib/supabase/env'
import { SUPABASE_AUTH_COOKIE_OPTIONS } from '@/lib/auth/remember-me'

export function createClient() {
  const { url, anonKey } = getPublicSupabaseEnv({ log: true })
  return createBrowserClient(url, anonKey, {
    cookieOptions: {
      path: SUPABASE_AUTH_COOKIE_OPTIONS.path,
      sameSite: SUPABASE_AUTH_COOKIE_OPTIONS.sameSite,
      httpOnly: SUPABASE_AUTH_COOKIE_OPTIONS.httpOnly,
      maxAge: SUPABASE_AUTH_COOKIE_OPTIONS.maxAge,
    },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
}

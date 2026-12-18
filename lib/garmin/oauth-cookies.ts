import 'server-only'

import { cookies } from 'next/headers'
import type { NextResponse } from 'next/server'
import {
  GARMIN_OAUTH_COOKIE_MAX_AGE,
  GARMIN_OAUTH_RETURN_COOKIE,
  GARMIN_OAUTH_STATE_COOKIE,
  GARMIN_OAUTH_VERIFIER_COOKIE,
  defaultGarminReturnPath,
} from '@/lib/garmin/config'

const cookieBase = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: GARMIN_OAUTH_COOKIE_MAX_AGE,
}

export function applyGarminOAuthCookies(
  response: NextResponse,
  input: { state: string; codeVerifier: string; returnPath?: string },
) {
  response.cookies.set(GARMIN_OAUTH_STATE_COOKIE, input.state, cookieBase)
  response.cookies.set(GARMIN_OAUTH_VERIFIER_COOKIE, input.codeVerifier, cookieBase)
  response.cookies.set(
    GARMIN_OAUTH_RETURN_COOKIE,
    sanitizeReturnPath(input.returnPath),
    cookieBase,
  )
}

export function clearGarminOAuthCookies(response: NextResponse) {
  for (const name of [
    GARMIN_OAUTH_STATE_COOKIE,
    GARMIN_OAUTH_VERIFIER_COOKIE,
    GARMIN_OAUTH_RETURN_COOKIE,
  ]) {
    response.cookies.set(name, '', { ...cookieBase, maxAge: 0 })
  }
}

export async function readGarminOAuthCookies(): Promise<{
  state: string | null
  codeVerifier: string | null
  returnPath: string
}> {
  const jar = await cookies()
  return {
    state: jar.get(GARMIN_OAUTH_STATE_COOKIE)?.value ?? null,
    codeVerifier: jar.get(GARMIN_OAUTH_VERIFIER_COOKIE)?.value ?? null,
    returnPath: sanitizeReturnPath(jar.get(GARMIN_OAUTH_RETURN_COOKIE)?.value),
  }
}

function sanitizeReturnPath(raw: string | null | undefined): string {
  const value = (raw ?? '').trim()
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('://')) {
    return defaultGarminReturnPath()
  }
  if (
    value.startsWith('/dashboard/my') ||
    value.startsWith('/dashboard/running-portal') ||
    value.startsWith('/dashboard/profile') ||
    value.startsWith('/dashboard/my/profile')
  ) {
    return value.split('?')[0] || defaultGarminReturnPath()
  }
  return defaultGarminReturnPath()
}

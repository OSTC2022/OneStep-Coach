import 'server-only'

import { randomBytes } from 'crypto'
import { cookies } from 'next/headers'
import type { NextResponse } from 'next/server'
import {
  STRAVA_OAUTH_COOKIE_MAX_AGE,
  STRAVA_OAUTH_RETURN_COOKIE,
  STRAVA_OAUTH_STATE_COOKIE,
  defaultStravaReturnPath,
} from '@/lib/strava/config'

const cookieBase = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: STRAVA_OAUTH_COOKIE_MAX_AGE,
}

export function createStravaOAuthState(): string {
  return randomBytes(24).toString('base64url')
}

export function applyStravaOAuthCookies(
  response: NextResponse,
  input: { state: string; returnPath?: string },
) {
  response.cookies.set(STRAVA_OAUTH_STATE_COOKIE, input.state, cookieBase)
  response.cookies.set(
    STRAVA_OAUTH_RETURN_COOKIE,
    sanitizeReturnPath(input.returnPath),
    cookieBase,
  )
}

export function clearStravaOAuthCookies(response: NextResponse) {
  for (const name of [STRAVA_OAUTH_STATE_COOKIE, STRAVA_OAUTH_RETURN_COOKIE]) {
    response.cookies.set(name, '', { ...cookieBase, maxAge: 0 })
  }
}

export async function readStravaOAuthCookies(): Promise<{
  state: string | null
  returnPath: string
}> {
  const jar = await cookies()
  return {
    state: jar.get(STRAVA_OAUTH_STATE_COOKIE)?.value ?? null,
    returnPath: sanitizeReturnPath(jar.get(STRAVA_OAUTH_RETURN_COOKIE)?.value),
  }
}

function sanitizeReturnPath(raw: string | null | undefined): string {
  const value = (raw ?? '').trim()
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('://')) {
    return defaultStravaReturnPath()
  }
  if (
    value.startsWith('/dashboard/my') ||
    value.startsWith('/dashboard/running-portal') ||
    value.startsWith('/dashboard/profile') ||
    value.startsWith('/dashboard/my/profile')
  ) {
    return value.split('?')[0] || defaultStravaReturnPath()
  }
  return defaultStravaReturnPath()
}

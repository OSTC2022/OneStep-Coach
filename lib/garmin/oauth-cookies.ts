import 'server-only'

import { cookies } from 'next/headers'
import type { NextResponse } from 'next/server'
import {
  GARMIN_OAUTH_BOOSTER_MEMBER_COOKIE,
  GARMIN_OAUTH_COOKIE_MAX_AGE,
  GARMIN_OAUTH_MODE_COOKIE,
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

export type GarminOAuthMode = 'member' | 'booster'

export function applyGarminOAuthCookies(
  response: NextResponse,
  input: {
    state: string
    codeVerifier: string
    returnPath?: string
    mode?: GarminOAuthMode
    boosterMemberId?: string | null
  },
) {
  response.cookies.set(GARMIN_OAUTH_STATE_COOKIE, input.state, cookieBase)
  response.cookies.set(GARMIN_OAUTH_VERIFIER_COOKIE, input.codeVerifier, cookieBase)
  response.cookies.set(
    GARMIN_OAUTH_RETURN_COOKIE,
    sanitizeReturnPath(input.returnPath),
    cookieBase,
  )
  if (input.mode === 'booster' && input.boosterMemberId) {
    response.cookies.set(GARMIN_OAUTH_MODE_COOKIE, 'booster', cookieBase)
    response.cookies.set(GARMIN_OAUTH_BOOSTER_MEMBER_COOKIE, input.boosterMemberId, cookieBase)
  } else {
    response.cookies.set(GARMIN_OAUTH_MODE_COOKIE, '', { ...cookieBase, maxAge: 0 })
    response.cookies.set(GARMIN_OAUTH_BOOSTER_MEMBER_COOKIE, '', { ...cookieBase, maxAge: 0 })
  }
}

export function clearGarminOAuthCookies(response: NextResponse) {
  for (const name of [
    GARMIN_OAUTH_STATE_COOKIE,
    GARMIN_OAUTH_VERIFIER_COOKIE,
    GARMIN_OAUTH_RETURN_COOKIE,
    GARMIN_OAUTH_MODE_COOKIE,
    GARMIN_OAUTH_BOOSTER_MEMBER_COOKIE,
  ]) {
    response.cookies.set(name, '', { ...cookieBase, maxAge: 0 })
  }
}

export async function readGarminOAuthCookies(): Promise<{
  state: string | null
  codeVerifier: string | null
  returnPath: string
  mode: GarminOAuthMode
  boosterMemberId: string | null
}> {
  const jar = await cookies()
  const mode = jar.get(GARMIN_OAUTH_MODE_COOKIE)?.value === 'booster' ? 'booster' : 'member'
  return {
    state: jar.get(GARMIN_OAUTH_STATE_COOKIE)?.value ?? null,
    codeVerifier: jar.get(GARMIN_OAUTH_VERIFIER_COOKIE)?.value ?? null,
    returnPath: sanitizeReturnPath(jar.get(GARMIN_OAUTH_RETURN_COOKIE)?.value),
    mode,
    boosterMemberId: jar.get(GARMIN_OAUTH_BOOSTER_MEMBER_COOKIE)?.value ?? null,
  }
}

export function sanitizeReturnPath(raw: string | null | undefined): string {
  const value = (raw ?? '').trim()
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('://')) {
    return defaultGarminReturnPath()
  }
  const path = value.split('?')[0] || ''
  if (
    path === '/pace' ||
    path.startsWith('/pace/') ||
    path.startsWith('/dashboard/my') ||
    path.startsWith('/dashboard/running-portal') ||
    path.startsWith('/dashboard/profile') ||
    path.startsWith('/dashboard/my/profile')
  ) {
    return path || defaultGarminReturnPath()
  }
  return defaultGarminReturnPath()
}

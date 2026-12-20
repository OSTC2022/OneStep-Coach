import 'server-only'

import { getPasswordSetupSiteUrl } from '@/lib/site-url'

export type PasswordSetupOtpType = 'recovery' | 'invite' | 'magiclink' | 'email' | 'signup'

const PASSWORD_SETUP_OTP_TYPES = new Set<PasswordSetupOtpType>([
  'recovery',
  'invite',
  'magiclink',
  'email',
  'signup',
])

export function isPasswordSetupOtpType(value: string | null | undefined): value is PasswordSetupOtpType {
  return Boolean(value && PASSWORD_SETUP_OTP_TYPES.has(value as PasswordSetupOtpType))
}

export function extractHashedToken(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const props = record.properties
  if (props && typeof props === 'object') {
    const hashed = (props as Record<string, unknown>).hashed_token
    if (typeof hashed === 'string' && hashed.length > 0) return hashed
  }
  const direct = record.hashed_token
  if (typeof direct === 'string' && direct.length > 0) return direct
  return null
}

export function extractVerificationType(data: unknown): PasswordSetupOtpType | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const props = record.properties
  const raw =
    props && typeof props === 'object'
      ? (props as Record<string, unknown>).verification_type
      : record.verification_type
  if (typeof raw !== 'string') return null
  if (raw === 'recovery' || raw === 'invite' || raw === 'magiclink' || raw === 'email' || raw === 'signup') {
    return raw
  }
  return null
}

/** 카카오/문자 미리보기 봇이 토큰을 소비하지 않도록 앱 중계 페이지 링크를 만든다. */
export function buildPasswordSetupRelayUrl(
  hashedToken: string,
  type: PasswordSetupOtpType = 'recovery',
  siteUrl?: string,
): string {
  const base = (siteUrl ?? getPasswordSetupSiteUrl()).replace(/\/$/, '')
  const params = new URLSearchParams({
    token_hash: hashedToken,
    type,
  })
  return `${base}/auth/set-password?${params.toString()}`
}

export function extractPasswordSetupRelayUrl(
  data: unknown,
  fallbackType: PasswordSetupOtpType = 'recovery',
  siteUrl?: string,
): string | null {
  const hashedToken = extractHashedToken(data)
  if (!hashedToken) return null
  const type = extractVerificationType(data) ?? fallbackType
  return buildPasswordSetupRelayUrl(hashedToken, type, siteUrl)
}

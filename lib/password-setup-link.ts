import 'server-only'

import { getPasswordSetupSiteUrl } from '@/lib/site-url'

export type PasswordSetupOtpType = 'recovery' | 'invite'

const PASSWORD_SETUP_OTP_TYPES = new Set<PasswordSetupOtpType>([
  'recovery',
  'invite',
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
  if (raw === 'invite') return 'invite'
  if (raw === 'recovery' || raw === 'magiclink' || raw === 'email' || raw === 'signup') {
    return 'recovery'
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
  const relayType: PasswordSetupOtpType = type === 'invite' ? 'invite' : 'recovery'
  return `${base}/auth/set-password?token_hash=${encodeURIComponent(hashedToken)}&type=${relayType}`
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

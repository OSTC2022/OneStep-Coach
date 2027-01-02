import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

/**
 * 가민 OAuth state 봉인 토큰 — 크루원(CrewOne)발 가민 연동 전용.
 *
 * 문제: 크루원 `/pace` → onesteptc.com/api/garmin/connect?mode=booster → 가민 동의 → onesteptc.com/api/garmin/callback
 *  흐름에서 "크루원발(mode=booster)" 여부와 PKCE code_verifier 를 OAuth 쿠키에만 담아 두었다.
 *  iOS PWA·카톡 인앱 브라우저에서 가민 동의가 Garmin Connect 앱을 거쳐 다른 브라우저(Safari)로 돌아오면
 *  콜백 시점에 그 쿠키가 없어서 mode 가 'member'(원스텝 회원 연동)로 떨어지고,
 *  원스텝 로그인 세션이 없는 크루원 회원은 onesteptc.com 로그인 화면으로 튕겼다.
 *
 * 해결: 크루원발 연동에서는 state 파라미터 자체를 AES-256-GCM 으로 봉인해
 *  (mode·크루원 member id·code_verifier·만료 시각)을 담는다. 콜백에서 쿠키가 사라졌어도
 *  state 의 인증 태그(HMAC 역할)와 만료를 검증한 뒤에만 크루원 흐름으로 이어 간다.
 *   · 위조·변조: 키(서버 시크릿) 없이는 만들 수 없음 — 쿠키 state 비교와 같은 수준 이상의 state 검증
 *   · code_verifier: 암호문으로만 담겨 URL·가민 서버에 원문이 노출되지 않음 (PKCE 유지)
 *   · 만료: 쿠키 TTL 과 같은 10분 (expiresAt)
 *
 * ※ 'server-only' 를 import 하지 않는다 — 단위 테스트(node --test, 타입 스트리핑)가 이 모듈을 직접 불러온다.
 *   키는 호출자가 인자로 넘긴다 (라우트는 GARMIN_CLIENT_SECRET 에서 파생).
 */

const GARMIN_STATE_AEAD = 'aes-256-gcm'
const GARMIN_STATE_AAD = Buffer.from('garmin-oauth-state:v1', 'utf8')
const GARMIN_STATE_VERSION = 1
const IV_LENGTH = 12
const TAG_LENGTH = 16
const MAX_SEALED_STATE_LENGTH = 1024

function base64UrlEncode(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function base64UrlDecode(value: string): Buffer | null {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) return null
  const padding = value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4))
  try {
    return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/') + padding, 'base64')
  } catch {
    return null
  }
}

function deriveStateKey(secret: string): Buffer {
  return createHash('sha256').update(`garmin-oauth-state:v1:${secret}`).digest()
}

export type GarminSealedStatePayload = {
  mode: 'booster'
  boosterMemberId: string
  codeVerifier: string
  /** epoch 초 — 이 시각 이후에는 쓰지 않는다 */
  expiresAt: number
}

/**
 * 크루원발 가민 연동 state 봉인.
 * 같은 입력이어도 매번 다른 토큰이 나온다 (랜덤 IV).
 */
export function sealGarminOAuthState(
  input: {
    mode: 'booster'
    boosterMemberId: string
    codeVerifier: string
    expiresAt: number
  },
  secret: string,
): string {
  if (!secret) throw new Error('garmin_state_secret_required')
  if (!input.boosterMemberId || !input.codeVerifier) {
    throw new Error('garmin_state_payload_invalid')
  }
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(GARMIN_STATE_AEAD, deriveStateKey(secret), iv, {
    authTagLength: TAG_LENGTH,
  })
  cipher.setAAD(GARMIN_STATE_AAD)
  const body = JSON.stringify({
    v: GARMIN_STATE_VERSION,
    m: input.mode,
    b: input.boosterMemberId,
    c: input.codeVerifier,
    e: input.expiresAt,
  })
  const ciphertext = Buffer.concat([cipher.update(body, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return base64UrlEncode(Buffer.concat([iv, ciphertext, tag]))
}

export type GarminSealedStateFailure = 'missing' | 'malformed' | 'invalid' | 'expired'

export type OpenGarminOAuthStateResult =
  | { ok: true; payload: GarminSealedStatePayload }
  | { ok: false; reason: GarminSealedStateFailure }

/** state 봉인 검증 — 인증 태그·페이로드 형식·만료를 모두 통과해야 ok */
export function openGarminOAuthState(
  token: string | null | undefined,
  secret: string | null | undefined,
  nowEpochSec: number,
): OpenGarminOAuthStateResult {
  const raw = String(token ?? '').trim()
  if (!raw) return { ok: false, reason: 'missing' }
  if (!secret) return { ok: false, reason: 'invalid' }
  if (raw.length > MAX_SEALED_STATE_LENGTH) return { ok: false, reason: 'malformed' }

  const packed = base64UrlDecode(raw)
  if (!packed || packed.length <= IV_LENGTH + TAG_LENGTH) {
    return { ok: false, reason: 'malformed' }
  }
  const iv = packed.subarray(0, IV_LENGTH)
  const tag = packed.subarray(packed.length - TAG_LENGTH)
  const ciphertext = packed.subarray(IV_LENGTH, packed.length - TAG_LENGTH)

  let parsed: Record<string, unknown>
  try {
    const decipher = createDecipheriv(GARMIN_STATE_AEAD, deriveStateKey(secret), iv, {
      authTagLength: TAG_LENGTH,
    })
    decipher.setAAD(GARMIN_STATE_AAD)
    decipher.setAuthTag(tag)
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
    const json = JSON.parse(plain) as unknown
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      return { ok: false, reason: 'invalid' }
    }
    parsed = json as Record<string, unknown>
  } catch {
    return { ok: false, reason: 'invalid' }
  }

  if (parsed.v !== GARMIN_STATE_VERSION || parsed.m !== 'booster') {
    return { ok: false, reason: 'invalid' }
  }
  if (typeof parsed.b !== 'string' || !parsed.b.trim()) return { ok: false, reason: 'invalid' }
  if (typeof parsed.c !== 'string' || !parsed.c.trim()) return { ok: false, reason: 'invalid' }
  if (typeof parsed.e !== 'number' || !Number.isFinite(parsed.e)) {
    return { ok: false, reason: 'invalid' }
  }
  if (parsed.e <= nowEpochSec) return { ok: false, reason: 'expired' }

  return {
    ok: true,
    payload: {
      mode: 'booster',
      boosterMemberId: parsed.b,
      codeVerifier: parsed.c,
      expiresAt: parsed.e,
    },
  }
}

/** OAuth 쿠키에서 읽어 온 값 (readGarminOAuthCookies 결과와 같은 모양) */
export type GarminCallbackCookieSnapshot = {
  state: string | null
  codeVerifier: string | null
  returnPath: string
  mode: 'member' | 'booster'
  boosterMemberId: string | null
}

export type GarminCallbackFlow =
  | {
      flow: 'booster'
      /** 'cookie' = OAuth 쿠키가 남아 있음(기존) · 'sealed_state' = 쿠키 유실, state 봉인으로 복원 */
      origin: 'cookie' | 'sealed_state'
      boosterMemberId: string | null
      codeVerifier: string | null
      /** 콜백 state 파라미터와 비교할 기대 state */
      expectedState: string | null
    }
  | { flow: 'member' }

/**
 * 가민 콜백을 원스텝 회원 연동(member)으로 처리할지 크루원 연동(booster)으로 처리할지 결정한다.
 * ① OAuth 쿠키에 mode=booster 가 남아 있으면 기존과 동일하게 크루원 흐름 (쿠키 state 비교는 그대로).
 * ② 쿠키가 사라졌어도 state 파라미터가 유효한 봉인 토큰이고(서명·만료 통과),
 *    쿠키 state 가 없거나 state 파라미터와 같으면 크루원 흐름으로 복원한다.
 * ③ 그 외에는 기존 원스텝 회원 흐름 (여기서 원스텝 세션이 없으면 로그인으로 안내 — 기존 동작).
 */
export function resolveGarminCallbackFlow(input: {
  cookies: GarminCallbackCookieSnapshot
  stateParam: string | null
  secret: string | null
  nowEpochSec: number
}): GarminCallbackFlow {
  const { cookies, stateParam, secret, nowEpochSec } = input

  if (cookies.mode === 'booster') {
    return {
      flow: 'booster',
      origin: 'cookie',
      boosterMemberId: cookies.boosterMemberId,
      codeVerifier: cookies.codeVerifier,
      expectedState: cookies.state,
    }
  }

  const opened = openGarminOAuthState(stateParam, secret, nowEpochSec)
  if (opened.ok && (!cookies.state || cookies.state === stateParam)) {
    return {
      flow: 'booster',
      origin: 'sealed_state',
      boosterMemberId: opened.payload.boosterMemberId,
      codeVerifier: cookies.codeVerifier || opened.payload.codeVerifier,
      expectedState: cookies.state ?? stateParam,
    }
  }

  return { flow: 'member' }
}

export type GarminBoosterCallbackValidation =
  | { ok: true; boosterMemberId: string; codeVerifier: string }
  | { ok: false; reason: 'missing_oauth' | 'state_mismatch' | 'missing_member' }

/** 크루원발 콜백의 state·verifier·member id 검증 (기존 handleBoosterCallback 검사 순서 그대로) */
export function validateGarminBoosterCallback(input: {
  code: string | null
  state: string | null
  oauthState: string | null
  codeVerifier: string | null
  boosterMemberId: string | null
}): GarminBoosterCallbackValidation {
  if (!input.code || !input.state || !input.oauthState || !input.codeVerifier) {
    return { ok: false, reason: 'missing_oauth' }
  }
  if (input.state !== input.oauthState) {
    return { ok: false, reason: 'state_mismatch' }
  }
  if (!input.boosterMemberId) {
    return { ok: false, reason: 'missing_member' }
  }
  return {
    ok: true,
    boosterMemberId: input.boosterMemberId,
    codeVerifier: input.codeVerifier,
  }
}

/** 크루원발 콜백 완료/실패 시 돌려보낼 크루원 주소 (예: https://crewone.co.kr/me?garmin=connected&bf=ok) */
export function buildGarminBoosterCallbackUrl(siteUrl: string, query: string): string {
  return `${siteUrl.replace(/\/+$/, '')}/me?${query}`
}

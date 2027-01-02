/**
 * 크루원(CrewOne)발 가민 OAuth 콜백 회귀 테스트 — lib/garmin/oauth-state.ts
 *   실행: node --test scripts/garmin-booster-oauth-callback.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 제보 버그(2027-01-02 박승희님):
 *   crewone.co.kr /pace [가민 연동하기] → Garmin Connect 동의 → onesteptc.com 로그인 화면으로 튕김.
 *   원인: 크루원발(mode=booster) 여부·state·PKCE code_verifier 를 OAuth 쿠키에만 담아 두어,
 *   iOS PWA·인앱 브라우저에서 가민 동의가 Garmin Connect 앱을 거쳐 다른 브라우저(Safari)로 돌아오면
 *   콜백 시점에 쿠키가 사라져 mode='member'(원스텝 회원 연동)로 떨어지고,
 *   원스텝 로그인 세션이 없는 크루원 회원은 onesteptc.com 로그인으로 리다이렉트됐다.
 *
 * 검증
 *  ① 원스텝 로그인·OAuth 쿠키가 전혀 없는 상태의 크루원발 콜백이
 *     원스텝 로그인으로 튕기지 않고(flow='member' 아님) 크루원(crewone.co.kr) 완료로 이어지는지
 *  ② state 검증·만료·변조 거부는 약화되지 않았는지
 *  ③ 기존 쿠키 기반 흐름(크루원발/원스텝 회원발)은 그대로인지
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildGarminBoosterCallbackUrl,
  openGarminOAuthState,
  resolveGarminCallbackFlow,
  sealGarminOAuthState,
  validateGarminBoosterCallback,
} from '../lib/garmin/oauth-state.ts'

const SECRET = 'test-garmin-client-secret'
const OTHER_SECRET = 'other-garmin-client-secret'
const MEMBER_ID = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b'
const CODE_VERIFIER = 'Vq3nR8xT2mK7pL4sW9zB1cF6hJ0yN5uA8dG2eQ7rT3k'
const NOW = 1_800_000_000
const EXPIRES_AT = NOW + 600
const CREWONE_URL = 'https://crewone.co.kr'

/** 원스텝 로그인 세션도, 가민 OAuth 쿠키도 하나도 없는 브라우저 컨텍스트 */
function emptyCookieSnapshot() {
  return {
    state: null,
    codeVerifier: null,
    returnPath: '/dashboard/my',
    mode: 'member',
    boosterMemberId: null,
  }
}

function sealTestState(overrides = {}) {
  return sealGarminOAuthState(
    {
      mode: 'booster',
      boosterMemberId: MEMBER_ID,
      codeVerifier: CODE_VERIFIER,
      expiresAt: EXPIRES_AT,
      ...overrides,
    },
    SECRET,
  )
}

/** 콜백 라우트의 크루원 분기를 그대로 따라가 본다 (검증 → 성공/실패 쿼리 → 복귀 주소) */
function simulateBoosterCallback({ stateParam, code = 'garmin-auth-code', flow, siteUrl = CREWONE_URL }) {
  if (flow.flow !== 'booster') {
    return { bouncedToOnestepLoginPath: true, redirectUrl: null, reason: 'member_flow' }
  }
  const validation = validateGarminBoosterCallback({
    code,
    state: stateParam,
    oauthState: flow.expectedState,
    codeVerifier: flow.codeVerifier,
    boosterMemberId: flow.boosterMemberId,
  })
  const query = validation.ok
    ? 'garmin=connected&bf=ok'
    : `garmin=error&reason=${validation.reason}`
  return {
    bouncedToOnestepLoginPath: false,
    redirectUrl: buildGarminBoosterCallbackUrl(siteUrl, query),
    reason: validation.ok ? null : validation.reason,
    validation,
  }
}

test('원스텝 로그인·OAuth 쿠키가 없어도 크루원발 콜백은 원스텝 로그인이 아닌 크루원 완료로 간다', () => {
  const sealed = sealTestState()

  const flow = resolveGarminCallbackFlow({
    cookies: emptyCookieSnapshot(),
    stateParam: sealed,
    secret: SECRET,
    nowEpochSec: NOW,
  })

  assert.equal(flow.flow, 'booster')
  assert.equal(flow.origin, 'sealed_state')
  assert.equal(flow.boosterMemberId, MEMBER_ID)
  assert.equal(flow.codeVerifier, CODE_VERIFIER)
  assert.equal(flow.expectedState, sealed)

  const result = simulateBoosterCallback({ stateParam: sealed, flow })
  assert.equal(result.bouncedToOnestepLoginPath, false)
  assert.equal(result.reason, null)
  assert.equal(result.validation.ok, true)
  assert.equal(result.redirectUrl, 'https://crewone.co.kr/me?garmin=connected&bf=ok')
  assert.ok(!result.redirectUrl.includes('onesteptc.com'))
  assert.ok(!result.redirectUrl.includes('/auth/login'))
})

test('기존 OAuth 쿠키가 남아 있으면 크루원발 콜백은 기존 쿠키 흐름 그대로다', () => {
  const sealed = sealTestState()
  const flow = resolveGarminCallbackFlow({
    cookies: {
      state: sealed,
      codeVerifier: CODE_VERIFIER,
      returnPath: '/dashboard/my',
      mode: 'booster',
      boosterMemberId: MEMBER_ID,
    },
    stateParam: sealed,
    secret: SECRET,
    nowEpochSec: NOW,
  })
  assert.equal(flow.flow, 'booster')
  assert.equal(flow.origin, 'cookie')
  const result = simulateBoosterCallback({ stateParam: sealed, flow })
  assert.equal(result.reason, null)
  assert.equal(result.redirectUrl, 'https://crewone.co.kr/me?garmin=connected&bf=ok')
})

test('쿠키 state 가 남았는데 state 파라미터와 다르면 크루원 흐름으로 복원하지 않는다 (state 검증 유지)', () => {
  const sealed = sealTestState()
  // 원스텝 회원 흐름 쿠키가 남아 있는데 state 파라미터만 봉인 토큰인 경우 → member 흐름(기존 state_mismatch 검사)
  const flow = resolveGarminCallbackFlow({
    cookies: {
      state: 'some-other-random-state',
      codeVerifier: 'member-verifier',
      returnPath: '/dashboard/my',
      mode: 'member',
      boosterMemberId: null,
    },
    stateParam: sealed,
    secret: SECRET,
    nowEpochSec: NOW,
  })
  assert.equal(flow.flow, 'member')

  // 크루원 쿠키가 있는데 state 파라미터가 쿠키와 다르면 기존처럼 state_mismatch 로 거부
  const mismatched = resolveGarminCallbackFlow({
    cookies: {
      state: 'another-state',
      codeVerifier: CODE_VERIFIER,
      returnPath: '/dashboard/my',
      mode: 'booster',
      boosterMemberId: MEMBER_ID,
    },
    stateParam: sealed,
    secret: SECRET,
    nowEpochSec: NOW,
  })
  assert.equal(mismatched.flow, 'booster')
  assert.equal(mismatched.origin, 'cookie')
  const result = simulateBoosterCallback({ stateParam: sealed, flow: mismatched })
  assert.equal(result.reason, 'state_mismatch')
  assert.equal(result.redirectUrl, 'https://crewone.co.kr/me?garmin=error&reason=state_mismatch')
})

test('쿠키 state 만 남아 봉인 state 와 같으면 code_verifier 도 봉인 토큰에서 복원한다', () => {
  const sealed = sealTestState()
  const flow = resolveGarminCallbackFlow({
    cookies: {
      state: sealed,
      codeVerifier: null,
      returnPath: '/dashboard/my',
      mode: 'member',
      boosterMemberId: null,
    },
    stateParam: sealed,
    secret: SECRET,
    nowEpochSec: NOW,
  })
  assert.equal(flow.flow, 'booster')
  assert.equal(flow.origin, 'sealed_state')
  assert.equal(flow.codeVerifier, CODE_VERIFIER)
  const result = simulateBoosterCallback({ stateParam: sealed, flow })
  assert.equal(result.validation.ok, true)
})

test('변조된 state 는 거부되고 크루원 흐름으로 복원되지 않는다', () => {
  const sealed = sealTestState()
  // 가운데 글자 하나를 바꿔 서명(인증 태그)을 깨뜨린다
  const index = Math.floor(sealed.length / 2)
  const replacement = sealed[index] === 'A' ? 'B' : 'A'
  const tampered = sealed.slice(0, index) + replacement + sealed.slice(index + 1)

  assert.equal(openGarminOAuthState(tampered, SECRET, NOW).ok, false)
  const flow = resolveGarminCallbackFlow({
    cookies: emptyCookieSnapshot(),
    stateParam: tampered,
    secret: SECRET,
    nowEpochSec: NOW,
  })
  assert.equal(flow.flow, 'member')

  // 앞/뒤를 잘라 낸 토큰, 이상한 문자, 빈 값도 모두 거부
  for (const bad of [sealed.slice(0, -4), sealed.slice(4), `${sealed}!`, 'not a token', '', null, undefined]) {
    assert.equal(openGarminOAuthState(bad, SECRET, NOW).ok, false)
    const result = resolveGarminCallbackFlow({
      cookies: emptyCookieSnapshot(),
      stateParam: bad ?? null,
      secret: SECRET,
      nowEpochSec: NOW,
    })
    assert.equal(result.flow, 'member')
  }
})

test('다른 시크릿·만료(10분 경과)·시크릿 없음은 모두 거부된다', () => {
  const sealed = sealTestState()

  assert.equal(openGarminOAuthState(sealed, OTHER_SECRET, NOW).ok, false)
  assert.equal(openGarminOAuthState(sealed, null, NOW).ok, false)
  assert.equal(openGarminOAuthState(sealed, SECRET, EXPIRES_AT - 1).ok, true)
  assert.deepEqual(openGarminOAuthState(sealed, SECRET, EXPIRES_AT), { ok: false, reason: 'expired' })
  assert.equal(openGarminOAuthState(sealed, SECRET, EXPIRES_AT + 1).ok, false)

  for (const [secret, now] of [
    [OTHER_SECRET, NOW],
    [null, NOW],
    [SECRET, EXPIRES_AT],
  ]) {
    const flow = resolveGarminCallbackFlow({
      cookies: emptyCookieSnapshot(),
      stateParam: sealed,
      secret,
      nowEpochSec: now,
    })
    assert.equal(flow.flow, 'member')
  }
})

test('원스텝 회원발 콜백(쿠키 mode=member + 무작위 state)은 기존 member 흐름 그대로다', () => {
  const flow = resolveGarminCallbackFlow({
    cookies: {
      state: 'random-member-state-value',
      codeVerifier: 'member-verifier',
      returnPath: '/dashboard/my',
      mode: 'member',
      boosterMemberId: null,
    },
    stateParam: 'random-member-state-value',
    secret: SECRET,
    nowEpochSec: NOW,
  })
  assert.equal(flow.flow, 'member')
})

test('봉인 토큰에는 code_verifier 원문이 들어가지 않고 state 길이도 짧게 유지된다', () => {
  const sealed = sealTestState()
  assert.ok(!sealed.includes(CODE_VERIFIER), 'code_verifier 원문이 state 에 노출되면 안 된다')
  assert.ok(!sealed.includes(MEMBER_ID), 'member id 원문이 state 에 노출되면 안 된다')
  assert.match(sealed, /^[A-Za-z0-9_-]+$/, 'state 는 URL 안전한 base64url 이어야 한다')
  assert.ok(sealed.length <= 256, `state 가 너무 길다: ${sealed.length}`)
  // 같은 입력이어도 매번 다른 토큰(랜덤 IV)
  assert.notEqual(sealed, sealTestState())
})

test('콜백 검증은 기존 검사 순서(필수값 → state 일치 → member id)를 유지한다', () => {
  const sealed = sealTestState()
  const base = {
    code: 'garmin-auth-code',
    state: sealed,
    oauthState: sealed,
    codeVerifier: CODE_VERIFIER,
    boosterMemberId: MEMBER_ID,
  }
  assert.equal(validateGarminBoosterCallback(base).ok, true)
  assert.deepEqual(validateGarminBoosterCallback({ ...base, code: null }), {
    ok: false,
    reason: 'missing_oauth',
  })
  assert.deepEqual(validateGarminBoosterCallback({ ...base, state: null }), {
    ok: false,
    reason: 'missing_oauth',
  })
  assert.deepEqual(validateGarminBoosterCallback({ ...base, oauthState: null }), {
    ok: false,
    reason: 'missing_oauth',
  })
  assert.deepEqual(validateGarminBoosterCallback({ ...base, codeVerifier: null }), {
    ok: false,
    reason: 'missing_oauth',
  })
  assert.deepEqual(validateGarminBoosterCallback({ ...base, state: 'other' }), {
    ok: false,
    reason: 'state_mismatch',
  })
  assert.deepEqual(validateGarminBoosterCallback({ ...base, boosterMemberId: null }), {
    ok: false,
    reason: 'missing_member',
  })
})

test('크루원 복귀 주소는 항상 crewone 사이트의 /me 로 만들어진다', () => {
  assert.equal(
    buildGarminBoosterCallbackUrl('https://crewone.co.kr', 'garmin=connected&bf=ok'),
    'https://crewone.co.kr/me?garmin=connected&bf=ok',
  )
  assert.equal(
    buildGarminBoosterCallbackUrl('https://crewone.co.kr/', 'garmin=error&reason=state_mismatch'),
    'https://crewone.co.kr/me?garmin=error&reason=state_mismatch',
  )
})

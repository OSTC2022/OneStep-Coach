/**
 * lib/garmin/protection.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/garmin-connection-protection.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① 원스텝 가민 해제 시 크루원(crew_garmin_connections) 연결이 살아 있으면
 *     가민 소비자 전역 해제(deregisterGarminUser)를 호출하지 않고 원스텝 행만 삭제한다.
 *  ② 크루원 연결이 없을 때만 기존처럼 전역 해제를 호출한다.
 *  ③ userPermissionsChange 의 이상한/빈 페이로드로는 양쪽 연결이 절대 삭제되지 않는다.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  applyGarminPermissionChange,
  classifyGarminPermissionChange,
  normalizeGarminPermissions,
  runOnestepGarminDisconnect,
  shouldDeregisterGarminConsumer,
} from '../lib/garmin/protection.ts'

const MEMBER_ID = 'member-onestep-1'
const GARMIN_USER_ID = 'c2829b00-a726-4b2b-8d0d-0a227264c888'
const CONNECTION = { member_id: MEMBER_ID, garmin_user_id: GARMIN_USER_ID }

function buildDisconnectDeps({ crewState = 'none', ...overrides } = {}) {
  const calls = {
    checkCrewLink: [],
    deregisterRemote: [],
    deleteOnestepConnection: [],
    crewProtectedEvents: [],
    remoteErrors: [],
  }
  const deps = {
    memberId: MEMBER_ID,
    getOnestepConnection: async (memberId) => (memberId === MEMBER_ID ? CONNECTION : null),
    checkCrewLink: async (garminUserId) => {
      calls.checkCrewLink.push(garminUserId)
      return crewState
    },
    deregisterRemote: async (connection) => {
      calls.deregisterRemote.push(connection)
    },
    deleteOnestepConnection: async (memberId) => {
      calls.deleteOnestepConnection.push(memberId)
    },
    onCrewProtected: (state, garminUserId) => {
      calls.crewProtectedEvents.push({ state, garminUserId })
    },
    onRemoteDeregisterError: (error) => {
      calls.remoteErrors.push(error)
    },
    ...overrides,
  }
  return { deps, calls }
}

// ─────────────────────────────────────────────────────────────
// 1) 원스텝 가민 연동 해제
// ─────────────────────────────────────────────────────────────

test('크루원 연결이 살아 있으면(deregisterGarminUser 미호출) 원스텝 행만 삭제한다', async () => {
  const { deps, calls } = buildDisconnectDeps({ crewState: 'exists' })

  const outcome = await runOnestepGarminDisconnect(deps)

  assert.equal(outcome.ok, true)
  assert.equal(outcome.disconnected, true)
  assert.equal(outcome.remoteDeregistered, false)
  assert.equal(outcome.crewProtected, true)
  assert.deepEqual(calls.checkCrewLink, [GARMIN_USER_ID])
  assert.equal(calls.deregisterRemote.length, 0, '크루원 연결이 있으면 가민 전역 해제를 호출하면 안 된다')
  assert.deepEqual(calls.deleteOnestepConnection, [MEMBER_ID])
  assert.deepEqual(calls.crewProtectedEvents, [{ state: 'exists', garminUserId: GARMIN_USER_ID }])
})

test('크루원 연결이 없으면 기존처럼 가민 전역 해제 후 원스텝 행을 삭제한다', async () => {
  const { deps, calls } = buildDisconnectDeps()

  const outcome = await runOnestepGarminDisconnect(deps)

  assert.equal(outcome.ok, true)
  assert.equal(outcome.remoteDeregistered, true)
  assert.equal(outcome.crewProtected, false)
  assert.deepEqual(calls.checkCrewLink, [GARMIN_USER_ID])
  assert.equal(calls.deregisterRemote.length, 1, '크루원 연결이 없을 때만 전역 해제를 호출한다')
  assert.equal(calls.deregisterRemote[0], CONNECTION)
  assert.equal(calls.deregisterRemote[0].garmin_user_id, GARMIN_USER_ID)
  assert.deepEqual(calls.deleteOnestepConnection, [MEMBER_ID])
})

test('크루원 연결 확인이 실패(unknown)하면 fail-safe 로 전역 해제를 호출하지 않는다', async () => {
  const { deps, calls } = buildDisconnectDeps({ crewState: 'unknown' })

  const outcome = await runOnestepGarminDisconnect(deps)

  assert.equal(outcome.ok, true)
  assert.equal(outcome.remoteDeregistered, false)
  assert.equal(outcome.crewProtected, true)
  assert.equal(calls.deregisterRemote.length, 0)
  assert.deepEqual(calls.deleteOnestepConnection, [MEMBER_ID])
  assert.deepEqual(calls.crewProtectedEvents, [{ state: 'unknown', garminUserId: GARMIN_USER_ID }])
})

test('크루원 연결 확인이 예외를 던져도 unknown 으로 간주해 전역 해제를 막는다', async () => {
  const { deps, calls } = buildDisconnectDeps({
    checkCrewLink: async () => {
      throw new Error('db down')
    },
  })

  const outcome = await runOnestepGarminDisconnect(deps)

  assert.equal(outcome.ok, true)
  assert.equal(outcome.remoteDeregistered, false)
  assert.equal(outcome.crewProtected, true)
  assert.equal(calls.deregisterRemote.length, 0)
  assert.deepEqual(calls.deleteOnestepConnection, [MEMBER_ID])
})

test('원스텝 연결이 없으면 아무것도 하지 않고 해제 완료로 응답한다', async () => {
  const { deps, calls } = buildDisconnectDeps({
    getOnestepConnection: async () => null,
  })

  const outcome = await runOnestepGarminDisconnect(deps)

  assert.equal(outcome.ok, true)
  assert.equal(outcome.disconnected, true)
  assert.equal(outcome.remoteDeregistered, false)
  assert.equal(calls.checkCrewLink.length, 0)
  assert.equal(calls.deregisterRemote.length, 0)
  assert.equal(calls.deleteOnestepConnection.length, 0)
})

test('가민 전역 해제 호출이 실패해도 원스텝 행 삭제는 진행한다', async () => {
  const { deps, calls } = buildDisconnectDeps({
    deregisterRemote: async () => {
      throw new Error('Garmin deregister 500')
    },
  })

  const outcome = await runOnestepGarminDisconnect(deps)

  assert.equal(outcome.ok, true)
  assert.equal(outcome.remoteDeregistered, false)
  assert.equal(calls.remoteErrors.length, 1)
  assert.deepEqual(calls.deleteOnestepConnection, [MEMBER_ID])
})

test('원스텝 행 삭제가 실패하면 오류 결과를 돌려준다', async () => {
  const { deps } = buildDisconnectDeps({
    crewState: 'exists',
    deleteOnestepConnection: async () => {
      throw new Error('delete failed')
    },
  })

  const outcome = await runOnestepGarminDisconnect(deps)

  assert.equal(outcome.ok, false)
  assert.equal(outcome.disconnected, false)
  assert.equal(outcome.error, 'delete failed')
  assert.equal(outcome.crewProtected, true)
})

test('shouldDeregisterGarminConsumer: none 일 때만 true', () => {
  assert.equal(shouldDeregisterGarminConsumer('none'), true)
  assert.equal(shouldDeregisterGarminConsumer('exists'), false)
  assert.equal(shouldDeregisterGarminConsumer('unknown'), false)
})

// ─────────────────────────────────────────────────────────────
// 2) userPermissionsChange 분류
// ─────────────────────────────────────────────────────────────

test('정상 권한 목록은 update 로 분류한다', () => {
  const decision = classifyGarminPermissionChange({
    userId: GARMIN_USER_ID,
    permissions: ['ACTIVITY_EXPORT', 'HEALTH_EXPORT'],
  })
  assert.deepEqual(decision, {
    kind: 'update',
    userId: GARMIN_USER_ID,
    permissions: ['ACTIVITY_EXPORT', 'HEALTH_EXPORT'],
    emptyExplicit: false,
    activityExportRemoved: false,
  })
})

test('ACTIVITY_EXPORT 가 빠진 목록은 activityExportRemoved=true 로 표시한다', () => {
  const decision = classifyGarminPermissionChange({
    userId: GARMIN_USER_ID,
    permissions: ['HEALTH_EXPORT'],
  })
  assert.equal(decision.kind, 'update')
  assert.equal(decision.emptyExplicit, false)
  assert.equal(decision.activityExportRemoved, true)

  const lower = classifyGarminPermissionChange({
    userId: GARMIN_USER_ID,
    permissions: ['activity_export'],
  })
  assert.equal(lower.kind, 'update')
  assert.equal(lower.activityExportRemoved, false)
})

test('명시적 빈 배열(permissions: [])은 emptyExplicit=true', () => {
  const decision = classifyGarminPermissionChange({ userId: GARMIN_USER_ID, permissions: [] })
  assert.equal(decision.kind, 'update')
  assert.equal(decision.emptyExplicit, true)
  assert.deepEqual(decision.permissions, [])
  assert.equal(decision.activityExportRemoved, true)
})

test('문자열 권한은 쉼표/공백으로 나눠 정규화한다', () => {
  assert.deepEqual(normalizeGarminPermissions('ACTIVITY_EXPORT, HEALTH_EXPORT'), [
    'ACTIVITY_EXPORT',
    'HEALTH_EXPORT',
  ])
  assert.deepEqual(normalizeGarminPermissions(' ACTIVITY_EXPORT  HEALTH_EXPORT '), [
    'ACTIVITY_EXPORT',
    'HEALTH_EXPORT',
  ])
  const decision = classifyGarminPermissionChange({
    userId: GARMIN_USER_ID,
    permissions: 'ACTIVITY_EXPORT HEALTH_EXPORT',
  })
  assert.equal(decision.kind, 'update')
  assert.equal(decision.emptyExplicit, false)
  assert.equal(decision.activityExportRemoved, false)
})

test('알 수 없는/비어 있는 페이로드는 모두 ignore 로 분류한다', () => {
  const cases = [
    [{ userId: GARMIN_USER_ID }, 'permissions_missing'],
    [{ userId: GARMIN_USER_ID, permissions: null }, 'permissions_missing'],
    [{ userId: GARMIN_USER_ID, permissions: '' }, 'permissions_invalid'],
    [{ userId: GARMIN_USER_ID, permissions: '   ' }, 'permissions_invalid'],
    [{ userId: GARMIN_USER_ID, permissions: '[]' }, 'permissions_invalid'],
    [{ userId: GARMIN_USER_ID, permissions: '{}' }, 'permissions_invalid'],
    [{ userId: GARMIN_USER_ID, permissions: {} }, 'permissions_invalid'],
    [{ userId: GARMIN_USER_ID, permissions: { ACTIVITY_EXPORT: false } }, 'permissions_invalid'],
    [{ userId: GARMIN_USER_ID, permissions: 0 }, 'permissions_invalid'],
    [{ userId: GARMIN_USER_ID, permissions: ['ACTIVITY_EXPORT', { scope: 'x' }] }, 'permissions_invalid'],
    [{ userId: GARMIN_USER_ID, permissions: ['', '  '] }, 'permissions_invalid'],
    [{ permissions: ['ACTIVITY_EXPORT'] }, 'missing_user_id'],
    [{ userId: '   ', permissions: ['ACTIVITY_EXPORT'] }, 'missing_user_id'],
    [{ userId: null, permissions: [] }, 'missing_user_id'],
  ]
  for (const [item, reason] of cases) {
    const decision = classifyGarminPermissionChange(item)
    assert.equal(decision.kind, 'ignore', `payload ${JSON.stringify(item)}`)
    assert.equal(decision.reason, reason, `payload ${JSON.stringify(item)}`)
  }
  for (const item of [null, undefined, 'x', 42, []]) {
    assert.equal(classifyGarminPermissionChange(item).kind, 'ignore')
  }
})

// ─────────────────────────────────────────────────────────────
// 3) applyGarminPermissionChange — 이상 페이로드/빈 배열로 연결 오탐 삭제 없음
// ─────────────────────────────────────────────────────────────

function buildPermissionHandlers() {
  const calls = { onestep: [], crew: [], warns: [] }
  return {
    calls,
    handlers: {
      updateOnestepPermissions: async (userId, permissions) => {
        calls.onestep.push({ userId, permissions })
      },
      updateCrewPermissions: async (userId, permissions) => {
        calls.crew.push({ userId, permissions })
      },
      warn: (message, detail) => {
        calls.warns.push({ message, detail })
      },
    },
  }
}

test('빈 배열(permissions: [])은 원스텝 권한만 [] 로 갱신하고 크루원 연결·권한은 건드리지 않는다(삭제 없음)', async () => {
  const { calls, handlers } = buildPermissionHandlers()
  const effect = await applyGarminPermissionChange(
    classifyGarminPermissionChange({ userId: GARMIN_USER_ID, permissions: [] }),
    handlers,
  )

  assert.equal(effect, 'updated_onestep_only')
  assert.deepEqual(calls.onestep, [{ userId: GARMIN_USER_ID, permissions: [] }])
  assert.equal(calls.crew.length, 0)
  assert.equal(calls.warns.length, 1)
  assert.match(calls.warns[0].message, /empty permissions/)
  // 적용 함수에는 삭제 핸들러 자체가 없다 (연결을 지울 수 있는 경로가 없다)
  assert.deepEqual(Object.keys(handlers).sort(), ['updateCrewPermissions', 'updateOnestepPermissions', 'warn'])
})

test('알 수 없는 페이로드는 아무것도 쓰지 않는다', async () => {
  for (const item of [
    { userId: GARMIN_USER_ID },
    { userId: GARMIN_USER_ID, permissions: null },
    { userId: GARMIN_USER_ID, permissions: '' },
    { userId: GARMIN_USER_ID, permissions: {} },
    { userId: GARMIN_USER_ID, permissions: [''] },
  ]) {
    const { calls, handlers } = buildPermissionHandlers()
    const effect = await applyGarminPermissionChange(classifyGarminPermissionChange(item), handlers)
    assert.equal(effect, 'ignored', JSON.stringify(item))
    assert.equal(calls.onestep.length, 0, JSON.stringify(item))
    assert.equal(calls.crew.length, 0, JSON.stringify(item))
    assert.equal(calls.warns.length, 1, JSON.stringify(item))
  }

  // userId 가 없으면 조용히 무시
  const silent = buildPermissionHandlers()
  const effect = await applyGarminPermissionChange(
    classifyGarminPermissionChange({ permissions: [] }),
    silent.handlers,
  )
  assert.equal(effect, 'ignored')
  assert.equal(silent.calls.onestep.length, 0)
  assert.equal(silent.calls.crew.length, 0)
  assert.equal(silent.calls.warns.length, 0)
})

test('ACTIVITY_EXPORT 가 빠진 정상 목록은 경고를 남기고 양쪽 권한만 갱신한다', async () => {
  const { calls, handlers } = buildPermissionHandlers()
  const effect = await applyGarminPermissionChange(
    classifyGarminPermissionChange({ userId: GARMIN_USER_ID, permissions: ['HEALTH_EXPORT'] }),
    handlers,
  )

  assert.equal(effect, 'updated_both')
  assert.deepEqual(calls.onestep, [{ userId: GARMIN_USER_ID, permissions: ['HEALTH_EXPORT'] }])
  assert.deepEqual(calls.crew, [{ userId: GARMIN_USER_ID, permissions: ['HEALTH_EXPORT'] }])
  assert.equal(calls.warns.length, 1)
  assert.match(calls.warns[0].message, /ACTIVITY_EXPORT removed/)
})

test('정상 목록은 경고 없이 양쪽 권한을 갱신한다', async () => {
  const { calls, handlers } = buildPermissionHandlers()
  const effect = await applyGarminPermissionChange(
    classifyGarminPermissionChange({
      userId: GARMIN_USER_ID,
      permissions: ['ACTIVITY_EXPORT', 'HEALTH_EXPORT'],
    }),
    handlers,
  )

  assert.equal(effect, 'updated_both')
  assert.deepEqual(calls.onestep, [
    { userId: GARMIN_USER_ID, permissions: ['ACTIVITY_EXPORT', 'HEALTH_EXPORT'] },
  ])
  assert.deepEqual(calls.crew, [
    { userId: GARMIN_USER_ID, permissions: ['ACTIVITY_EXPORT', 'HEALTH_EXPORT'] },
  ])
  assert.equal(calls.warns.length, 0)
})

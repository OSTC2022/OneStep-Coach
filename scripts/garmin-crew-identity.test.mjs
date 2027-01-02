/**
 * 원스텝 전용 가민 연동 → 크루원 자동 팬아웃(동일인 매칭) 단위 테스트
 *   실행: node --test scripts/garmin-crew-identity.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 배경(2026-12-28):
 *   김유나님은 원스텝에만 가민이 연결돼 있었고 크루원(crew_garmin_connections)에는 연동 행이 없어
 *   오늘(12/28) 7.15km 러닝이 원스텝에만 들어오고 크루원에는 팬아웃되지 않았다.
 *   → 원스텝에만 가민 연동된 회원도 크루원 회원과 동일인으로 확인되면 자동 팬아웃한다.
 *
 * 검증 목적
 *  ① 이메일+이름(+전화번호 호환) 일치 / 이름+전화번호 일치만 자동 매칭한다.
 *  ② 이메일 같고 이름 다름 · 전화번호 불일치 · 후보 여러 명 · 미승인 회원은 절대 합치지 않는다.
 *  ③ 웹훅 팬아웃이 새 리졸버(resolveCrewFanoutTargetByGarminUserId)를 실제로 사용한다.
 *  ④ 리졸버는 크루원 직접 연동(crew_garmin_connections)을 먼저 보고, 다른 가민 계정으로 이미
 *     연동된 크루원은 건너뛴다(이중 계정 집계 방지).
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  matchOneStepMemberToCrewMember,
  normalizePhoneDigits,
} from '../lib/garmin/crew-identity.ts'

const here = dirname(fileURLToPath(import.meta.url))
const read = (rel) => readFileSync(resolve(here, '..', rel), 'utf8')

const YUNA_ONE = { id: 'os-yuna', name: '김유나', phone: '010-4108-8036', invite_email: 'myjjelove@naver.com' }
const YUNA_CREW = { id: 'crew-yuna', name: '김유나', email: 'myjjelove@naver.com', phone: '01041088036', join_status: 'approved' }

test('이메일+이름+전화번호가 모두 같으면 email+name 으로 매칭한다', () => {
  const r = matchOneStepMemberToCrewMember({ oneStep: YUNA_ONE, crewMembers: [YUNA_CREW] })
  assert.equal(r.status, 'matched')
  assert.equal(r.crewMemberId, 'crew-yuna')
  assert.equal(r.method, 'email+name')
})

test('이메일이 없어도 이름+전화번호(숫자만)가 같으면 phone+name 으로 매칭한다', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: { ...YUNA_ONE, invite_email: null, phone: '+82 10-4108-8036' },
    crewMembers: [YUNA_CREW],
  })
  assert.equal(r.status, 'matched')
  assert.equal(r.method, 'phone+name')
  assert.equal(normalizePhoneDigits('+82 10-4108-8036'), '01041088036')
})

test('이름의 공백 차이는 같은 이름으로 본다', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: { ...YUNA_ONE, name: '김 유나' },
    crewMembers: [{ ...YUNA_CREW, name: '김유나' }],
  })
  assert.equal(r.status, 'matched')
})

test('한쪽에 전화번호가 없으면 이메일+이름 일치만으로 매칭한다', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: { ...YUNA_ONE, phone: null },
    crewMembers: [{ ...YUNA_CREW, phone: null }],
  })
  assert.equal(r.status, 'matched')
})

test('이메일은 같지만 이름이 다르면 mismatch 로 보류한다', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: YUNA_ONE,
    crewMembers: [{ ...YUNA_CREW, name: '김유리' }],
  })
  assert.equal(r.status, 'mismatch')
})

test('이메일·이름은 같지만 전화번호가 다르면 mismatch 로 보류한다', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: YUNA_ONE,
    crewMembers: [{ ...YUNA_CREW, phone: '010-9999-0000' }],
  })
  assert.equal(r.status, 'mismatch')
})

test('같은 이메일의 크루원 계정이 여러 개면 ambiguous 로 보류한다', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: YUNA_ONE,
    crewMembers: [YUNA_CREW, { ...YUNA_CREW, id: 'crew-yuna-2' }],
  })
  assert.equal(r.status, 'ambiguous')
})

test('이름+전화번호가 같은 크루원이 여러 명이면 ambiguous 로 보류한다', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: { ...YUNA_ONE, invite_email: null },
    crewMembers: [YUNA_CREW, { ...YUNA_CREW, id: 'crew-yuna-2', email: null }],
  })
  assert.equal(r.status, 'ambiguous')
})

test('이름만 같고 전화번호·이메일이 다르면 no_member (합치지 않는다)', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: { ...YUNA_ONE, invite_email: 'other@naver.com', phone: '010-1111-2222' },
    crewMembers: [YUNA_CREW],
  })
  assert.equal(r.status, 'no_member')
})

test('승인되지 않은(pending) 크루원은 매칭 대상에서 제외한다', () => {
  const r = matchOneStepMemberToCrewMember({
    oneStep: YUNA_ONE,
    crewMembers: [{ ...YUNA_CREW, join_status: 'pending' }],
  })
  assert.equal(r.status, 'no_member')
})

test('웹훅 팬아웃은 새 동일인 리졸버를 사용한다 (source wiring)', () => {
  const webhook = read('lib/garmin/webhook.ts')
  const bridge = read('lib/garmin/booster-bridge.ts')

  assert.match(webhook, /resolveCrewFanoutTargetByGarminUserId\(/, 'activityDetails 병합 경로가 동일인 리졸버를 사용해야 한다')
  assert.match(webhook, /applyGarminActivityToCrewBattle\(\{[\s\S]*?oneStepMemberId:/, '활동 팬아웃이 원스텝 회원 id 를 넘겨야 한다')
  assert.match(webhook, /recordCrewFanoutFailure\(/, '팬아웃 실패가 기록돼야 한다')
  assert.match(webhook, /attempt <= 2/, '팬아웃 실패 시 1회 재시도해야 한다')

  assert.match(bridge, /export async function resolveCrewFanoutTargetByGarminUserId/)
  assert.match(bridge, /matchOneStepMemberToCrewMember\(/)
  assert.match(bridge, /crew_garmin_connections[\s\S]*?garmin_user_id/, '크루원 직접 연동을 먼저 본다')
  assert.match(bridge, /linkedGuid !== guid/, '다른 가민 계정으로 이미 연동된 크루원은 건너뛴다')
})

test('무소속 회원(대표 크루 없음)도 가민 러닝을 개인 기록(crew_id NULL)으로 팬아웃한다 (source wiring)', () => {
  const bridge = read('lib/garmin/booster-bridge.ts')
  // 예전: 대표 크루가 없으면 skipped:'no_crew' 로 기록을 버렸다 → 이제 개인 기록으로 적재
  assert.doesNotMatch(bridge, /skipped:\s*'no_crew'/, '무소속 차단 제거')
  assert.match(bridge, /let competitionCrewId: string \| null = member\.crew_id \?\? null/)
  assert.match(bridge, /crew_id:\s*competitionCrewId,/, '무소속은 crew_id NULL 로 적재')
  assert.match(bridge, /const season = competitionCrewId \? await findActiveCrewSeasonForDate/, '무소속은 시즌 점수 계산 없음')
  assert.match(bridge, /const entry = season && competitionCrewId \? await getCrewSeasonEntry/, '무소속은 시즌 entry 없음')
  // 가민 연동 저장 행도 crew_id NULL 허용 (연동 콜백은 crew_members.crew_id 를 그대로 넘긴다)
  assert.match(bridge, /crewId: string \| null/)
  assert.match(bridge, /crew_id: string \| null/)
  const callback = read('app/api/garmin/callback/route.ts')
  assert.match(callback, /crewId: crewMember\.crew_id,/)
  assert.match(callback, /mode: 'booster'|handleBoosterCallback/)
})

/**
 * lib/pwa/affordance-visibility.ts 단위 테스트 (Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/pwa-affordance-visibility.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① /guides·/guides/[slug] 공개 가이드와 /gear·/gear/[slug] 추천 장비 페이지에서 고정 '앱 설치' 버튼
 *     (PwaInstallAffordance)을 숨긴다 — 헤더 우측 CTA와 겹치지 않도록.
 *  ② 대시보드·브랜드 홈의 기존 숨김 동작은 그대로 유지한다.
 *  ③ /apply(우측 하단 고정)·/auth/login(공유 버튼)·기타 공개 페이지는 그대로 노출한다.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { shouldHidePwaInstallAffordance } from '../lib/pwa/affordance-visibility.ts'

test('공개 가이드(/guides, /guides/[slug])에서는 고정 설치 버튼을 숨긴다', () => {
  assert.equal(shouldHidePwaInstallAffordance('/guides'), true)
  assert.equal(shouldHidePwaInstallAffordance('/guides/'), true)
  assert.equal(shouldHidePwaInstallAffordance('/guides/running-injury-prevention-strength'), true)
  assert.equal(shouldHidePwaInstallAffordance('/guides/onestep-training-center-guide'), true)
})

test('추천 러닝 장비(/gear, /gear/[slug])에서도 고정 설치 버튼을 숨긴다', () => {
  assert.equal(shouldHidePwaInstallAffordance('/gear'), true)
  assert.equal(shouldHidePwaInstallAffordance('/gear/'), true)
  assert.equal(shouldHidePwaInstallAffordance('/gear/nike-pegasus-41'), true)
})

test('대시보드·브랜드 홈 숨김 동작은 유지한다', () => {
  assert.equal(shouldHidePwaInstallAffordance('/'), true)
  assert.equal(shouldHidePwaInstallAffordance('/home'), true)
  assert.equal(shouldHidePwaInstallAffordance('/home/anything'), true)
  assert.equal(shouldHidePwaInstallAffordance('/dashboard'), true)
  assert.equal(shouldHidePwaInstallAffordance('/dashboard/coach-day'), true)
})

test('그 밖의 공개 페이지에서는 고정 설치 버튼을 숨기지 않는다', () => {
  for (const pathname of [
    '/apply',
    '/apply/youth',
    '/auth/login',
    '/pace',
    '/privacy',
    '/carb-calculator',
    '/guides-archive',
    '',
  ]) {
    assert.equal(shouldHidePwaInstallAffordance(pathname), false, pathname)
  }
})

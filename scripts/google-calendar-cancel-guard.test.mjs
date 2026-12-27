/**
 * Google 캘린더 취소 역동기화 보호 가드 단위 테스트
 *   실행: node --test scripts/google-calendar-cancel-guard.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 배경(2026-12-27):
 *   반복 수업(이교직)의 회차 강사를 '이 수업만' 장지용으로 바꾸면 앱은 마스터 아래 exception을 만들고
 *   별도 Google 이벤트(수업2)로 push한다. 그 뒤 Google에서 기존 시리즈 회차가 삭제되며 웹훅 역동기화가
 *   돌면, 취소가 마스터의 그 날짜 행 전부(방금 만든 장지용 exception 포함)에 적용되고
 *   이어서 캘린더 정리 로직이 그 cancelled exception을 하드 삭제해 수업이 사라졌다.
 *
 * 검증 목적
 *  ① 취소된 Google 이벤트가 '다른 Google 이벤트'인 행은 취소 대상에서 제외된다.
 *  ② 자기 이벤트가 없거나 취소된 이벤트 자신인 행은 기존처럼 취소된다.
 *  ③ 캘린더 정리(purge)는 Google 이벤트와 엮인 행을 절대 지우지 않는다.
 *  ④ sync-apply / calendar-lessons-range 가 이 가드를 실제로 사용한다.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  canPurgeCancelledException,
  filterOccurrenceRowsForGoogleCancel,
  isRowOwnedByOtherGoogleEvent,
} from '../lib/google-calendar/cancel-guard.ts'

const here = dirname(fileURLToPath(import.meta.url))

const CANCELLED_INSTANCE = 'fj0uun5sb8su9s8afb4ue77374_20261227T070000Z'
const OTHER_EVENT = 'h1jt0pmepki3uknpch61f7qe5c'

test('다른 Google 이벤트로 나간 장지용 exception 행은 마스터 회차 취소에서 보호된다', () => {
  const rows = [
    { id: 'jang-exception', google_event_id: OTHER_EVENT, google_calendar_id: '수업2' },
    { id: 'plain-exception', google_event_id: null, google_calendar_id: null },
    { id: 'same-event', google_event_id: CANCELLED_INSTANCE, google_calendar_id: '수업' },
  ]
  const filtered = filterOccurrenceRowsForGoogleCancel(rows, CANCELLED_INSTANCE)
  assert.deepEqual(
    filtered.map((r) => r.id),
    ['plain-exception', 'same-event'],
  )
})

test('isRowOwnedByOtherGoogleEvent — 자기 이벤트가 없으면 false, 다르면 true', () => {
  assert.equal(isRowOwnedByOtherGoogleEvent({ google_event_id: null }, CANCELLED_INSTANCE), false)
  assert.equal(isRowOwnedByOtherGoogleEvent({ google_event_id: '' }, CANCELLED_INSTANCE), false)
  assert.equal(
    isRowOwnedByOtherGoogleEvent({ google_event_id: OTHER_EVENT }, CANCELLED_INSTANCE),
    true,
  )
  assert.equal(
    isRowOwnedByOtherGoogleEvent({ google_event_id: CANCELLED_INSTANCE }, CANCELLED_INSTANCE),
    false,
  )
  // 취소 이벤트 id를 모르면 다른 이벤트로 간주해 보호한다
  assert.equal(isRowOwnedByOtherGoogleEvent({ google_event_id: OTHER_EVENT }, null), true)
})

test('filterOccurrenceRowsForGoogleCancel — null/undefined 입력은 빈 배열', () => {
  assert.deepEqual(filterOccurrenceRowsForGoogleCancel(null, CANCELLED_INSTANCE), [])
  assert.deepEqual(filterOccurrenceRowsForGoogleCancel(undefined, CANCELLED_INSTANCE), [])
})

test('canPurgeCancelledException — Google 링크·세션 차감이 있으면 purge 금지', () => {
  assert.equal(
    canPurgeCancelledException({
      event_type: 'exception',
      google_recurring_event_id: null,
      google_event_id: null,
      session_deducted: false,
    }),
    true,
  )
  // 다른 캘린더에 따로 등록된 exception (자기 google_event_id 있음) → 보존
  assert.equal(
    canPurgeCancelledException({
      event_type: 'exception',
      google_recurring_event_id: null,
      google_event_id: OTHER_EVENT,
      session_deducted: false,
    }),
    false,
  )
  // Google 반복 예외 (recurring id 있음) → 보존
  assert.equal(
    canPurgeCancelledException({
      event_type: 'exception',
      google_recurring_event_id: 'stbe2mlth62vp2li2ii76om7s0',
      google_event_id: null,
      session_deducted: false,
    }),
    false,
  )
  // 세션 차감된 행 → 보존
  assert.equal(
    canPurgeCancelledException({
      event_type: 'exception',
      google_recurring_event_id: null,
      google_event_id: null,
      session_deducted: true,
    }),
    false,
  )
  // exception 이 아닌 행 → purge 대상 아님
  assert.equal(
    canPurgeCancelledException({
      event_type: 'single',
      google_recurring_event_id: null,
      google_event_id: null,
      session_deducted: false,
    }),
    false,
  )
})

test('sync-apply.ts 가 회차 취소·삭제에서 가드를 사용한다', () => {
  const src = readFileSync(resolve(here, '../lib/google-calendar/sync-apply.ts'), 'utf8')
  assert.match(src, /filterOccurrenceRowsForGoogleCancel\(/)
  assert.match(src, /isRowOwnedByOtherGoogleEvent\(row, event\.id\)/)
  // cancelledOccurrences 계산이 필터된 행을 쓰는지
  assert.match(src, /cancellableOccurrences\.length[\s\S]{0,80}cancelLessonRowsFromGoogle/)
})

test('calendar-lessons-range.ts 의 purge 가 canPurgeCancelledException 을 사용한다', () => {
  const src = readFileSync(resolve(here, '../lib/actions/calendar-lessons-range.ts'), 'utf8')
  assert.match(src, /canPurgeCancelledException\(row\)/)
  assert.doesNotMatch(src, /filter\(\(row\) => !row\.google_recurring_event_id\)/)
})

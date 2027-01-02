/**
 * Google 캘린더 취소 '에코' 가드 단위 테스트
 *   실행: node --test scripts/google-calendar-cancel-echo-guard.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 배경(2027-01-02 257차 동기화):
 *   - 01-02 16:00 유준민(12축구) 반복 회차를 '이 수업만' 장지용으로 바꿔
 *     새 exception(b08570a5…, 다른 onestepLessonId)을 만들고 Google 「수업2」(hpd93sa…)로 push했다.
 *   - 이어서 Google 「수업」의 옛 반복 회차 인스턴스(mrrmldunu…_20270102T070000Z)를 단일 삭제하자
 *     취소 역동기화(웹훅)가 같은 슬롯에 살아 있던 장지용 exception/해당 일자 수업을 되돌리고
 *     결국 01-02 16:00 유준민 회차 자체를 앱에서 지워 버렸다.
 *
 * 검증 목적
 *  ① 같은 (날짜, 시작시각, 회원) 슬롯에 '취소 이벤트 자신이 아닌' 다른 활성 수업이 있으면
 *     그 취소 이벤트는 아무것도 지우지 않는다(슬롯 보호).
 *  ② 취소 이벤트 자신의 행(같은 google_event_id / 같은 onestepLessonId)은 보호 대상이 아니다.
 *  ③ 오래된 onestepLessonId 기준 삭제 이벤트(에코)는 무시된다.
 *  ④ sync-apply / push / deleted-events 가 이 가드들을 실제로 사용한다.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  findActiveSlotSiblingRows,
  isCancelledEventStaleByLessonId,
  isActiveSlotRow,
  normalizeSlotTime,
} from '../lib/google-calendar/cancel-guard.ts'

const here = dirname(fileURLToPath(import.meta.url))

const MASTER_LESSON_ID = '454a5324-d95d-4be5-8de7-fef857dc9eba'
const EXCEPTION_LESSON_ID = 'b08570a5-26ce-493e-a24f-2a03557df0f7'
const CANCELLED_INSTANCE = 'mrrmldunu0p2hativv25thtgv4_20270102T070000Z'
const EXCEPTION_GOOGLE_EVENT = 'hpd93sa17k91skg8m6dgam3i54'

const incidentSlot = {
  lessonDate: '2027-01-02',
  startTime: '16:00',
  memberId: 'member-yoo',
  memberName: '유준민(12축구)',
}

const jangExceptionRow = {
  id: EXCEPTION_LESSON_ID,
  lesson_date: '2027-01-02',
  start_time: '16:00:00',
  member_id: 'member-yoo',
  member_name: '유준민',
  title: null,
  event_type: 'exception',
  event_status: 'confirmed',
  attendance_status: 'present',
  google_event_id: EXCEPTION_GOOGLE_EVENT,
  google_calendar_id: '수업2',
  session_deducted: false,
  sync_origin: 'app',
}

test('사고 재현: 옛 반복 회차 취소 이벤트는 같은 슬롯의 장지용 exception(다른 lessonId)을 보호한다', () => {
  const siblings = findActiveSlotSiblingRows(
    [jangExceptionRow],
    incidentSlot,
    { cancelledEventId: CANCELLED_INSTANCE, cancelledLessonId: MASTER_LESSON_ID },
  )
  assert.deepEqual(
    siblings.map((row) => row.id),
    [EXCEPTION_LESSON_ID],
  )
})

test('취소 이벤트 자신의 행(같은 google_event_id)은 슬롯 보호 대상이 아니다', () => {
  const ownRow = {
    ...jangExceptionRow,
    google_event_id: CANCELLED_INSTANCE,
  }
  const siblings = findActiveSlotSiblingRows(
    [ownRow],
    incidentSlot,
    { cancelledEventId: CANCELLED_INSTANCE, cancelledLessonId: MASTER_LESSON_ID },
  )
  assert.deepEqual(siblings, [])
})

test('취소 이벤트의 onestepLessonId 와 같은 행(그 이벤트가 지울 대상)은 슬롯 보호 대상이 아니다', () => {
  // 예: push 실패로 google_event_id 가 비어 있는 대상 행
  const targetRow = {
    ...jangExceptionRow,
    id: MASTER_LESSON_ID,
    google_event_id: null,
    event_type: 'single',
  }
  const siblings = findActiveSlotSiblingRows(
    [targetRow],
    incidentSlot,
    { cancelledEventId: CANCELLED_INSTANCE, cancelledLessonId: MASTER_LESSON_ID },
  )
  assert.deepEqual(siblings, [])
})

test('이미 취소된 행·반복 마스터 행은 슬롯 보호 대상이 아니다', () => {
  const cancelledRow = { ...jangExceptionRow, event_status: 'cancelled' }
  const attendanceCancelled = { ...jangExceptionRow, attendance_status: 'cancelled' }
  const masterRow = { ...jangExceptionRow, event_type: 'recurring_master' }
  assert.deepEqual(
    findActiveSlotSiblingRows(
      [cancelledRow, attendanceCancelled, masterRow],
      incidentSlot,
      { cancelledEventId: CANCELLED_INSTANCE, cancelledLessonId: MASTER_LESSON_ID },
    ),
    [],
  )
  assert.equal(isActiveSlotRow(cancelledRow), false)
  assert.equal(isActiveSlotRow(attendanceCancelled), false)
  assert.equal(isActiveSlotRow(masterRow), false)
  assert.equal(isActiveSlotRow(jangExceptionRow), true)
})

test('날짜·시각·회원이 다른 수업은 슬롯 보호 대상이 아니다', () => {
  const cases = [
    { ...jangExceptionRow, lesson_date: '2027-01-09' },
    { ...jangExceptionRow, start_time: '14:00:00' },
    { ...jangExceptionRow, member_id: 'member-park', member_name: '박준혁' },
  ]
  for (const row of cases) {
    assert.deepEqual(
      findActiveSlotSiblingRows([row], incidentSlot, {
        cancelledEventId: CANCELLED_INSTANCE,
        cancelledLessonId: MASTER_LESSON_ID,
      }),
      [],
    )
  }
})

test('회원 식별 정보가 전혀 없으면 슬롯 보호를 하지 않는다(다른 회원 오차단 방지)', () => {
  assert.deepEqual(
    findActiveSlotSiblingRows(
      [jangExceptionRow],
      { lessonDate: '2027-01-02', startTime: '16:00' },
      { cancelledEventId: CANCELLED_INSTANCE },
    ),
    [],
  )
})

test('memberId 만 있어도(제목 없음) 슬롯 보호가 동작한다', () => {
  const siblings = findActiveSlotSiblingRows(
    [{ ...jangExceptionRow, member_name: null }],
    { lessonDate: '2027-01-02', startTime: '16:00', memberId: 'member-yoo' },
    { cancelledEventId: CANCELLED_INSTANCE, cancelledLessonId: MASTER_LESSON_ID },
  )
  assert.equal(siblings.length, 1)
})

test('normalizeSlotTime 은 HH:mm:SS 와 HH:mm 을 같은 값으로 본다', () => {
  assert.equal(normalizeSlotTime('16:00:00'), '16:00')
  assert.equal(normalizeSlotTime('16:00'), '16:00')
  assert.equal(normalizeSlotTime(null), '')
})

test('오래된 onestepLessonId 기준 삭제 이벤트(에코)는 무시 대상으로 판별된다', () => {
  const linkedActive = {
    id: 'old-lesson',
    google_event_id: 'new-google-event',
    event_type: 'single',
    event_status: 'confirmed',
    attendance_status: 'present',
  }
  // 이벤트가 가리키는 행이 다른 Google 이벤트로 살아 있음 → 오래된 에코
  assert.equal(
    isCancelledEventStaleByLessonId({
      eventLessonId: 'old-lesson',
      eventId: 'old-google-event',
      matchedOwnRow: false,
      linkedLesson: linkedActive,
    }),
    true,
  )
  // 자기 이벤트로 매칭됐으면 정상 취소
  assert.equal(
    isCancelledEventStaleByLessonId({
      eventLessonId: 'old-lesson',
      eventId: 'new-google-event',
      matchedOwnRow: true,
      linkedLesson: linkedActive,
    }),
    false,
  )
  // 같은 Google 이벤트면 정상 취소 대상
  assert.equal(
    isCancelledEventStaleByLessonId({
      eventLessonId: 'old-lesson',
      eventId: 'new-google-event',
      matchedOwnRow: false,
      linkedLesson: linkedActive,
    }),
    false,
  )
  // 반복 마스터의 확장 인스턴스는 마스터 lessonId 를 물려받으므로 이 규칙으로 막지 않는다
  assert.equal(
    isCancelledEventStaleByLessonId({
      eventLessonId: MASTER_LESSON_ID,
      eventId: CANCELLED_INSTANCE,
      matchedOwnRow: false,
      linkedLesson: {
        id: MASTER_LESSON_ID,
        google_event_id: 'mrrmldunu0p2hativv25thtgv4',
        event_type: 'recurring_master',
        event_status: 'confirmed',
        attendance_status: 'present',
      },
    }),
    false,
  )
  // 이미 취소된 행 / 행 없음 → 에코 아님
  assert.equal(
    isCancelledEventStaleByLessonId({
      eventLessonId: 'old-lesson',
      eventId: 'old-google-event',
      linkedLesson: { ...linkedActive, event_status: 'cancelled' },
    }),
    false,
  )
  assert.equal(
    isCancelledEventStaleByLessonId({
      eventLessonId: 'old-lesson',
      eventId: 'old-google-event',
      linkedLesson: null,
    }),
    false,
  )
})

test('sync-apply.ts 가 취소 처리 전에 슬롯 보호·오래된 lessonId 에코 가드를 사용한다', () => {
  const src = readFileSync(resolve(here, '../lib/google-calendar/sync-apply.ts'), 'utf8')
  assert.match(src, /findActiveSlotSiblingRows\(/)
  assert.match(src, /isCancelledEventStaleByLessonId\(/)
  // 슬롯 보호가 EXDATE/취소(excludeCancelledGoogleOccurrence)보다 먼저 'skipped' 로 빠져야 한다
  const cancelFnStart = src.indexOf('async function applyGoogleEventCancellation(')
  const cancelFn = src.slice(cancelFnStart)
  const guardIndex = cancelFn.indexOf('findActiveSlotSiblingForCancel(')
  const excludeIndex = cancelFn.indexOf('excludeCancelledGoogleOccurrence(')
  assert.ok(guardIndex > 0, 'slot guard must be called inside applyGoogleEventCancellation')
  assert.ok(excludeIndex > guardIndex, 'slot guard must run before excludeCancelledGoogleOccurrence')
  assert.match(
    cancelFn.slice(guardIndex, excludeIndex),
    /return 'skipped'/,
  )
  // 반복 마스터 시리즈 전체 취소는 슬롯 보호 대상에서 제외
  assert.match(cancelFn, /isSeriesCancellation/)
})

test('자체 삭제 Google 이벤트는 에코 무시용 tombstone 으로 기록된다', () => {
  const deletedSrc = readFileSync(
    resolve(here, '../lib/google-calendar/deleted-events.ts'),
    'utf8',
  )
  assert.match(deletedSrc, /export async function recordGoogleSelfDeletedEvents\(/)
  assert.match(deletedSrc, /selfdel:/)

  const pushSrc = readFileSync(resolve(here, '../lib/google-calendar/push.ts'), 'utf8')
  assert.match(pushSrc, /recordGoogleSelfDeletedEvents\(/)
})

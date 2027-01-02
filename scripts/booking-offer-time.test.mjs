/**
 * lib/booking-offer-time.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/booking-offer-time.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① 「추가 시간」 입력칸 스마트 변환 — 1600→16:00, 930→09:30, 16→16:00, 16.30→16:30
 *  ② 기존 HH:MM 형식·한 자리 시(9:30)·숫자만(0930) 호환
 *  ③ 00:00~23:59 범위 밖은 범위 안내, 형식 오류는 형식 안내(빈 값은 빈 값 안내)
 *  ④ tryNormalizeBookingTimeInput — 실패하면 null
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BOOKING_TIME_ERROR_EMPTY,
  BOOKING_TIME_ERROR_FORMAT,
  BOOKING_TIME_ERROR_RANGE,
  normalizeBookingTimeInput,
  tryNormalizeBookingTimeInput,
} from '../lib/booking-offer-time.ts'

test('숫자만: 1600→16:00, 930→09:30, 16→16:00, 9→09:00, 0930→09:30', () => {
  assert.deepEqual(normalizeBookingTimeInput('1600'), { ok: true, time: '16:00' })
  assert.deepEqual(normalizeBookingTimeInput('930'), { ok: true, time: '09:30' })
  assert.deepEqual(normalizeBookingTimeInput('16'), { ok: true, time: '16:00' })
  assert.deepEqual(normalizeBookingTimeInput('9'), { ok: true, time: '09:00' })
  assert.deepEqual(normalizeBookingTimeInput('0930'), { ok: true, time: '09:30' })
  assert.deepEqual(normalizeBookingTimeInput('0000'), { ok: true, time: '00:00' })
  assert.deepEqual(normalizeBookingTimeInput('2359'), { ok: true, time: '23:59' })
  assert.deepEqual(normalizeBookingTimeInput('730'), { ok: true, time: '07:30' })
})

test('구분자: 16.30→16:30, 16:00→16:00, 9:30→09:30, 9.05→09:05', () => {
  assert.deepEqual(normalizeBookingTimeInput('16.30'), { ok: true, time: '16:30' })
  assert.deepEqual(normalizeBookingTimeInput('16:00'), { ok: true, time: '16:00' })
  assert.deepEqual(normalizeBookingTimeInput('9:30'), { ok: true, time: '09:30' })
  assert.deepEqual(normalizeBookingTimeInput('09.05'), { ok: true, time: '09:05' })
  assert.deepEqual(normalizeBookingTimeInput('0:00'), { ok: true, time: '00:00' })
})

test('앞뒤·중간 공백은 무시한다', () => {
  assert.deepEqual(normalizeBookingTimeInput('  1600 '), { ok: true, time: '16:00' })
  assert.deepEqual(normalizeBookingTimeInput('16 30'), { ok: true, time: '16:30' })
  assert.deepEqual(normalizeBookingTimeInput(' 16 : 30 '), { ok: true, time: '16:30' })
})

test('범위 밖(00:00~23:59)은 범위 안내', () => {
  for (const raw of ['24', '25', '2400', '2360', '1690', '9999', '24:00', '23:60', '16.60', '2900']) {
    assert.deepEqual(
      normalizeBookingTimeInput(raw),
      { ok: false, error: BOOKING_TIME_ERROR_RANGE },
      `${raw} 는 범위 오류여야 한다`,
    )
  }
})

test('형식 오류는 형식 안내', () => {
  for (const raw of ['abc', '16:5', '16:000', '12345', '16..30', '-16:00', '16:30:00', '16.3', '16시']) {
    assert.deepEqual(
      normalizeBookingTimeInput(raw),
      { ok: false, error: BOOKING_TIME_ERROR_FORMAT },
      `${raw} 는 형식 오류여야 한다`,
    )
  }
  // 세 자리 숫자는 H+MM 해석 — '163' 은 1시 63분이라 범위 오류
  assert.deepEqual(normalizeBookingTimeInput('163'), { ok: false, error: BOOKING_TIME_ERROR_RANGE })
})

test('빈 값은 빈 값 안내', () => {
  assert.deepEqual(normalizeBookingTimeInput(''), { ok: false, error: BOOKING_TIME_ERROR_EMPTY })
  assert.deepEqual(normalizeBookingTimeInput('   '), { ok: false, error: BOOKING_TIME_ERROR_EMPTY })
})

test('tryNormalizeBookingTimeInput — 성공은 HH:MM, 실패는 null', () => {
  assert.equal(tryNormalizeBookingTimeInput('1600'), '16:00')
  assert.equal(tryNormalizeBookingTimeInput('930'), '09:30')
  assert.equal(tryNormalizeBookingTimeInput('nope'), null)
  assert.equal(tryNormalizeBookingTimeInput(''), null)
  assert.equal(tryNormalizeBookingTimeInput('2500'), null)
})

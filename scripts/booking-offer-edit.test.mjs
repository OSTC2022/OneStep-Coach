/**
 * lib/booking-offer-edit.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/booking-offer-edit.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① 바꾼 선택(추가·삭제·유지)을 기존 슬롯과 비교해 정확한 추가/삭제 계획을 만든다
 *  ② 예약자가 있는 슬롯(booked_count>0 또는 예약 기록 존재)은 삭제를 거부한다
 *  ③ 예약 슬롯은 그대로 두고, 새 (날짜·시간) 추가·미예약 슬롯 삭제는 함께 반영한다
 *  ④ 선택 비우기·최대 개수·형식 오류·시간 정규화("9:00"→"09:00")·정원 승계
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DEFAULT_BOOKING_OFFER_CAPACITY,
  MAX_BOOKING_OFFER_SLOTS,
  formatBookingEditSlotLabel,
  isBookingSlotProtected,
  normalizeBookingEditDate,
  normalizeBookingEditTime,
  planBookingOfferSlotChanges,
} from '../lib/booking-offer-edit.ts'

function slot(id, date, time, extra = {}) {
  return {
    id,
    date,
    time,
    capacity: 4,
    bookedCount: 0,
    reservationCount: 0,
    ...extra,
  }
}

test('바뀐 선택이 없으면 추가·삭제 없이 전부 유지', () => {
  const existing = [
    slot('a', '2026-12-29', '11:00'),
    slot('b', '2026-12-30', '14:00'),
  ]
  const plan = planBookingOfferSlotChanges(existing, [
    { date: '2026-12-30', time: '14:00' },
    { date: '2026-12-29', time: '11:00' },
  ])
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.toInsert, [])
  assert.deepEqual(plan.toDelete, [])
  assert.deepEqual([...plan.keptIds].sort(), ['a', 'b'])
  assert.equal(plan.capacity, 4)
})

test('새 날짜·시간 추가 — 날짜·시간 순으로 정렬', () => {
  const existing = [slot('a', '2026-12-29', '11:00')]
  const plan = planBookingOfferSlotChanges(existing, [
    { date: '2026-12-29', time: '11:00' },
    { date: '2027-01-02', time: '09:00' },
    { date: '2026-12-31', time: '16:00' },
  ])
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.toInsert, [
    { date: '2026-12-31', time: '16:00' },
    { date: '2027-01-02', time: '09:00' },
  ])
  assert.deepEqual(plan.toDelete, [])
  assert.deepEqual(plan.keptIds, ['a'])
})

test('예약 없는 슬롯은 삭제', () => {
  const existing = [
    slot('a', '2026-12-29', '11:00'),
    slot('b', '2026-12-29', '14:00'),
  ]
  const plan = planBookingOfferSlotChanges(existing, [{ date: '2026-12-29', time: '11:00' }])
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.toDelete, ['b'])
  assert.deepEqual(plan.toInsert, [])
  assert.deepEqual(plan.keptIds, ['a'])
})

test('예약자가 있는 슬롯(booked_count>0)을 빼면 거부하고 라벨을 알려 준다', () => {
  const existing = [
    slot('a', '2026-12-29', '11:00', { bookedCount: 2 }),
    slot('b', '2026-12-29', '14:00'),
  ]
  const plan = planBookingOfferSlotChanges(existing, [{ date: '2026-12-29', time: '14:00' }])
  assert.equal(plan.ok, false)
  assert.match(plan.error, /예약자가 있는 시간은 삭제할 수 없습니다/)
  assert.match(plan.error, /12\/29\(화\) 11:00/)
})

test('booked_count 가 0 이어도 예약 기록이 있으면 삭제를 거부한다', () => {
  const existing = [slot('a', '2026-12-29', '11:00', { reservationCount: 1 })]
  const plan = planBookingOfferSlotChanges(existing, [{ date: '2026-12-30', time: '10:00' }])
  assert.equal(plan.ok, false)
  assert.match(plan.error, /삭제할 수 없습니다/)
})

test('예약 슬롯은 유지한 채 새 슬롯 추가 + 미예약 슬롯 삭제', () => {
  const existing = [
    slot('a', '2026-12-29', '11:00', { bookedCount: 1 }),
    slot('b', '2026-12-29', '14:00'),
  ]
  const plan = planBookingOfferSlotChanges(existing, [
    { date: '2026-12-29', time: '11:00' },
    { date: '2026-12-31', time: '10:00' },
  ])
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.keptIds, ['a'])
  assert.deepEqual(plan.toDelete, ['b'])
  assert.deepEqual(plan.toInsert, [{ date: '2026-12-31', time: '10:00' }])
})

test('예약 슬롯이 포함되면 그대로 있고 새 시간만 추가할 수 있다', () => {
  const existing = [slot('a', '2026-12-29', '11:00', { bookedCount: 4 })]
  const plan = planBookingOfferSlotChanges(existing, [
    { date: '2026-12-29', time: '11:00' },
    { date: '2026-12-29', time: '15:00' },
  ])
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.keptIds, ['a'])
  assert.deepEqual(plan.toDelete, [])
  assert.deepEqual(plan.toInsert, [{ date: '2026-12-29', time: '15:00' }])
})

test('선택이 비면 오류', () => {
  const plan = planBookingOfferSlotChanges([slot('a', '2026-12-29', '11:00')], [])
  assert.equal(plan.ok, false)
  assert.match(plan.error, /하나 이상/)
})

test('최대 개수 초과·형식 오류는 거부', () => {
  const tooMany = Array.from({ length: MAX_BOOKING_OFFER_SLOTS + 1 }, (_, i) => ({
    date: '2026-12-29',
    time: `${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`,
  }))
  const over = planBookingOfferSlotChanges([], tooMany)
  assert.equal(over.ok, false)
  assert.match(over.error, /최대 120개/)

  const badDate = planBookingOfferSlotChanges([], [{ date: '2026/12/29', time: '11:00' }])
  assert.equal(badDate.ok, false)
  assert.match(badDate.error, /형식/)

  const badTime = planBookingOfferSlotChanges([], [{ date: '2026-12-29', time: '25:00' }])
  assert.equal(badTime.ok, false)
})

test('중복 선택은 하나로 합치고 시간 표기를 정규화한다', () => {
  const plan = planBookingOfferSlotChanges([], [
    { date: '2026-12-29', time: '9:00' },
    { date: '2026-12-29', time: '09:00' },
  ])
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.toInsert, [{ date: '2026-12-29', time: '09:00' }])
})

test('정원은 기존 슬롯 정원을 승계하고, 기존이 없으면 기본값', () => {
  const fromExisting = planBookingOfferSlotChanges(
    [slot('a', '2026-12-29', '11:00', { capacity: 6 })],
    [{ date: '2026-12-30', time: '10:00' }],
  )
  assert.equal(fromExisting.ok, true)
  assert.equal(fromExisting.capacity, 6)

  const empty = planBookingOfferSlotChanges([], [{ date: '2026-12-30', time: '10:00' }])
  assert.equal(empty.ok, true)
  assert.equal(empty.capacity, DEFAULT_BOOKING_OFFER_CAPACITY)

  const clamped = planBookingOfferSlotChanges([], [{ date: '2026-12-30', time: '10:00' }], {
    fallbackCapacity: 99,
  })
  assert.equal(clamped.ok, true)
  assert.equal(clamped.capacity, 8)
})

test('잠금 판정·정규화·라벨 헬퍼', () => {
  assert.equal(isBookingSlotProtected({ bookedCount: 0, reservationCount: 0 }), false)
  assert.equal(isBookingSlotProtected({ bookedCount: 1 }), true)
  assert.equal(isBookingSlotProtected({ bookedCount: 0, reservationCount: 2 }), true)
  assert.equal(normalizeBookingEditTime('9:05'), '09:05')
  assert.equal(normalizeBookingEditTime('09:5'), null)
  assert.equal(normalizeBookingEditDate(' 2026-12-29 '), '2026-12-29')
  assert.equal(normalizeBookingEditDate('2026-13-40'), null)
  assert.equal(normalizeBookingEditDate('2026-02-30'), null)
  assert.equal(normalizeBookingEditDate('2027-02-28'), '2027-02-28')
  assert.equal(formatBookingEditSlotLabel({ date: '2026-12-29', time: '11:00' }), '12/29(화) 11:00')
})

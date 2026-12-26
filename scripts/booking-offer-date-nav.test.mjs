/**
 * lib/booking-offer-date-nav.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/booking-offer-date-nav.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① 방향키 ±1일(좌우)·±7일(상하) 이동
 *  ② 월/연 경계 자동 전환 — 12/31 → 1/1, 1/1 → 12/31, 윤년 2/29 경계
 *  ③ 오늘 이전(과거) 날짜로는 이동하지 않음
 *  ④ 접힌 상태(선택 날짜 있음)·펼친 달력(선택 날짜 없음) 모두 같은 규칙으로 이동
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BOOKING_DATE_ARROW_DELTA,
  bookingArrowDayDelta,
  bookingDateKeyFromParts,
  bookingMonthOf,
  isSameBookingMonth,
  resolveBookingDateNavigation,
  resolveBookingNavBase,
  shiftBookingDateKey,
} from '../lib/booking-offer-date-nav.ts'

const TODAY = '2026-12-26'
const DEC_2026 = { year: 2026, month: 11 }
const JAN_2027 = { year: 2027, month: 0 }

test('방향키 → 이동 일수: 좌 -1, 우 +1, 위 -7, 아래 +7 / 다른 키는 null', () => {
  assert.equal(bookingArrowDayDelta('ArrowLeft'), -1)
  assert.equal(bookingArrowDayDelta('ArrowRight'), 1)
  assert.equal(bookingArrowDayDelta('ArrowUp'), -7)
  assert.equal(bookingArrowDayDelta('ArrowDown'), 7)
  assert.equal(bookingArrowDayDelta('Enter'), null)
  assert.equal(bookingArrowDayDelta('a'), null)
  assert.equal(bookingArrowDayDelta('toString'), null)
  assert.deepEqual(Object.keys(BOOKING_DATE_ARROW_DELTA).sort(), [
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
  ])
})

test('날짜 키 증감: 월·연 경계와 윤년 경계', () => {
  assert.equal(shiftBookingDateKey('2026-12-29', 1), '2026-12-30')
  assert.equal(shiftBookingDateKey('2026-12-30', 1), '2026-12-31')
  // 12/31 → 다음 달 1/1 (연도까지 넘어감)
  assert.equal(shiftBookingDateKey('2026-12-31', 1), '2027-01-01')
  // 1/1 → 12/31 복귀
  assert.equal(shiftBookingDateKey('2027-01-01', -1), '2026-12-31')
  // 1/1 에서 -7일 = 전년도 12/25
  assert.equal(shiftBookingDateKey('2027-01-01', -7), '2026-12-25')
  // 주 단위 이동이 월 경계를 넘음
  assert.equal(shiftBookingDateKey('2026-12-29', 7), '2027-01-05')
  assert.equal(shiftBookingDateKey('2027-01-05', -7), '2026-12-29')
  // 1/1 에서 -7일 = 전년도 12/25
  assert.equal(shiftBookingDateKey('2027-01-08', -7), '2027-01-01')
  // 윤년(2028) 2/28 → 2/29 → 3/1, 평년(2027) 2/28 → 3/1
  assert.equal(shiftBookingDateKey('2028-02-28', 1), '2028-02-29')
  assert.equal(shiftBookingDateKey('2028-02-29', 1), '2028-03-01')
  assert.equal(shiftBookingDateKey('2028-03-01', -1), '2028-02-29')
  assert.equal(shiftBookingDateKey('2027-02-28', 1), '2027-03-01')
  // 월 말(30일·31일) 경계
  assert.equal(shiftBookingDateKey('2027-01-31', 1), '2027-02-01')
  assert.equal(shiftBookingDateKey('2027-04-30', 1), '2027-05-01')
  // 월 index/일 자동 보정 헬퍼
  assert.equal(bookingDateKeyFromParts(2027, 0, 1), '2027-01-01')
  assert.equal(bookingDateKeyFromParts(2026, 12, 0), '2026-12-31')
  assert.equal(bookingDateKeyFromParts(2026, -1, 1), '2025-12-01')
})

test('날짜 키 → 표시 월(년, 0-11)', () => {
  assert.deepEqual(bookingMonthOf('2026-12-31'), DEC_2026)
  assert.deepEqual(bookingMonthOf('2027-01-01'), JAN_2027)
  assert.equal(isSameBookingMonth(DEC_2026, { year: 2026, month: 11 }), true)
  assert.equal(isSameBookingMonth(DEC_2026, JAN_2027), false)
})

test('접힌 상태: 12/29 → → → 12/31 → → 2027-01-01 (표시 월도 2027.1로 전환)', () => {
  let draftDate = '2026-12-29'
  let viewMonth = DEC_2026

  for (const expected of ['2026-12-30', '2026-12-31']) {
    const nav = resolveBookingDateNavigation('ArrowRight', {
      draftDate,
      today: TODAY,
      viewMonth,
    })
    assert.equal(nav.changed, true)
    assert.equal(nav.date, expected)
    assert.deepEqual(nav.viewMonth, DEC_2026)
    assert.equal(nav.date, expected)
    draftDate = nav.date
  }

  const acrossYear = resolveBookingDateNavigation('ArrowRight', {
    draftDate,
    today: TODAY,
    viewMonth,
  })
  assert.deepEqual(acrossYear, {
    changed: true,
    date: '2027-01-01',
    viewMonth: JAN_2027,
  })

  // 1/1에서 ← → 12/31 복귀 + 표시 월 2026.12 복귀
  const back = resolveBookingDateNavigation('ArrowLeft', {
    draftDate: acrossYear.date,
    today: TODAY,
    viewMonth: acrossYear.viewMonth,
  })
  assert.deepEqual(back, {
    changed: true,
    date: '2026-12-31',
    viewMonth: DEC_2026,
  })
})

test('접힌 상태: ↑/↓ 는 ±7일, 월·연 경계에서 표시 월도 따라감', () => {
  // 2027-01-02 ↑ → 2026-12-26 (오늘과 딱 맞음) + 표시 월 12월 전환
  const up = resolveBookingDateNavigation('ArrowUp', {
    draftDate: '2027-01-02',
    today: TODAY,
    viewMonth: JAN_2027,
  })
  assert.deepEqual(up, { changed: true, date: '2026-12-26', viewMonth: DEC_2026 })

  // 2027-01-08 ↑ → 2027-01-01 (같은 달 안이면 표시 월 유지)
  const upSameMonth = resolveBookingDateNavigation('ArrowUp', {
    draftDate: '2027-01-08',
    today: TODAY,
    viewMonth: JAN_2027,
  })
  assert.deepEqual(upSameMonth, { changed: true, date: '2027-01-01', viewMonth: JAN_2027 })

  // 2027-01-01 ↑ → 2026-12-25 는 오늘(12/26) 이전이라 막힘
  const blockedUp = resolveBookingDateNavigation('ArrowUp', {
    draftDate: '2027-01-01',
    today: TODAY,
    viewMonth: JAN_2027,
  })
  assert.deepEqual(blockedUp, { changed: false, date: '2027-01-01', viewMonth: JAN_2027 })

  const down = resolveBookingDateNavigation('ArrowDown', {
    draftDate: '2026-12-29',
    today: TODAY,
    viewMonth: DEC_2026,
  })
  assert.deepEqual(down, { changed: true, date: '2027-01-05', viewMonth: JAN_2027 })
})

test('오늘 이전(과거) 날짜로는 이동하지 않는다', () => {
  const blocked = resolveBookingDateNavigation('ArrowLeft', {
    draftDate: TODAY,
    today: TODAY,
    viewMonth: DEC_2026,
  })
  assert.deepEqual(blocked, { changed: false, date: TODAY, viewMonth: DEC_2026 })

  const blockedUp = resolveBookingDateNavigation('ArrowUp', {
    draftDate: '2026-12-30',
    today: TODAY,
    viewMonth: DEC_2026,
  })
  assert.equal(blockedUp.changed, false)
  assert.equal(blockedUp.date, '2026-12-30')

  // 오늘에서 →/↓ 는 정상 이동
  assert.equal(
    resolveBookingDateNavigation('ArrowRight', {
      draftDate: TODAY,
      today: TODAY,
      viewMonth: DEC_2026,
    }).date,
    '2026-12-27',
  )
})

test('방향키가 아닌 키는 null', () => {
  assert.equal(
    resolveBookingDateNavigation('Enter', {
      draftDate: '2026-12-29',
      today: TODAY,
      viewMonth: DEC_2026,
    }),
    null,
  )
  assert.equal(
    resolveBookingDateNavigation('Escape', {
      draftDate: '2026-12-29',
      today: TODAY,
      viewMonth: DEC_2026,
    }),
    null,
  )
})

test('펼친 달력(선택 날짜 없음): 오늘이 있는 달이면 오늘부터, 미래 달이면 1일부터', () => {
  assert.equal(
    resolveBookingNavBase({ draftDate: null, today: TODAY, viewMonth: DEC_2026 }),
    TODAY,
  )
  // 2027.1 달을 보고 있으면 그 달 1일에서 시작
  assert.equal(
    resolveBookingNavBase({ draftDate: null, today: TODAY, viewMonth: JAN_2027 }),
    '2027-01-01',
  )

  const right = resolveBookingDateNavigation('ArrowRight', {
    draftDate: null,
    today: TODAY,
    viewMonth: DEC_2026,
  })
  assert.deepEqual(right, { changed: true, date: '2026-12-27', viewMonth: DEC_2026 })

  // 2027.1 펼친 달력에서 ← → 2026-12-31 + 표시 월 12월 전환
  const left = resolveBookingDateNavigation('ArrowLeft', {
    draftDate: null,
    today: TODAY,
    viewMonth: JAN_2027,
  })
  assert.deepEqual(left, { changed: true, date: '2026-12-31', viewMonth: DEC_2026 })

  // 펼친 달력에서 오늘에 ← → 과거라 이동 안 함
  const blocked = resolveBookingDateNavigation('ArrowLeft', {
    draftDate: null,
    today: TODAY,
    viewMonth: DEC_2026,
  })
  assert.deepEqual(blocked, { changed: false, date: TODAY, viewMonth: DEC_2026 })
})

test('펼친 달력: 마지막 선택 날짜가 보는 달 안에 있으면 그 날짜에서 이어 이동', () => {
  // 선택 완료로 펼쳐진 뒤(마지막 선택 12/31) → → 2027-01-01
  const next = resolveBookingDateNavigation('ArrowRight', {
    draftDate: null,
    lastDate: '2026-12-31',
    today: TODAY,
    viewMonth: DEC_2026,
  })
  assert.deepEqual(next, { changed: true, date: '2027-01-01', viewMonth: JAN_2027 })

  // 보는 달을 바꿔서 마지막 선택 날짜가 그 달 밖이면 그 달 1일 기준
  assert.equal(
    resolveBookingNavBase({
      draftDate: null,
      lastDate: '2026-12-31',
      today: TODAY,
      viewMonth: JAN_2027,
    }),
    '2027-01-01',
  )

  // 과거로 지난 마지막 선택 날짜는 기준으로 쓰지 않는다
  assert.equal(
    resolveBookingNavBase({
      draftDate: null,
      lastDate: TODAY,
      today: '2026-12-28',
      viewMonth: DEC_2026,
    }),
    '2026-12-28',
  )

  // 지난 달을 보고 있으면 오늘 기준
  assert.equal(
    resolveBookingNavBase({
      draftDate: null,
      lastDate: '2026-11-20',
      today: TODAY,
      viewMonth: { year: 2026, month: 10 },
    }),
    TODAY,
  )
})

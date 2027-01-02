/**
 * lib/booking-offer-member.ts · lib/booking-offer-copy.ts 단위 테스트
 *   실행: node --test scripts/booking-offer-member.test.mjs
 *
 * 검증 목적
 *  ① 지정 회원 표시 — 이름 · 나이/생년(데이터 있는 값만) · 남은 세션 N회
 *  ② 값이 없으면 그 항목만 빼고, 순서·구분자(' · ')는 그대로
 *  ③ 링크 만료·재요청 짧은 안내문과 복사 문구(첫 줄 링크 그대로)
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  bookingMemberBirthYear,
  formatBookingMemberAge,
  formatBookingMemberHeadline,
  formatBookingMemberMeta,
  formatBookingMemberRemaining,
} from '../lib/booking-offer-member.ts'
import {
  BOOKING_LINK_EXPIRED_NOTICE,
  BOOKING_LINK_EXPIRY_NOTICE,
  buildBookingLinkShareText,
} from '../lib/booking-offer-copy.ts'

test('지정 회원 한 줄 — 이름 · 만 나이 · 남은 세션', () => {
  assert.equal(
    formatBookingMemberHeadline({
      name: '홍길동',
      age: 12,
      birthDate: '2014-05-01',
      remainingSessions: 5,
    }),
    '홍길동 · 만 12세 · 남은 세션 5회',
  )
})

test('나이가 없으면 생년월일 → 출생 연도, 생년도 없으면 나이를 뺀다', () => {
  assert.equal(formatBookingMemberAge({ age: null, birthDate: '2014-05-01' }), '2014년생')
  assert.equal(formatBookingMemberAge({ age: null, birthDate: '2014-05-01', birthYear: 2014 }), '2014년생')
  assert.equal(formatBookingMemberAge({ age: null, birthDate: null }), null)
  assert.equal(bookingMemberBirthYear('2014-05-01'), 2014)
  assert.equal(bookingMemberBirthYear('abc'), null)
  assert.equal(bookingMemberBirthYear(null), null)
})

test('남은 세션 — 값이 있을 때만 표시, 음수는 0으로', () => {
  assert.equal(formatBookingMemberRemaining({ remainingSessions: 0 }), '남은 세션 0회')
  assert.equal(formatBookingMemberRemaining({ remainingSessions: 5 }), '남은 세션 5회')
  assert.equal(formatBookingMemberRemaining({ remainingSessions: -3 }), '남은 세션 0회')
  assert.equal(formatBookingMemberRemaining({ remainingSessions: null }), null)
  assert.equal(formatBookingMemberRemaining({}), null)
})

test('데이터 있는 값만 · 로 잇는다', () => {
  assert.equal(formatBookingMemberMeta({ age: 12, remainingSessions: 5 }), '만 12세 · 남은 세션 5회')
  assert.equal(formatBookingMemberMeta({ age: null, birthYear: 2014, remainingSessions: 2 }), '2014년생 · 남은 세션 2회')
  assert.equal(formatBookingMemberMeta({ age: 12, remainingSessions: null }), '만 12세')
  assert.equal(formatBookingMemberMeta({ age: null, remainingSessions: 5 }), '남은 세션 5회')
  assert.equal(formatBookingMemberMeta({ age: null, remainingSessions: null }), '')
  assert.equal(formatBookingMemberHeadline({ name: '홍길동' }), '홍길동')
  assert.equal(formatBookingMemberHeadline({ name: '  ', age: 12, remainingSessions: 5 }), '만 12세 · 남은 세션 5회')
})

test('만료·재요청 안내문은 짧고, 만료 화면 문구도 있다', () => {
  assert.equal(
    BOOKING_LINK_EXPIRY_NOTICE,
    '예약이 늦어지면 링크가 만료될 수 있어요. 만료된 경우 링크를 다시 요청해 주세요.',
  )
  assert.equal(BOOKING_LINK_EXPIRED_NOTICE, '예약이 늦어져 링크가 만료되었어요. 링크를 다시 요청해 주세요.')
  assert.ok(BOOKING_LINK_EXPIRY_NOTICE.length <= 50)
  assert.ok(BOOKING_LINK_EXPIRED_NOTICE.length <= 40)
})

test('복사 문구 — 첫 줄 링크 그대로 + 둘째 줄 안내문', () => {
  const url = 'https://onesteptc.com/book/abc123'
  assert.equal(
    buildBookingLinkShareText(url),
    `${url}\n${BOOKING_LINK_EXPIRY_NOTICE}`,
  )
  assert.equal(buildBookingLinkShareText(`  ${url}  `).split('\n')[0], url)
  assert.equal(buildBookingLinkShareText('   '), '')
})

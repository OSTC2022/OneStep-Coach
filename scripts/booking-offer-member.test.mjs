/**
 * lib/booking-offer-member.ts · lib/booking-offer-copy.ts 단위 테스트
 *   실행: node --test scripts/booking-offer-member.test.mjs
 *
 * 검증 목적
 *  ① 지정 회원 표시 — 이름 · 나이/생년(데이터 있는 값만) · 남은 세션 N회
 *  ② 값이 없으면 그 항목만 빼고, 순서·구분자(' · ')는 그대로
 *  ③ 링크 만료·재요청 안내문, 링크 복사(순수 URL)·안내문 복사(인사말+빈 줄+URL+안내문), 공개 예약 화면 상단 인사 상수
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
  BOOKING_PAGE_GREETING_DESC,
  BOOKING_PAGE_GREETING_TITLE,
  buildBookingLinkCopyText,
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

test('링크 복사 값 — 예약 링크 주소만 (안내문·줄바꿈 없음)', () => {
  const url = 'https://onesteptc.com/book/abc123'
  assert.equal(buildBookingLinkCopyText(url), url)
  assert.equal(buildBookingLinkCopyText(`  ${url}  `).trim(), url)
  assert.equal(buildBookingLinkCopyText(`  ${url}  `), url)
  assert.equal(buildBookingLinkCopyText('   '), '')
  // 안내문·줄바꿈이 클립보드 값에 섞이지 않는다
  assert.equal(buildBookingLinkCopyText(url).includes(BOOKING_LINK_EXPIRY_NOTICE), false)
  assert.equal(buildBookingLinkCopyText(url).includes('\n'), false)
})

test('안내문 복사 값 — 인사말 + 빈 줄로 독립된 URL (만료 안내 없음)', () => {
  const url = 'https://onesteptc.com/book/abc123'
  assert.equal(
    buildBookingLinkShareText(url),
    [
      '원스텝 수업 예약 링크 안내드립니다.',
      '원하시는 날짜와 시간을 선택해 예약을 진행해 주세요.',
      '',
      url,
    ].join('\n'),
  )
  // URL 줄은 앞뒤가 빈 줄로 완전히 떼어져 있다 — 카톡·문자에서 링크가 깨지지 않는다
  const blocks = buildBookingLinkShareText(url).split('\n\n')
  assert.equal(blocks.length, 2)
  assert.equal(blocks[1], url)
  assert.equal(blocks[1].includes(' '), false)
  // 만료 안내문은 화면 내부 전용 — 안내문 복사 값에 넣지 않는다
  assert.equal(buildBookingLinkShareText(url).includes('※'), false)
  assert.equal(buildBookingLinkShareText(url).includes(BOOKING_LINK_EXPIRY_NOTICE), false)
  assert.equal(buildBookingLinkShareText(`  ${url}  `), buildBookingLinkShareText(url))
  assert.equal(buildBookingLinkShareText('   '), '')
})

test('공개 예약 화면 상단 인사 — 사이트 화면 전용 상수', () => {
  assert.equal(BOOKING_PAGE_GREETING_TITLE, '원스텝 수업 예약 링크 안내드립니다.')
  assert.equal(
    BOOKING_PAGE_GREETING_DESC,
    '원하시는 날짜와 시간을 선택해 예약을 진행해 주세요.',
  )
  const url = 'https://onesteptc.com/book/abc123'
  // 상단 인사는 사이트 화면에만 — 링크 복사(순수 URL)에는 들어가지 않는다
  assert.equal(buildBookingLinkCopyText(url), url)
  assert.equal(buildBookingLinkCopyText(url).includes(BOOKING_PAGE_GREETING_TITLE), false)
  assert.equal(buildBookingLinkCopyText(url).includes(BOOKING_PAGE_GREETING_DESC), false)
})

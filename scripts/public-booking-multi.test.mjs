/**
 * lib/public-booking-multi.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/public-booking-multi.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① 기존 1건 예약(slotId) 하위 호환 + slotIds 중복 제거·개수 제한·형식 검증
 *  ② 날짜·시간 순 정렬, 12/29(화) 표기, 카톡 알림 일시 문자열(1건은 기존과 동일)
 *  ③ 다중 예약: 전부 성공 / 사전 마감 검증 / 중간 선점 실패·레슨 실패 시 롤백(정원·레슨 원복)
 *  (가짜 DB로 정원 선점·복구·레슨 생성/삭제를 실제 서버 액션과 같은 규칙으로 흉내 낸다)
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DUPLICATE_BOOKING_DATE_MESSAGE,
  MAX_BOOKING_SLOTS,
  bookingSlotFullMessage,
  bookingSlotTakenMessage,
  findDuplicateBookingDate,
  findUnavailableBookingSlot,
  formatBookingDateShort,
  formatBookingWhenList,
  reservePublicBookingSlots,
  resolveBookingSlotIds,
  sortBookingSlotsByTime,
  toggleBookingSlotSelection,
} from '../lib/public-booking-multi.ts'

const ID_A = '11111111-1111-4111-8111-111111111111'
const ID_B = '22222222-2222-4222-8222-222222222222'
const ID_C = '33333333-3333-4333-8333-333333333333'

function planSlot(id, date, time, { capacity = 4, bookedCount = 0, status = 'open' } = {}) {
  return { id, date, time, capacity, bookedCount, status }
}

/** 실제 서버 액션과 같은 규칙의 가짜 슬롯 저장소 */
function createFakeBookingDb(slots, options = {}) {
  const store = new Map(slots.map((s) => [s.id, { ...s }]))
  const lessons = new Map()
  const calls = { claim: [], release: [], createLesson: [], deleteLesson: [] }
  let lessonSeq = 0
  let claimCalls = 0

  const deps = {
    async claimSlot({ id, bookedCount, capacity }) {
      calls.claim.push({ id, bookedCount, capacity })
      claimCalls += 1
      if (options.beforeClaim) options.beforeClaim(claimCalls, store)
      const row = store.get(id)
      if (!row) return false
      // .eq('bookedCount', bookedCount).lt('bookedCount', capacity)
      if (row.bookedCount !== bookedCount || row.bookedCount >= capacity) return false
      row.bookedCount = bookedCount + 1
      row.status = row.bookedCount >= capacity ? 'full' : 'open'
      return true
    },
    async releaseSlot({ id, prevBookedCount }) {
      calls.release.push({ id, prevBookedCount })
      const row = store.get(id)
      if (!row) return
      if (row.bookedCount === prevBookedCount + 1) {
        row.bookedCount = prevBookedCount
        row.status = 'open'
      }
    },
    async createLesson({ id, date, time }) {
      calls.createLesson.push({ id, date, time })
      if (options.failLessonOn && options.failLessonOn(id)) return null
      lessonSeq += 1
      const lessonId = `lesson-${lessonSeq}`
      lessons.set(lessonId, { slotId: id, date, time })
      return lessonId
    },
    async deleteLesson(lessonId) {
      calls.deleteLesson.push(lessonId)
      lessons.delete(lessonId)
    },
  }

  return {
    store,
    lessons,
    calls,
    deps,
    snapshot() {
      return [...store.values()]
        .map((s) => `${s.id}:${s.bookedCount}:${s.status}`)
        .sort()
    },
  }
}

test('resolveBookingSlotIds — 기존 1건(slotId) 하위 호환', () => {
  assert.deepEqual(resolveBookingSlotIds(ID_A), { ids: [ID_A] })
  assert.deepEqual(resolveBookingSlotIds(`  ${ID_A}  `), { ids: [ID_A] })
  // slotIds 가 비어 있으면 slotId 로 떨어진다
  assert.deepEqual(resolveBookingSlotIds(ID_A, []), { ids: [ID_A] })
})

test('resolveBookingSlotIds — 여러 건: 중복 제거·공백 정리, slotIds 우선', () => {
  assert.deepEqual(resolveBookingSlotIds(ID_C, [ID_A, ID_B, ID_A, ' ', ID_B]), {
    ids: [ID_A, ID_B],
  })
  assert.deepEqual(resolveBookingSlotIds(undefined, [` ${ID_B} `, ID_C]), {
    ids: [ID_B, ID_C],
  })
})

test('resolveBookingSlotIds — 형식 오류·빈 값·개수 초과 거부', () => {
  assert.deepEqual(resolveBookingSlotIds(''), { error: '날짜와 시간을 선택해 주세요.' })
  assert.deepEqual(resolveBookingSlotIds(undefined, []), { error: '날짜와 시간을 선택해 주세요.' })
  assert.deepEqual(resolveBookingSlotIds('not-a-uuid'), { error: '선택한 시간을 찾을 수 없습니다.' })
  assert.deepEqual(resolveBookingSlotIds(ID_A, [ID_A, 'abc']), {
    error: '선택한 시간을 찾을 수 없습니다.',
  })

  const tooMany = Array.from({ length: MAX_BOOKING_SLOTS + 1 }, (_, i) => {
    const n = String(i + 1).padStart(8, '0')
    return `${n}-0000-4000-8000-000000000000`
  })
  assert.match(resolveBookingSlotIds(undefined, tooMany).error, /최대 10개/)
  // 딱 10개는 허용
  assert.equal(resolveBookingSlotIds(undefined, tooMany.slice(0, MAX_BOOKING_SLOTS)).ids.length, 10)
})

test('sortBookingSlotsByTime — 날짜·시간 순 정렬(원본 유지)', () => {
  const input = [
    planSlot(ID_C, '2026-12-31', '16:00'),
    planSlot(ID_A, '2026-12-29', '14:00'),
    planSlot(ID_B, '2026-12-29', '11:00'),
  ]
  const sorted = sortBookingSlotsByTime(input)
  assert.deepEqual(
    sorted.map((s) => `${s.date} ${s.time}`),
    ['2026-12-29 11:00', '2026-12-29 14:00', '2026-12-31 16:00'],
  )
  // 원본 배열은 그대로
  assert.equal(input[0].id, ID_C)
})

test('formatBookingDateShort — 12/29(화), 연 경계는 1/1(금)', () => {
  assert.equal(formatBookingDateShort('2026-12-29'), '12/29(화)')
  assert.equal(formatBookingDateShort('2026-12-31'), '12/31(목)')
  assert.equal(formatBookingDateShort('2027-01-01'), '1/1(금)')
  assert.equal(formatBookingDateShort('2028-02-29'), '2/29(화)')
  assert.equal(formatBookingDateShort('bad-date'), 'bad-date')
})

test('formatBookingWhenList — 1건은 기존 형식 그대로, 여러 건은 나열·길면 외 N건', () => {
  assert.equal(formatBookingWhenList([]), '')
  assert.equal(
    formatBookingWhenList([{ date: '2026-12-29', time: '11:00' }]),
    '12/29(화) 11:00',
  )
  // 입력 순서와 무관하게 날짜·시간 순
  assert.equal(
    formatBookingWhenList([
      { date: '2026-12-31', time: '16:00' },
      { date: '2026-12-29', time: '11:00' },
      { date: '2026-12-30', time: '14:00' },
    ]),
    '12/29(화) 11:00, 12/30(수) 14:00, 12/31(목) 16:00',
  )

  const many = [
    { date: '2026-12-29', time: '11:00' },
    { date: '2026-12-30', time: '11:00' },
    { date: '2026-12-31', time: '11:00' },
    { date: '2027-01-01', time: '11:00' },
    { date: '2027-01-02', time: '11:00' },
    { date: '2027-01-03', time: '11:00' },
    { date: '2027-01-04', time: '11:00' },
  ]
  const text = formatBookingWhenList(many)
  assert.match(text, /^12\/29\(화\) 11:00, /)
  assert.match(text, /외 \d+건$/)
  assert.ok(text.length <= 80, `too long: ${text.length}`)
})

test('reservePublicBookingSlots — 3건 모두 성공: 날짜·시간 순으로 선점·레슨 등록', async () => {
  const slots = [
    planSlot(ID_C, '2026-12-31', '16:00'),
    planSlot(ID_A, '2026-12-29', '11:00'),
    planSlot(ID_B, '2026-12-30', '14:00', { capacity: 1 }),
  ]
  const db = createFakeBookingDb(slots)
  const result = await reservePublicBookingSlots(slots, db.deps)

  assert.equal(result.ok, true)
  assert.deepEqual(
    result.lessons.map((l) => `${l.date} ${l.time}`),
    ['2026-12-29 11:00', '2026-12-30 14:00', '2026-12-31 16:00'],
  )
  assert.equal(db.lessons.size, 3)
  assert.deepEqual(db.calls.release, [])
  assert.deepEqual(db.calls.deleteLesson, [])
  assert.equal(db.store.get(ID_A).bookedCount, 1)
  assert.equal(db.store.get(ID_B).bookedCount, 1)
  // 정원 1짜리는 바로 full
  assert.equal(db.store.get(ID_B).status, 'full')
  assert.equal(db.store.get(ID_C).bookedCount, 1)
})

test('reservePublicBookingSlots — 1건 예약(기존 요청)도 그대로 동작', async () => {
  const slots = [planSlot(ID_A, '2026-12-29', '11:00')]
  const db = createFakeBookingDb(slots)
  const result = await reservePublicBookingSlots(slots, db.deps)
  assert.equal(result.ok, true)
  assert.equal(result.lessons.length, 1)
  assert.equal(result.lessons[0].date, '2026-12-29')
  assert.equal(db.store.get(ID_A).bookedCount, 1)
})

test('reservePublicBookingSlots — 하나라도 마감이면 아무것도 선점하지 않는다', async () => {
  const slots = [
    planSlot(ID_A, '2026-12-29', '11:00'),
    planSlot(ID_B, '2026-12-30', '14:00', { capacity: 4, bookedCount: 4, status: 'full' }),
    planSlot(ID_C, '2026-12-31', '16:00'),
  ]
  const db = createFakeBookingDb(slots)
  const before = db.snapshot()

  const result = await reservePublicBookingSlots(slots, db.deps)
  assert.equal(result.ok, false)
  assert.equal(result.error, bookingSlotFullMessage(slots[1]))
  assert.match(result.error, /^12\/30\(수\) 14:00 시간은 정원이 마감/)
  assert.equal(db.calls.claim.length, 0)
  assert.equal(db.calls.createLesson.length, 0)
  assert.deepEqual(db.snapshot(), before)
})

test('reservePublicBookingSlots — 중간 슬롯 선점 실패 시 앞선 선점·레슨 모두 롤백', async () => {
  const slots = [
    planSlot(ID_A, '2026-12-29', '11:00'),
    planSlot(ID_B, '2026-12-30', '14:00'),
    planSlot(ID_C, '2026-12-31', '16:00'),
  ]
  const db = createFakeBookingDb(slots, {
    // 2번째 선점 직전에 다른 사람이 먼저 1자리 잡은 상황
    beforeClaim(callIndex, store) {
      if (callIndex === 2) store.get(ID_B).bookedCount = 1
    },
  })
  const before = db.snapshot()

  const result = await reservePublicBookingSlots(slots, db.deps)
  assert.equal(result.ok, false)
  assert.equal(result.error, bookingSlotTakenMessage(slots[1]))
  assert.match(result.error, /^12\/30\(수\) 14:00 시간이 방금 마감/)
  // 1번 슬롯은 선점했다가 되돌리고, 만든 레슨도 삭제
  assert.equal(db.store.get(ID_A).bookedCount, 0)
  assert.equal(db.store.get(ID_B).bookedCount, 1) // 다른 사람 몫은 건드리지 않음
  assert.equal(db.store.get(ID_C).bookedCount, 0)
  assert.equal(db.lessons.size, 0)
  assert.equal(db.calls.deleteLesson.length, 1)
  assert.deepEqual(
    db.calls.release.map((r) => r.id),
    [ID_A],
  )
  assert.equal(result.lessons, undefined)
  // A·C 는 원상 복구, B 는 다른 사람 몫 1만 남음
  assert.deepEqual(db.snapshot(), before.map((s) => (s.startsWith(ID_B) ? `${ID_B}:1:open` : s)))
})

test('reservePublicBookingSlots — 레슨 등록 실패 시 그때까지의 선점·레슨 모두 롤백', async () => {
  const slots = [
    planSlot(ID_A, '2026-12-29', '11:00'),
    planSlot(ID_B, '2026-12-30', '14:00'),
  ]
  const db = createFakeBookingDb(slots, { failLessonOn: (id) => id === ID_B })
  const before = db.snapshot()

  const result = await reservePublicBookingSlots(slots, db.deps)
  assert.equal(result.ok, false)
  assert.equal(result.error, '캘린더 등록에 실패했습니다. 잠시 후 다시 시도해 주세요.')
  assert.deepEqual(db.snapshot(), before)
  assert.equal(db.lessons.size, 0)
  assert.equal(db.store.get(ID_A).bookedCount, 0)
  assert.equal(db.store.get(ID_B).bookedCount, 0)
  assert.equal(db.calls.deleteLesson.length, 1)
  assert.deepEqual(
    db.calls.release.map((r) => r.id).sort(),
    [ID_A, ID_B].sort(),
  )
})

test('findUnavailableBookingSlot — full 상태이거나 정원 도달 슬롯', () => {
  assert.equal(findUnavailableBookingSlot([planSlot(ID_A, '2026-12-29', '11:00')]), null)
  assert.equal(
    findUnavailableBookingSlot([
      planSlot(ID_A, '2026-12-29', '11:00'),
      planSlot(ID_B, '2026-12-30', '14:00', { capacity: 2, bookedCount: 1, status: 'full' }),
    ]).id,
    ID_B,
  )
  assert.equal(
    findUnavailableBookingSlot([
      planSlot(ID_C, '2026-12-31', '16:00', { capacity: 2, bookedCount: 2 }),
    ]).id,
    ID_C,
  )
})

// ── 같은 날짜는 시간 1개 — 선택 토글 · 서버 중복 날짜 거부 ───────────────
const CHOICE_SLOTS = [
  { id: 'a-1100', date: '2026-12-29', time: '11:00' },
  { id: 'a-1400', date: '2026-12-29', time: '14:00' },
  { id: 'a-1600', date: '2026-12-29', time: '16:00' },
  { id: 'b-1100', date: '2026-12-30', time: '11:00' },
  { id: 'b-1400', date: '2026-12-30', time: '14:00' },
  { id: 'c-1000', date: '2026-12-31', time: '10:00' },
]

test('toggleBookingSlotSelection — 같은 날짜의 다른 시간을 누르면 교체된다', () => {
  const first = toggleBookingSlotSelection([], CHOICE_SLOTS, 'a-1100')
  assert.deepEqual(first, ['a-1100'])
  const replaced = toggleBookingSlotSelection(first, CHOICE_SLOTS, 'a-1400')
  assert.deepEqual(replaced, ['a-1400'])
  // 같은 날짜에 2개가 쌓이지 않는다
  assert.equal(replaced.filter((id) => id.startsWith('a-')).length, 1)
})

test('toggleBookingSlotSelection — 이미 선택된 시간을 다시 누르면 해제된다', () => {
  assert.deepEqual(toggleBookingSlotSelection(['a-1100'], CHOICE_SLOTS, 'a-1100'), [])
  assert.deepEqual(
    toggleBookingSlotSelection(['a-1100', 'b-1100'], CHOICE_SLOTS, 'b-1100'),
    ['a-1100'],
  )
})

test('toggleBookingSlotSelection — 다른 날짜끼리는 함께(중복) 선택된다', () => {
  let ids = toggleBookingSlotSelection([], CHOICE_SLOTS, 'a-1100')
  ids = toggleBookingSlotSelection(ids, CHOICE_SLOTS, 'b-1400')
  ids = toggleBookingSlotSelection(ids, CHOICE_SLOTS, 'c-1000')
  assert.deepEqual(ids, ['a-1100', 'b-1400', 'c-1000'])
  // 중간 날짜를 다른 시간으로 바꿔도 다른 날짜 선택은 그대로
  ids = toggleBookingSlotSelection(ids, CHOICE_SLOTS, 'b-1100')
  assert.deepEqual(ids, ['a-1100', 'c-1000', 'b-1100'])
})

test('서버 검증 — 같은 날짜 슬롯이 2건 이상이면 거부하고 안내 문구를 돌려준다', () => {
  assert.equal(DUPLICATE_BOOKING_DATE_MESSAGE, '같은 날짜에는 시간을 1개만 선택할 수 있어요.')
  // 날짜마다 1건 → 통과
  assert.equal(
    findDuplicateBookingDate([
      { date: '2026-12-29', time: '11:00' },
      { date: '2026-12-30', time: '14:00' },
    ]),
    null,
  )
  // 같은 날짜 2건 → 그 날짜를 돌려주고 서버가 이 메시지로 거부한다
  const duplicateDate = findDuplicateBookingDate([
    { date: '2026-12-29', time: '11:00' },
    { date: '2026-12-29', time: '14:00' },
    { date: '2026-12-30', time: '14:00' },
  ])
  assert.equal(duplicateDate, '2026-12-29')
  assert.deepEqual(
    duplicateDate ? { error: DUPLICATE_BOOKING_DATE_MESSAGE } : null,
    { error: '같은 날짜에는 시간을 1개만 선택할 수 있어요.' },
  )
  // timestamp 가 붙어 와도 날짜(YYYY-MM-DD) 기준으로 잡는다
  assert.equal(
    findDuplicateBookingDate([
      { date: '2026-12-29T00:00:00Z', time: '11:00' },
      { date: '2026-12-29', time: '16:00' },
    ]),
    '2026-12-29',
  )
})

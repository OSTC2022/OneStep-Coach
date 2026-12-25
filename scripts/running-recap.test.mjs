/**
 * lib/running-recap/format.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/running-recap.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① 추가 버전(영문 미니멀 · 투명 오버레이)의 영문 월 라벨 / 지난 달 대비 / 파일명
 *  ② duration 문자열("43:37" · "1:27:03" · "43분 37초" · "1시간 27분") → 초 파싱과 TIME/AVG PACE 포맷
 *  ③ 버전 4종 정의 — 1번 클래식 기본 유지 · 3·4번만 투명 · 다운로드 파일명 접미사
 *  ④ 기존 한글 포맷(formatRecapKm/Delta/MonthLabel) 동작 불변
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  RECAP_ACCENTS,
  RECAP_DEFAULT_ACCENT,
  RECAP_DEFAULT_THEME,
  RECAP_DEFAULT_VERSION,
  RECAP_TEXT_THEMES,
  RECAP_VERSIONS,
  formatRecapAvgPace,
  formatRecapDelta,
  formatRecapDeltaEn,
  formatRecapKm,
  formatRecapMonthEn,
  formatRecapMonthLabel,
  formatRecapTotalTime,
  isMonthKey,
  parseRecapDurationSeconds,
  previousRecapMonthKey,
  recapAccentColor,
  recapVersionById,
  recapVersionFileName,
} from '../lib/running-recap/format.ts'

test('영문 월 라벨 — DECEMBER 2026 / DEC 2026', () => {
  assert.deepEqual(formatRecapMonthEn('2026-12'), { upper: 'DECEMBER 2026', short: 'DEC 2026' })
  assert.deepEqual(formatRecapMonthEn('2026-01'), { upper: 'JANUARY 2026', short: 'JAN 2026' })
  assert.deepEqual(formatRecapMonthEn('2027-09'), { upper: 'SEPTEMBER 2027', short: 'SEP 2027' })
  assert.deepEqual(formatRecapMonthEn('bad'), { upper: 'bad', short: 'bad' })
})

test('이전 달 monthKey — 연 경계 포함', () => {
  assert.equal(previousRecapMonthKey('2026-12'), '2026-11')
  assert.equal(previousRecapMonthKey('2026-01'), '2025-12')
  assert.equal(previousRecapMonthKey('2026-03'), '2026-02')
})

test('지난 달 대비 영문 표기', () => {
  assert.equal(formatRecapDeltaEn(12.34), '+12.3 km')
  assert.equal(formatRecapDeltaEn(-4.04), '-4.0 km')
  assert.equal(formatRecapDeltaEn(0), '0.0 km')
})

test('duration 문자열 → 초', () => {
  assert.equal(parseRecapDurationSeconds('43:37'), 43 * 60 + 37)
  assert.equal(parseRecapDurationSeconds('1:27:03'), 3600 + 27 * 60 + 3)
  assert.equal(parseRecapDurationSeconds('43분 37초'), 43 * 60 + 37)
  assert.equal(parseRecapDurationSeconds('1시간 27분'), 3600 + 27 * 60)
  assert.equal(parseRecapDurationSeconds('45분'), 45 * 60)
  assert.equal(parseRecapDurationSeconds(' 1:00:01 '), 3601)
  assert.equal(parseRecapDurationSeconds(''), 0)
  assert.equal(parseRecapDurationSeconds(null), 0)
  assert.equal(parseRecapDurationSeconds('abc'), 0)
  assert.equal(parseRecapDurationSeconds('75:99'), 0)
})

test('TIME 포맷 — 22h 05m · 42m · —', () => {
  // 12월 이교직 9회 + 가민 미매칭 20회 = 79,505초 → 22시간 5분
  assert.equal(formatRecapTotalTime(79505), '22h 05m')
  assert.equal(formatRecapTotalTime(3600), '1h 00m')
  assert.equal(formatRecapTotalTime(2520), '42m')
  assert.equal(formatRecapTotalTime(0), '—')
  assert.equal(formatRecapTotalTime(Number.NaN), '—')
})

test('AVG PACE 포맷 — 5\'00"/km · —', () => {
  assert.equal(formatRecapAvgPace(300), `5'00"/km`)
  assert.equal(formatRecapAvgPace(299.6), `5'00"/km`)
  assert.equal(formatRecapAvgPace(299.4), `4'59"/km`)
  assert.equal(formatRecapAvgPace(null), '—')
  assert.equal(formatRecapAvgPace(0), '—')
})

test('버전 4종 — 1번 클래식 기본 · 3·4번만 투명', () => {
  assert.equal(RECAP_VERSIONS.length, 4)
  assert.deepEqual(
    RECAP_VERSIONS.map((v) => v.id),
    ['classic', 'minimalEn', 'overlayVertical', 'overlayBar'],
  )
  assert.equal(RECAP_DEFAULT_VERSION, 'classic')
  assert.equal(RECAP_DEFAULT_THEME, 'white')
  assert.equal(RECAP_DEFAULT_ACCENT, 'lime')
  assert.deepEqual(
    RECAP_VERSIONS.map((v) => v.transparent),
    [false, false, true, true],
  )
  assert.deepEqual(
    RECAP_VERSIONS.map((v) => v.allowTheme),
    [false, false, true, true],
  )
  assert.deepEqual(
    RECAP_VERSIONS.map((v) => v.allowAccent),
    [false, true, true, true],
  )
  assert.equal(new Set(RECAP_VERSIONS.map((v) => v.fileSuffix)).size, 4)
  assert.equal(recapVersionById('overlayBar').name, '투명 오버레이 (하단 1줄)')
})

test('다운로드 파일명 — 버전별 구분', () => {
  assert.equal(recapVersionFileName('2026-12', 'classic'), 'onestep-recap-2026-12.png')
  assert.equal(recapVersionFileName('2026-12', 'minimalEn'), 'onestep-recap-2026-12-minimal.png')
  assert.equal(recapVersionFileName('2026-12', 'overlayVertical'), 'onestep-recap-2026-12-overlay.png')
  assert.equal(recapVersionFileName('2026-12', 'overlayBar'), 'onestep-recap-2026-12-overlay-bar.png')
})

test('옵션 — 텍스트 테마 2종 · 포인트 컬러 3종(#A3E635/#2563EB/#F97316)', () => {
  assert.deepEqual(RECAP_TEXT_THEMES.map((t) => t.id), ['white', 'black'])
  assert.deepEqual(
    RECAP_ACCENTS.map((a) => a.color),
    ['#A3E635', '#2563EB', '#F97316'],
  )
  assert.equal(recapAccentColor('blue'), '#2563EB')
  assert.equal(recapAccentColor('orange'), '#F97316')
})

test('기존 한글 포맷 동작 불변', () => {
  assert.equal(formatRecapKm(265.02), '265.0')
  assert.equal(formatRecapKm(12.345), '12.3')
  assert.equal(formatRecapDelta(12.34), '+12.3km ▲')
  assert.equal(formatRecapDelta(-2), '-2.0km ▼')
  assert.equal(formatRecapDelta(0), '0.0km')
  assert.equal(formatRecapMonthLabel('2026-12'), '2026년 12월')
  assert.equal(isMonthKey('2026-12'), true)
  assert.equal(isMonthKey('2026-1'), false)
})

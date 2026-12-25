/**
 * lib/garmin/activity-details.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/garmin-activity-details.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① activityDetails.laps 원본(가민 Health API 는 startTimeInSeconds 만 주는 경우가 많음)을
 *     samples[] 로 구간 계산해 크루원 스티커가 읽는 표준 camelCase 랩 배열로 정규화한다.
 *  ② 이미 정규화된 랩(camelCase) · 가민 스타일 랩 필드도 같은 포맷으로 호환된다.
 *  ③ activityDetails 병합은 기존 Summary 필드를 절대 덮어쓰지 않고, 기존 랩(12/22 13.22km)을 보존한다.
 *  ④ Summary 웹훅이 다시 와도 먼저 병합된 laps/activityDetails 를 지우지 않는다.
 *  ⑤ "...-detail" summaryId 에서 원본 summaryId 를 복원해 행 매칭 후보를 만든다.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

import {
  ACTIVITY_DETAILS_LAPS_SOURCE,
  buildActivityDetailsFragment,
  collectWebhookActivityDetails,
  deriveGarminActivityDetailKey,
  extractRoutePointsFromSamples,
  getGarminActivityDetailUserId,
  hasActivityDetailsData,
  mergeActivityDetailsIntoRaw,
  mergeSummaryRawPayload,
  normalizeGarminActivityLaps,
} from '../lib/garmin/activity-details.ts'

const here = dirname(fileURLToPath(import.meta.url))

const T0 = 1797900499

/** 12/22 13.22km 기록과 같은 camelCase 정규화 랩 (부분 발췌) */
const NORMALIZED_LAPS = [
  {
    lapIndex: 1,
    distanceKm: 1.0,
    durationSeconds: 315.971,
    paceSecPerKm: 315.97,
    averageHR: 99,
    maxHR: 108,
    totalCalories: 35,
    trigger: 'distance',
    startTime: '2026-12-22T00:48:19Z',
  },
  {
    lapIndex: 14,
    distanceKm: 0.225,
    durationSeconds: 58.334,
    paceSecPerKm: 259.65,
    averageHR: 145,
    maxHR: 146,
    totalCalories: 13,
    trigger: 'session_end',
    startTime: '2026-12-22T01:49:51Z',
  },
]

test('정규화된 camelCase 랩은 그대로 호환된다', () => {
  const laps = normalizeGarminActivityLaps(NORMALIZED_LAPS)
  assert.equal(laps.length, 2)
  assert.deepEqual(laps[0], NORMALIZED_LAPS[0])
  assert.equal(laps[1].lapIndex, 2) // 순번은 1..n 으로 다시 매긴다
  assert.equal(laps[1].distanceKm, 0.225)
  assert.equal(laps[1].trigger, 'session_end')
  assert.equal(laps[1].averageHR, 145)
})

test('가민 스타일 랩 필드(미터·초·분/km 페이스)를 표준 포맷으로 변환한다', () => {
  const laps = normalizeGarminActivityLaps([
    {
      startTimeInSeconds: T0,
      distanceInMeters: 1000,
      durationInSeconds: 300,
      averagePaceInMinutesPerKilometer: 5,
      averageHeartRateInBeatsPerMinute: 140.4,
      maxHeartRateInBeatsPerMinute: 152,
      totalCalories: 61.6,
      trigger: 'distance',
    },
    {
      startTimeInSeconds: T0 + 300,
      averageSpeedInMetersPerSecond: 3.3333,
      durationInSeconds: 120,
      averageHeartRateInBeatsPerMinute: 20, // 비정상 심박은 버린다
    },
  ])
  assert.equal(laps.length, 2)
  assert.equal(laps[0].distanceKm, 1)
  assert.equal(laps[0].durationSeconds, 300)
  assert.equal(laps[0].paceSecPerKm, 300)
  assert.equal(laps[0].averageHR, 140)
  assert.equal(laps[0].maxHR, 152)
  assert.equal(laps[0].totalCalories, 62)
  assert.equal(laps[0].trigger, 'distance')
  assert.equal(laps[0].startTime, new Date(T0 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z'))
  // 거리 없음 → 속도 × 시간으로 0.4km
  assert.equal(laps[1].distanceKm, 0.4)
  assert.equal(laps[1].paceSecPerKm, 300) // 1000 / 3.3333 = 300.0
  assert.equal(laps[1].averageHR, null)
})

test('startTimeInSeconds 만 있는 가민 laps 는 samples 로 거리·시간·심박을 계산한다', () => {
  const samples = []
  for (let i = 0; i < 600; i += 1) {
    samples.push({
      startTimeInSeconds: T0 + i,
      heartRate: i < 300 ? 120 : 140,
      speedMetersPerSecond: 1000 / 300,
      totalDistanceInMeters: i * (1000 / 300),
      timerDurationInSeconds: i,
      clockDurationInSeconds: i,
    })
  }
  const rawLaps = [{ startTimeInSeconds: T0 }, { startTimeInSeconds: T0 + 300 }]
  const summary = { startTimeInSeconds: T0, durationInSeconds: 600, distanceInMeters: 2000 }

  const laps = normalizeGarminActivityLaps(rawLaps, { samples, summary })
  assert.equal(laps.length, 2)

  assert.equal(laps[0].lapIndex, 1)
  assert.equal(laps[0].distanceKm, 0.997) // 마지막 샘플(i=299) 누적 996.67m
  assert.equal(laps[0].durationSeconds, 299)
  assert.equal(laps[0].paceSecPerKm, 300)
  assert.equal(laps[0].averageHR, 120)
  assert.equal(laps[0].maxHR, 120)
  assert.equal(laps[0].startTime, new Date(T0 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z'))

  assert.equal(laps[1].lapIndex, 2)
  assert.equal(laps[1].distanceKm, 1) // 1996.67m - 996.67m
  assert.equal(laps[1].durationSeconds, 300)
  assert.equal(laps[1].paceSecPerKm, 300)
  assert.equal(laps[1].averageHR, 140)
  assert.equal(laps[1].maxHR, 140)
  assert.equal(laps[1].trigger, null)
  assert.equal(laps[1].totalCalories, null)
})

test('마지막 부분 랩(세션 종료)도 summary 종료 시각까지 계산한다', () => {
  const samples = []
  for (let i = 0; i < 3600; i += 1) {
    samples.push({
      startTimeInSeconds: T0 + i,
      heartRate: 130,
      totalDistanceInMeters: i * (1000 / 300),
      timerDurationInSeconds: i,
    })
  }
  const rawLaps = [{ startTimeInSeconds: T0 }, { startTimeInSeconds: T0 + 3500 }]
  const summary = { startTimeInSeconds: T0, durationInSeconds: 3600 }
  const laps = normalizeGarminActivityLaps(rawLaps, { samples, summary })
  assert.equal(laps.length, 2)
  assert.equal(laps[1].durationSeconds, 100)
  assert.equal(laps[1].distanceKm, 0.333) // i=3500..3599 (100초 × 3.333m/s = 333m)
  assert.equal(laps[1].paceSecPerKm, 300)
})

test('누적 거리가 없으면 속도 적분으로 랩 거리를 구한다', () => {
  const samples = []
  for (let i = 0; i < 600; i += 1) {
    samples.push({
      startTimeInSeconds: T0 + i,
      heartRate: 140,
      speedMetersPerSecond: 4, // 1km 당 250초
      timerDurationInSeconds: i,
    })
  }
  const laps = normalizeGarminActivityLaps(
    [{ startTimeInSeconds: T0 }, { startTimeInSeconds: T0 + 250 }],
    { samples, summary: { startTimeInSeconds: T0, durationInSeconds: 600 } },
  )
  assert.equal(laps.length, 2)
  assert.equal(laps[0].distanceKm, 1) // 4 m/s × 249s = 996m? 샘플 경계 처리에 따라 약 1km
  assert.ok(Math.abs(laps[0].paceSecPerKm - 250) < 2, `pace=${laps[0].paceSecPerKm}`)
})

test('샘플 없이 startTimeInSeconds 만 있으면 가짜 랩을 만들지 않는다', () => {
  const laps = normalizeGarminActivityLaps([{ startTimeInSeconds: T0 }, { startTimeInSeconds: T0 + 300 }])
  assert.deepEqual(laps, [])
})

test('거리·시간 근거가 전혀 없는 항목은 버린다', () => {
  const laps = normalizeGarminActivityLaps([
    { startTimeInSeconds: T0 },
    { distanceInMeters: 0, durationInSeconds: 0 },
    null,
    'bad',
  ])
  assert.deepEqual(laps, [])
})

test('deriveGarminActivityDetailKey — "...-detail" 접미사를 떼고 원본 summaryId·activityId 후보를 만든다', () => {
  const key = deriveGarminActivityDetailKey({
    summaryId: '25468569519-detail',
    activityId: 25468569519,
    userId: 'u-1',
  })
  assert.equal(key.rawSummaryId, '25468569519-detail')
  assert.equal(key.baseSummaryId, '25468569519')
  assert.equal(key.activityId, '25468569519')
  assert.deepEqual(key.candidateSummaryIds, ['25468569519', '25468569519-detail'])

  const plain = deriveGarminActivityDetailKey({ summaryId: '111', activityId: '111' })
  assert.equal(plain.baseSummaryId, '111')
  assert.deepEqual(plain.candidateSummaryIds, ['111'])

  const summaryNested = deriveGarminActivityDetailKey({
    summary: { summaryId: '222-detail', activityId: '222', userId: 'u-2' },
  })
  assert.equal(summaryNested.baseSummaryId, '222')
  assert.equal(getGarminActivityDetailUserId({ summary: { userId: 'u-2' } }), 'u-2')
})

test('buildActivityDetailsFragment — 원본 samples 는 저장하지 않고 개수만 남긴다', () => {
  const samples = Array.from({ length: 5000 }, (_, i) => ({ startTimeInSeconds: T0 + i, heartRate: 130 }))
  const item = {
    userId: 'u-1',
    summaryId: '25468569519-detail',
    activityId: 25468569519,
    summary: { activityType: 'TREADMILL_RUNNING', distanceInMeters: 13224.67, durationInSeconds: 3601 },
    samples,
    laps: [{ startTimeInSeconds: T0 }, { startTimeInSeconds: T0 + 300 }],
  }
  const { key, fragment } = buildActivityDetailsFragment(item, '2026-12-25T07:00:00.000Z')
  assert.equal(key.baseSummaryId, '25468569519')
  assert.equal(fragment.lapsSource, ACTIVITY_DETAILS_LAPS_SOURCE)
  assert.equal(fragment.lapsActivityId, '25468569519')
  assert.equal(fragment.lapsUpdatedAt, '2026-12-25T07:00:00.000Z')
  assert.equal(fragment.activityDetails.summaryId, '25468569519-detail')
  assert.equal(fragment.activityDetails.activityId, '25468569519')
  assert.equal(fragment.activityDetails.samplesCount, 5000)
  assert.equal(fragment.activityDetails.lapsCount, fragment.laps.length)
  assert.equal(fragment.activityDetails.summary.distanceInMeters, 13224.67)
  assert.equal('samples' in fragment.activityDetails, false)
  assert.equal('samples' in fragment, false)
})

test('activityDetails 병합은 기존 Summary 필드를 절대 덮어쓰지 않는다', () => {
  const existing = {
    summaryId: '25468569519',
    activityType: 'TREADMILL_RUNNING',
    distanceInMeters: 13224.67,
    durationInSeconds: 3601,
    averageHeartRateInBeatsPerMinute: 128,
    vO2Max: 58.2,
  }
  const fragment = {
    laps: NORMALIZED_LAPS,
    lapsSource: ACTIVITY_DETAILS_LAPS_SOURCE,
    lapsActivityId: '25468569519',
    lapsUpdatedAt: '2026-12-25T07:00:00.000Z',
    activityDetails: {
      summaryId: '25468569519-detail',
      activityId: '25468569519',
      summary: { activityType: 'TREADMILL_RUNNING', distanceInMeters: 1 },
      lapsCount: 2,
      samplesCount: 3601,
      receivedAt: '2026-12-25T07:00:00.000Z',
    },
  }
  const merged = mergeActivityDetailsIntoRaw(existing, fragment)
  for (const [k, v] of Object.entries(existing)) {
    assert.deepEqual(merged[k], v, `기존 필드 ${k} 보존`)
  }
  assert.equal(merged.laps.length, 2)
  assert.equal(merged.lapsSource, ACTIVITY_DETAILS_LAPS_SOURCE)
  assert.equal(merged.lapsActivityId, '25468569519')
  assert.equal(merged.activityDetails.samplesCount, 3601)
})

test('새 랩이 비어 있으면 기존 laps(12/22 13.22km FIT 랩)를 보존한다', () => {
  const existing = {
    summaryId: '25468569519',
    laps: NORMALIZED_LAPS,
    lapsSource: 'garmin_personal_api_fit',
    lapsActivityId: '25468569519',
  }
  const emptyFragment = {
    laps: [],
    lapsSource: ACTIVITY_DETAILS_LAPS_SOURCE,
    lapsActivityId: null,
    lapsUpdatedAt: '2026-12-25T07:00:00.000Z',
    activityDetails: {
      summaryId: '25468569519-detail',
      activityId: null,
      summary: null,
      lapsCount: 0,
      samplesCount: 0,
      receivedAt: '2026-12-25T07:00:00.000Z',
    },
  }
  const merged = mergeActivityDetailsIntoRaw(existing, emptyFragment)
  assert.equal(merged.laps.length, 2)
  assert.equal(merged.laps[0].distanceKm, 1)
  assert.equal(merged.laps[1].distanceKm, 0.225)
})

test('Summary 웹훅이 다시 와도 먼저 병합된 laps·activityDetails 를 지우지 않는다', () => {
  const existing = {
    summaryId: '25468569519',
    distanceInMeters: 13224.67,
    laps: NORMALIZED_LAPS,
    lapsSource: ACTIVITY_DETAILS_LAPS_SOURCE,
    lapsActivityId: '25468569519',
    lapsUpdatedAt: '2026-12-25T07:00:00.000Z',
    activityDetails: { summaryId: '25468569519-detail', lapsCount: 2, samplesCount: 3601 },
  }
  const nextSummary = {
    summaryId: '25468569519',
    distanceInMeters: 13224.67,
    durationInSeconds: 3601,
    maxHeartRateInBeatsPerMinute: 149,
    averageSpeedInMetersPerSecond: 3.673,
    averageRunCadenceInStepsPerMinute: 167.7,
    vO2Max: null,
  }
  const merged = mergeSummaryRawPayload(existing, nextSummary)
  assert.equal(merged.laps.length, 2)
  assert.equal(merged.lapsSource, ACTIVITY_DETAILS_LAPS_SOURCE)
  assert.equal(merged.activityDetails.summaryId, '25468569519-detail')
  assert.equal(merged.maxHeartRateInBeatsPerMinute, 149)
  assert.equal(merged.vO2Max, null)
})

test('collectWebhookActivityDetails — activityDetails 배열만 뽑는다', () => {
  assert.deepEqual(collectWebhookActivityDetails({}), [])
  assert.deepEqual(collectWebhookActivityDetails({ activities: [{ summaryId: '1' }] }), [])
  const list = collectWebhookActivityDetails({
    activityDetails: [{ userId: 'u', summaryId: '1-detail', laps: [] }, null, 'x'],
  })
  assert.equal(list.length, 1)
  assert.equal(list[0].summaryId, '1-detail')
})

test('요약 수집(collectWebhookActivities)은 activityDetails 배열을 적재 경로에 태우지 않는다', () => {
  const src = readFileSync(resolve(here, '../lib/garmin/activity-parse.ts'), 'utf8')
  const fnBody = src.slice(src.indexOf('export function collectWebhookActivities'))
  const bucketsBlock = fnBody.slice(0, fnBody.indexOf('const list'))
  assert.equal(/body\.activityDetails/.test(bucketsBlock), false)
  assert.equal(/body\.activities/.test(bucketsBlock), true)
  assert.equal(/body\.manuallyUpdatedActivities/.test(bucketsBlock), true)
})

test('extractRoutePointsFromSamples — 유효한 위도·경도 쌍을 순서대로 추출하고 소수점 5자리로 반올림한다', () => {
  const samples = [
    { startTimeInSeconds: T0, latitudeInDegree: 37.1234567, longitudeInDegree: 127.0123456, heartRate: 120 },
    { startTimeInSeconds: T0 + 1 }, // 좌표 없음
    { startTimeInSeconds: T0 + 2, latitudeInDegree: null, longitudeInDegree: 127.02 },
    { startTimeInSeconds: T0 + 3, latitudeInDegree: 91, longitudeInDegree: 127.02 }, // 위도 범위 밖
    { startTimeInSeconds: T0 + 4, latitudeInDegree: 37.2, longitudeInDegree: -181 }, // 경도 범위 밖
    { startTimeInSeconds: T0 + 5, latitudeInDegree: NaN, longitudeInDegree: 127.03 },
    { startTimeInSeconds: T0 + 6, latitudeInDegree: 37.2, longitudeInDegree: Infinity },
    { startTimeInSeconds: T0 + 7, latitudeInDegree: 37.200009, longitudeInDegree: 127.030004 },
    'bad',
    null,
  ]
  const points = extractRoutePointsFromSamples(samples)
  assert.equal(points.length, 2)
  assert.deepEqual(points[0], [37.12346, 127.01235])
  assert.deepEqual(points[1], [37.20001, 127.03])
  // 유효 점 2개 미만 → 저장 안 함 (트레드밀 등)
  assert.deepEqual(extractRoutePointsFromSamples([{ latitudeInDegree: 37.1, longitudeInDegree: 127.1 }]), [])
  assert.deepEqual(extractRoutePointsFromSamples([]), [])
  assert.deepEqual(extractRoutePointsFromSamples([{ heartRate: 120 }]), [])
  assert.deepEqual(extractRoutePointsFromSamples(null), [])
})

test('extractRoutePointsFromSamples — 균등 리샘플(최대 200점), 첫 점과 마지막 점을 보존한다', () => {
  const samples = Array.from({ length: 1000 }, (_, i) => ({
    startTimeInSeconds: T0 + i,
    latitudeInDegree: 37.5 + i * 0.00001,
    longitudeInDegree: 127.0 + i * 0.00001,
  }))
  const points = extractRoutePointsFromSamples(samples)
  assert.equal(points.length, 200)
  assert.deepEqual(points[0], [37.5, 127])
  assert.deepEqual(points[199], [37.50999, 127.00999])
  // 균등 간격 (인덱스 ≈ i * 999 / 199)
  assert.deepEqual(points[100], [37.50502, 127.00502])
  // maxPoints 지정 시 그 개수로 줄인다
  assert.equal(extractRoutePointsFromSamples(samples, 5).length, 5)
  assert.equal(extractRoutePointsFromSamples(samples, 50).length, 50)
  // 200점 이하는 그대로
  assert.equal(extractRoutePointsFromSamples(samples.slice(0, 30)).length, 30)
})

test('buildActivityDetailsFragment — 야외 샘플이면 routePoints·routePointsCount 를 포함, 트레드밀은 없다', () => {
  const outdoorSamples = Array.from({ length: 20 }, (_, i) => ({
    startTimeInSeconds: T0 + i,
    latitudeInDegree: 37.5 + i * 0.0001,
    longitudeInDegree: 127.0 + i * 0.0001,
    heartRate: 130,
  }))
  const outdoor = buildActivityDetailsFragment(
    {
      userId: 'u-1',
      summaryId: '300-detail',
      activityId: '300',
      summary: { activityType: 'RUNNING', distanceInMeters: 5000, durationInSeconds: 1500 },
      samples: outdoorSamples,
      laps: [{ startTimeInSeconds: T0 }],
    },
    '2026-12-25T07:00:00.000Z',
  )
  assert.equal(outdoor.fragment.routePoints.length, 20)
  assert.equal(outdoor.fragment.routePointsCount, 20)
  assert.equal(outdoor.fragment.activityDetails.routePointsCount, 20)
  assert.deepEqual(outdoor.fragment.routePoints[0], [37.5, 127])

  const treadmill = buildActivityDetailsFragment(
    {
      userId: 'u-1',
      summaryId: '301-detail',
      activityId: '301',
      summary: { activityType: 'TREADMILL_RUNNING' },
      samples: Array.from({ length: 10 }, (_, i) => ({ startTimeInSeconds: T0 + i, heartRate: 130 })),
      laps: [{ startTimeInSeconds: T0 }],
    },
    '2026-12-25T07:00:00.000Z',
  )
  assert.equal('routePoints' in treadmill.fragment, false)
  assert.equal(treadmill.fragment.routePointsCount, undefined)
  assert.equal(treadmill.fragment.activityDetails.routePointsCount, 0)
  assert.equal(hasActivityDetailsData({ ...treadmill.fragment, laps: [] }), false)
  assert.equal(hasActivityDetailsData(outdoor.fragment), true)
  assert.equal(hasActivityDetailsData({ ...treadmill.fragment, laps: [] }), false)
})

test('activityDetails 병합은 routePoints 를 저장하고, 새 조각에 좌표가 없으면 기존 코스를 보존한다', () => {
  const existing = {
    summaryId: '300',
    activityType: 'RUNNING',
    distanceInMeters: 5000,
  }
  const fragment = {
    laps: [],
    lapsSource: ACTIVITY_DETAILS_LAPS_SOURCE,
    lapsActivityId: '300',
    lapsUpdatedAt: '2026-12-25T07:00:00.000Z',
    activityDetails: {
      summaryId: '300-detail',
      activityId: '300',
      summary: null,
      lapsCount: 0,
      samplesCount: 20,
      routePointsCount: 3,
      receivedAt: '2026-12-25T07:00:00.000Z',
    },
    routePoints: [
      [37.5, 127],
      [37.501, 127.001],
      [37.502, 127.002],
    ],
    routePointsCount: 3,
  }
  const merged = mergeActivityDetailsIntoRaw(existing, fragment)
  assert.equal(merged.routePoints.length, 3)
  assert.equal(merged.routePointsCount, 3)
  assert.deepEqual(merged.routePoints[2], [37.502, 127.002])
  assert.equal(merged.distanceInMeters, 5000)
  assert.deepEqual(merged.laps, [])

  // 좌표 없는 조각을 다시 병합해도 기존 routePoints 는 유지
  const again = mergeActivityDetailsIntoRaw(merged, { ...fragment, routePoints: undefined, routePointsCount: undefined })
  assert.equal(again.routePoints.length, 3)
  assert.equal(again.routePointsCount, 3)

  // Summary 웹훅이 다시 와도 routePoints·routePointsCount 를 지우지 않는다
  const summaryMerged = mergeSummaryRawPayload(again, {
    summaryId: '300',
    activityType: 'RUNNING',
    distanceInMeters: 5000,
    durationInSeconds: 1500,
  })
  assert.equal(summaryMerged.routePoints.length, 3)
  assert.equal(summaryMerged.routePointsCount, 3)
  assert.equal(summaryMerged.durationInSeconds, 1500)
})

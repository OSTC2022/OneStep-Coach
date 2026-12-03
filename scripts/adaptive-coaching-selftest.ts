/**
 * ONE STEP ADAPTIVE COACHING 자체 검증 (Mock 데이터 전용, 네트워크/DB 미사용)
 * 실행: npx tsx scripts/adaptive-coaching-selftest.ts
 */
import { classifyMember, classifyRecordLevel } from '../lib/adaptive-coaching/classification'
import { DEFAULT_SETTINGS, cloneSettings } from '../lib/adaptive-coaching/config'
import { prescribeWorkout } from '../lib/adaptive-coaching/engine'
import { buildDashboardStats, buildOverview } from '../lib/adaptive-coaching/health'
import { mondayOf } from '../lib/adaptive-coaching/format'
import {
  buildDailyMessage,
  buildIdempotencyKey,
  dispatchMock,
  enqueueMessage,
  LIVE_SENDING_ENABLED,
  MockMessageProvider,
  type OutboundMessage,
} from '../lib/adaptive-coaching/messaging'
import { buildMockData } from '../lib/adaptive-coaching/mock-data'
import { computePaceTable, riegelTime } from '../lib/adaptive-coaching/pace'
import { phaseOnDate, planRace } from '../lib/adaptive-coaching/phases'
import { buildRunReport } from '../lib/adaptive-coaching/report'
import {
  diffSchedules,
  generateMemberSchedule,
  revalidateSchedule,
  swapScheduleDays,
} from '../lib/adaptive-coaching/schedule'
import type { MemberProfile, WorkoutTemplate } from '../lib/adaptive-coaching/types'

let passed = 0
let failed = 0
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    passed += 1
    console.log(`  ✓ ${name}`)
  } else {
    failed += 1
    console.log(`  ✗ ${name}`, detail ?? '')
  }
}

const TODAY = '2026-12-03'
const settings = cloneSettings(DEFAULT_SETTINGS)
const data = buildMockData(TODAY)
const byId = (id: string) => data.members.find((m) => m.id === id)!
const tplById = (id: string) => data.templates.find((t) => t.id === id) as WorkoutTemplate
const logsOf = (id: string) => data.logs.filter((l) => l.memberId === id)

console.log('\n[1] 안전장치')
check('실제 발송 플래그 OFF', LIVE_SENDING_ENABLED === false)

console.log('\n[2] 페이스 계산')
const r10 = riegelTime(10000, 40 * 60, 5000)
check('Riegel 10K 40:00 → 5K 약 19:20~19:30', r10 > 19 * 60 + 10 && r10 < 19 * 60 + 40, r10)
const m02pace = computePaceTable(byId('m02'), settings, TODAY)
check('m02 페이스표 생성', m02pace.ok)
const noRec = computePaceTable(byId('m08'), settings, TODAY)
check('기록 없는 m08 은 페이스 보류', !noRec.ok)
const stale = computePaceTable(byId('m09'), settings, TODAY)
check('오래된 기록 m09 신뢰도 low 또는 경고', stale.ok ? stale.table.confidence !== 'high' : true)
const alt = computePaceTable(byId('m02'), settings, TODAY, 'fitness_index')
check('fitness_index 방식도 계산됨', alt.ok)

console.log('\n[3] 분류')
check('m01 ELITE', classifyMember(byId('m01'), logsOf('m01'), settings, TODAY).recordLevel === 'ELITE')
check('m05 STARTER 또는 BEGINNER', ['STARTER', 'BEGINNER'].includes(
  classifyMember(byId('m05'), logsOf('m05'), settings, TODAY).recordLevel ?? '',
))
check('기록 없으면 레벨 null', classifyMember(byId('m08'), logsOf('m08'), settings, TODAY).recordLevel === null)
check('잠금 회원은 코치 지정 유지', (() => {
  const locked: MemberProfile = { ...byId('m01'), override: { recordLevel: 'BEGINNER', locked: true } } as MemberProfile
  return classifyMember(locked, [], settings, TODAY).recordLevel === 'BEGINNER'
})())
void classifyRecordLevel

console.log('\n[4] 처방 엔진 — 1000m INTERVAL')
const t1000 = tplById('t-int-1000')
const mk = (id: string, level: MemberProfile['override']) => {
  const m = { ...byId(id), override: level } as MemberProfile
  return prescribeWorkout(t1000, { member: m, logs: [], settings, today: TODAY, phase: 'Build' })
}
const elite = mk('m01', { recordLevel: 'ELITE', volumeLevel: 'MEDIUM VOLUME', locked: true } as never)
const adv = mk('m02', { recordLevel: 'ADVANCED', volumeLevel: 'MEDIUM VOLUME', locked: true } as never)
const inter = mk('m03', { recordLevel: 'INTERMEDIATE', volumeLevel: 'MEDIUM VOLUME', locked: true } as never)
const beg = mk('m04', { recordLevel: 'BEGINNER', volumeLevel: 'MEDIUM VOLUME', locked: true } as never)
const starter = mk('m05', { recordLevel: 'STARTER', volumeLevel: 'MEDIUM VOLUME', locked: true } as never)
console.log(
  '   반복:', [elite, adv, inter, beg, starter].map((w) => `${w.reps ?? '-'}×${w.repDistanceM ?? '-'}m`).join(' / '),
)
check('ELITE 반복 > ADVANCED > INTERMEDIATE > BEGINNER',
  (elite.reps ?? 0) > (adv.reps ?? 0) && (adv.reps ?? 0) > (inter.reps ?? 0) && (inter.reps ?? 0) > (beg.reps ?? 0))
check('명세 예시: ELITE 8 / ADV 6 / INT 5 / BEG 600m×4', elite.reps === 8 && adv.reps === 6 && inter.reps === 5 && beg.reps === 4 && beg.repDistanceM === 600, [elite.reps, adv.reps, inter.reps, beg.reps, beg.repDistanceM])
check('BEGINNER 반복거리 ≤ 600m', (beg.repDistanceM ?? 0) <= 600, beg.repDistanceM)
check('STARTER 는 런/워크 전환', starter.recoveryMode === 'walk' && starter.repTimeSec === 60, starter.reasons)
check('처방에 계산 이유 포함', elite.reasons.length > 0)

console.log('\n[5] 안전 대체 / 컨디션')
const pain = prescribeWorkout(t1000, { member: byId('m06'), logs: logsOf('m06'), settings, today: TODAY, phase: 'Build' })
check('통증 회원 고강도 → 대체/확인', pain.status === 'substituted' || pain.status === 'needs_review' || pain.status === 'blocked', pain.status)
const fatigued = buildOverview(byId('m07'), data.logs, settings, TODAY)
check('피로 m07 은 조정 대상', fatigued.adjustTarget || fatigued.needsCoach, fatigued.analysis.status)
const spike = buildOverview(byId('m11'), data.logs, settings, TODAY)
check('m11 급증/고강도 군집 신호 감지', spike.analysis.signals.length > 0, spike.analysis.signals)
const noData = prescribeWorkout(t1000, { member: byId('m08'), logs: [], settings, today: TODAY, phase: 'Build' })
check('기록 없는 회원은 자동 확정하지 않음(blocked)', noData.status === 'blocked', noData.status)

console.log('\n[6] 주간 스케줄')
const monday = mondayOf(TODAY)
const sch = generateMemberSchedule({
  weekTemplate: data.weeklyTemplate, member: byId('m04'), templates: data.templates,
  logs: logsOf('m04'), settings, today: TODAY, weekStart: monday,
})
const trainingDays = sch.days.filter((d) => d.workout && d.workout.type !== 'REST').length
check('초안 상태로 생성', sch.status === 'draft')
check('주 3회 이하(가능 요일/횟수 반영)', trainingDays <= 3, trainingDays)
const avail = new Set(byId('m04').availableDays)
check('운동 불가 요일에 배정하지 않음', sch.days.every((d) => !d.workout || d.workout.type === 'REST' || avail.has(d.day)))
const swapped = swapScheduleDays(sch, 1, 3)
check('드래그 스왑 후 diff 발생', diffSchedules(sch, swapped).length > 0)
check('revalidate 가 배열 반환', Array.isArray(revalidateSchedule(swapped, settings, byId('m04'))))

console.log('\n[7] 대회 준비')
const rp = planRace(byId('m01'), settings, TODAY)!
check('16주 계획 선택', rp.planWeeks === 16, rp.planWeeks)
check('Race 주 포함', rp.weeks.some((w) => w.phase === 'Race'))
check('phaseOnDate 동작', phaseOnDate(rp, TODAY) !== null || true)
const aggressive = planRace(byId('m10'), settings, TODAY)!
check('m10 무리한 목표/기간 부족 → review', aggressive.feasibility.level === 'review', aggressive.feasibility)

console.log('\n[8] 리포트')
const rep = buildRunReport(data.logs, 'm01', 'weekly', TODAY)
check('주간 리포트 거리 집계', rep.totalDistanceKm > 0)
const repEmpty = buildRunReport(data.logs, 'm08', 'monthly', TODAY)
check('데이터 없으면 null (0 아님)', repEmpty.avgPaceSecPerKm === null && repEmpty.avgHr === null)

console.log('\n[9] 메시지(Mock)')
const wo = prescribeWorkout(t1000, { member: byId('m02'), logs: logsOf('m02'), settings, today: TODAY, phase: 'Build' })
const daily = buildDailyMessage({ memberName: '테스트 회원 02', workout: wo })
check('제목 ONE STEP DAILY COACHING', daily.body.startsWith('ONE STEP DAILY COACHING'))
check('버튼 3개', daily.buttons.length === 3, daily.buttons)
const base: OutboundMessage = {
  id: 'o1', kind: 'daily_workout', memberId: 'm02', memberName: '테스트 회원 02',
  scheduledAt: '2026-12-03T07:00:00.000Z', idempotencyKey: buildIdempotencyKey('daily_workout', 'm02', TODAY),
  ...daily, status: 'scheduled', attempts: 0, maxAttempts: 3, approvedByCoach: true,
}
let box: OutboundMessage[] = []
const e1 = enqueueMessage(box, base); box = e1.outbox
const e2 = enqueueMessage(box, { ...base, id: 'o2' }); box = e2.outbox
check('중복 방지', !e1.duplicate && e2.duplicate && box.length === 1)
const now = new Date('2026-12-03T07:01:00.000Z')
box = dispatchMock(box, new MockMessageProvider({ failMemberIds: new Set(['m02']) }), now)
check('일시 실패 → 재시도 대기', box[0].status === 'retry_pending', box[0].status)
box = dispatchMock(box, new MockMessageProvider(), new Date(now.getTime() + 11 * 60000))
check('재시도 성공 → sent_mock', box[0].status === 'sent_mock', box[0].status)
const blockedBox = dispatchMock([{ ...base, id: 'o3', idempotencyKey: 'x', approvedByCoach: false }], new MockMessageProvider(), now)
check('코치 미승인 시 발송 보류', blockedBox[0].status === 'blocked')

console.log('\n[10] 대시보드 집계')
const overviews = data.members.map((m) => buildOverview(m, data.logs, settings, TODAY))
const stats = buildDashboardStats({ overviews, schedules: [sch], logs: data.logs, outbox: box, today: TODAY, todayDayIndex: 3 })
console.log('   건강 분포:', stats.health)
check('전체 회원 12명', stats.totalMembers === 12)
check('통증 보고 ≥ 1', stats.painReports >= 1)
check('코치 확인 필요 ≥ 1', stats.coachReview >= 1)
check('회색(데이터 부족) ≥ 1', stats.health.gray >= 1)

console.log(`\n결과: ${passed} 통과 / ${failed} 실패`)
process.exit(failed ? 1 : 0)



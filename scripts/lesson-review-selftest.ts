/**
 * 레슨 리포트 순수 로직 자체 테스트 (DB·네트워크 없음)
 * 실행: npx tsx scripts/lesson-review-selftest.ts
 */
import { buildDefaultCatalog, mergeCatalog } from '../lib/lesson-review/content'
import { resolveMemberLevel } from '../lib/lesson-review/levels'
import {
  buildLessonReport,
  checklistProgress,
  parseSelfTrainingOverride,
  type BuildReportInput,
} from '../lib/lesson-review/report'
import { buildSelfTraining, type SelfTrainingInput } from '../lib/lesson-review/self-training'
import {
  buildLessonReviewVariables,
  buildNotifyIdempotencyKey,
  isTransientSendError,
  pickRecipientPhone,
  renderLessonReviewPreview,
  resolveSendMode,
} from '../lib/lesson-review/messaging'
import type { FocusKey } from '../lib/lesson-review/types'
import type { MemberLevel } from '../lib/lesson-review/types'

let pass = 0
let fail = 0
function check(name: string, ok: boolean, detail?: string) {
  if (ok) {
    pass += 1
    console.log(`  ✓ ${name}`)
  } else {
    fail += 1
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const catalog = buildDefaultCatalog()
const baseTraining = (over: Partial<SelfTrainingInput> = {}): SelfTrainingInput => ({
  level: 3,
  lessonIntensity: 'medium',
  focusKeys: ['form', 'cadence'] as FocusKey[],
  focusCatalog: catalog.focusPoints,
  daysToNextLesson: 5,
  recentWeeklyKm: 20,
  recentHighIntensityCount: 0,
  restSignal: null,
  hasInjuryHistory: false,
  ...over,
})
const hasHigh = (items: { intensity: string }[]) => items.some((i) => i.intensity === 'high')

console.log('\n[카탈로그]')
check('훈련 유형 10종', Object.keys(catalog.trainingTypes).length === 10)
check('지도 포인트 10종', Object.keys(catalog.focusPoints).length === 10)
const merged = mergeCatalog(catalog, { trainingTypes: [{ key: 'easy_run', purpose: 'DB 목적' }, { key: 'nope', purpose: 'x' }] })
check('DB 행이 기본값을 덮어씀', merged.trainingTypes.easy_run.purpose === 'DB 목적')
check('알 수 없는 키는 무시', !('nope' in merged.trainingTypes))
check('빈 필드는 기본값 유지', merged.trainingTypes.easy_run.label === 'Easy Run')

console.log('\n[수준 판정]')
check('수동 지정 우선', resolveMemberLevel({ manualLevel: 4, gender: 'male', records: [{ distanceEvent: '5km', timeSeconds: 2400 }] }).level === 4)
const fast = resolveMemberLevel({ gender: 'male', records: [{ distanceEvent: '5km', timeSeconds: 900 }] })
check('5K 15분(남) → 선수', fast.level === 5, JSON.stringify(fast))
const slow = resolveMemberLevel({ gender: 'female', records: [{ distanceEvent: '5km', timeSeconds: 2700 }] })
check('5K 45분(여) → 입문', slow.level === 1, JSON.stringify(slow))
check('10km 기록도 5K로 환산', resolveMemberLevel({ gender: 'male', records: [{ distanceEvent: '10km', timeSeconds: 3000 }] }).level != null)
check('성별 없으면 미확인', resolveMemberLevel({ records: [{ distanceEvent: '5km', timeSeconds: 1200 }] }).level === null)
check('기록 없으면 미확인', resolveMemberLevel({ gender: 'male', records: [] }).level === null)
check('1km 단독은 환산 제외', resolveMemberLevel({ gender: 'male', records: [{ distanceEvent: '1km', timeSeconds: 200 }] }).level === null)

console.log('\n[자율 훈련 규칙]')
const normal = buildSelfTraining(baseTraining())
check('중급·여유 → normal 모드', normal.mode === 'normal' && normal.items.length >= 3)
check('항목 ID 유일', new Set(normal.items.map((i) => i.id)).size === normal.items.length)

const unknown = buildSelfTraining(baseTraining({ level: null }))
check('수준 미확인 → 보수적', unknown.mode === 'conservative')
check('보수적: 고강도·중강도 없음', !hasHigh(unknown.items) && !unknown.items.some((i) => i.intensity === 'medium'))

const pain = buildSelfTraining(baseTraining({ restSignal: 'pain' }))
check('통증 → 휴식 모드', pain.mode === 'rest')
check('통증: 달리기 항목 없음', !pain.items.some((i) => /Easy Run|조깅 반복|드릴/.test(i.label)))
check('통증: 지도자 상담 안내 포함', pain.items.some((i) => i.label.includes('지도자 상담')))
check('피로 → 휴식 모드', buildSelfTraining(baseTraining({ restSignal: 'tired' })).mode === 'rest')

for (const level of [1, 2, 3, 4, 5] as MemberLevel[]) {
  const plan = buildSelfTraining(baseTraining({ level, lessonIntensity: 'high', daysToNextLesson: 7, recentWeeklyKm: 80 }))
  check(`고강도 레슨 직후(LEVEL ${level}): 추가 고강도 없음`, !hasHigh(plan.items))
}
const afterHighNear = buildSelfTraining(baseTraining({ lessonIntensity: 'high', daysToNextLesson: 2 }))
check('고강도 직후 + 다음 레슨 임박 → 회복만', afterHighNear.items.every((i) => i.intensity === 'low'))
const nextDay = buildSelfTraining(baseTraining({ daysToNextLesson: 1 }))
check('다음 레슨 내일 → 회복 위주', nextDay.items.every((i) => i.intensity === 'low') && nextDay.items.length <= 2)
const elitePlan = buildSelfTraining(baseTraining({ level: 5, lessonIntensity: 'low', daysToNextLesson: 7, recentWeeklyKm: 70 }))
check('선수·저강도·여유 → 선택 고강도 가능', hasHigh(elitePlan.items) && elitePlan.items.filter((i) => i.intensity === 'high').every((i) => i.optional))
const eliteLowVolume = buildSelfTraining(baseTraining({ level: 5, lessonIntensity: 'low', daysToNextLesson: 7, recentWeeklyKm: 10 }))
check('최근 훈련량 부족 → 고강도 없음', !hasHigh(eliteLowVolume.items))
const manyHigh = buildSelfTraining(baseTraining({ level: 4, recentHighIntensityCount: 3, daysToNextLesson: 7 }))
check('최근 고강도 많음 → 품질 훈련 제외', !manyHigh.items.some((i) => i.id.startsWith('qual') || i.id.startsWith('high')))
const l1 = buildSelfTraining(baseTraining({ level: 1, daysToNextLesson: 7, recentWeeklyKm: 2 }))
check('입문·저훈련량 → 시간 축소', (l1.items[0].durationMin ?? 99) <= 15, String(l1.items[0].durationMin))
check('드릴은 지도 포인트에서 선택', normal.items.some((i) => i.id === 'drill-form'))
check('다음 레슨 미확인 노트', buildSelfTraining(baseTraining({ daysToNextLesson: null })).notes.some((n) => n.includes('예약')))

console.log('\n[리포트 생성]')
const reportInput: BuildReportInput = {
  catalog,
  lessonDate: '2026-12-03',
  startTime: '19:00',
  trainingType: 'interval_run',
  intensity: 'high',
  focusKeys: ['pace_control', 'breathing'],
  actualContent: '400m x 6 / 휴식 90초',
  coachComment: '후반 자세가 좋았습니다.',
  selfTrainingOverride: '',
  level: 3,
  nextLessonDate: '2026-12-08',
  recentWeeklyKm: 25,
  recentHighIntensityCount: 0,
  restSignal: null,
  hasInjuryHistory: false,
}
const report = buildLessonReport(reportInput)
check('훈련 유형 라벨', report.trainingType.label === 'Interval Run')
check('오늘 진행 훈련 = 지도자 입력 우선', report.todaySummary === '400m x 6 / 휴식 90초')
check('입력 없으면 기본 설명 사용', buildLessonReport({ ...reportInput, actualContent: '' }).todaySummary === catalog.trainingTypes.interval_run.description)
check('핵심 지도 내용 2개', report.focus.length === 2)
check('혼자 연습 주의사항 포함(유형+포인트)', report.soloCautions.length >= 4)
check('강도 라벨', report.intensityLabel === '높음')
check('코멘트 반영', report.coachComment === '후반 자세가 좋았습니다.')
check('다음 레슨 일자 반영', report.nextLessonDate === '2026-12-08')
check('고강도 레슨 → 회복 가이드 우선', report.recovery.title.includes('회복 우선'))
check('자율 훈련에 고강도 없음', !hasHigh(report.selfTraining.items))
const custom = buildLessonReport({ ...reportInput, selfTrainingOverride: '1. 걷기 20분\n2. 스트레칭 10분' })
check('자율 훈련 직접 수정', custom.selfTraining.mode === 'custom' && custom.selfTraining.items.length === 2)
check('직접 수정 + 통증 → 휴식 안내 노트 우선', buildLessonReport({ ...reportInput, selfTrainingOverride: '걷기', restSignal: 'pain' }).selfTraining.notes[0].includes('통증'))
check('번호/기호 제거', parseSelfTrainingOverride('- 가\n* 나\n3) 다').map((i) => i.label).join(',') === '가,나,다')
check('JSON 직렬화 가능', JSON.parse(JSON.stringify(report)).trainingType.key === 'interval_run')

console.log('\n[체크리스트 진행률]')
const items = normal.items
const required = items.filter((i) => !i.optional)
const none = checklistProgress(items, {})
check('시작 0%', none.percent === 0 && !none.requiredDone)
const all = checklistProgress(items, Object.fromEntries(required.map((i) => [i.id, true])))
check('필수 모두 체크 → 100%', all.percent === 100 && all.requiredDone)

console.log('\n[알림톡 메시지·발송 모드]')
const msgInput = { memberName: '테스트회원', lessonDate: '2026-12-03', trainingLabel: 'Interval Run', reportId: 'abc-123' }
const vars = buildLessonReviewVariables(msgInput)
check('변수 4개', Object.keys(vars).length === 4 && vars['#{리포트ID}'] === 'abc-123')
const preview = renderLessonReviewPreview(msgInput)
check('미리보기에 변수 치환', preview.includes('테스트회원님') && preview.includes('Interval Run') && !preview.includes('#{'))
check('멱등 키 고정', buildNotifyIdempotencyKey('x') === buildNotifyIdempotencyKey('x'))
check('플래그 OFF → 모의', resolveSendMode({ liveFlag: false, templateId: 'KA01' }).mode === 'mock')
check('템플릿 없음 → 모의', resolveSendMode({ liveFlag: true, templateId: '' }).mode === 'mock')
check('플래그+템플릿 → 실제', resolveSendMode({ liveFlag: true, templateId: 'KA01TP' }).mode === 'live')
check('네트워크 오류는 재시도 대상', isTransientSendError('카카오톡 발송 중 네트워크 오류가 발생했습니다.'))
check('템플릿 미승인은 재시도 안 함', !isTransientSendError('알림톡 템플릿이 아직 검수 중입니다.'))
check('성인 → 본인 번호', pickRecipientPhone({ age: 30, phone: '010-1111-2222', parentPhone: '010-3333-4444' }) === '01011112222')
check('미성년 → 보호자 번호 우선', pickRecipientPhone({ age: 12, phone: '010-1111-2222', parentPhone: '010-3333-4444' }) === '01033334444')
check('번호 없음 → null', pickRecipientPhone({ age: 30, phone: '', parentPhone: '12' }) === null)

console.log(`\n결과: ${pass} 통과 / ${fail} 실패\n`)
process.exit(fail === 0 ? 0 : 1)


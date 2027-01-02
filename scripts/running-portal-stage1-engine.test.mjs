/**
 * 원스텝 러닝포털 1단계 — 크루원 훈련 엔진 이식 + 스텝 카드 + 러닝포털 이번 주 미리보기 단위 테스트
 *   실행: node --test scripts/running-portal-stage1-engine.test.mjs   (OneStep-Coach 폴더에서)
 *
 *  · 4종목(5K·10K·하프·풀) × 3레벨(입문·기록형·스페셜) 스페셜리스트 엔진 — 목표 VDOT 로 등급 자동 판정
 *  · 5단계 실행 풀이(1️⃣~5️⃣) 스텝 카드 파서 — 색상 톤 · 페이스 미니 칩(1km·400m·1회) · 📖 용어 설명 박스
 *  · 1km당 · 400m(1바퀴) 동시 페이스 + 1회 시간 · 쉬운 용어 설명(20종)
 *  · 부상/경력/단기 가드 · 강도 4단계(안정·표준·강화·집중)
 *  · 기존 training-planner 무회귀(검증 오류 한국어 · CSV · 내보내기) · 코치 UI/러닝포털 미리보기 연결
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const base = path.join(root, specifier.slice(2))
      for (const ext of ['', '.ts', '.tsx', '/index.ts']) {
        if (existsSync(base + ext)) return { url: pathToFileURL(base + ext).href, shortCircuit: true }
      }
    }
    return nextResolve(specifier, context)
  },
})

const planner = await import('../lib/training-planner.ts')
const patterns = await import('../lib/training-planner-patterns.ts')
const steps = await import('../lib/training-session-steps.ts')
const intensityLabels = await import('../lib/planner-intensity-labels.ts')
const safetyLabels = await import('../lib/planner-safety-labels.ts')
const preview = await import('../lib/running-portal-training-preview.ts')
const exporter = await import('../lib/training-planner-export.ts')

const baseInput = {
  athleteName: '단위테스트',
  goalDistance: 'full',
  goalSeconds: 3 * 3600 + 30 * 60,
  currentDistance: null,
  currentSeconds: null,
  weeklyKm: null,
  daysPerWeek: 5,
  pointDays: ['목', '일'],
  gender: 'male',
  heightCm: 175,
  weightKg: 70,
  strengthLevel: 3,
  muscleCondition: 'good',
  age: 39,
  bodyFatPct: null,
  maxHr: null,
  duration: '4m',
  startDate: '2026-12-28', // 월요일
}

/* ------------------------------------------------------------------ */
/*  1. 4종목 × 3레벨 스페셜리스트 엔진                                  */
/* ------------------------------------------------------------------ */

test('등급 자동 판정 — 목표 VDOT 경계(44 / 53)로 입문·기록형·스페셜을 가른다', () => {
  assert.equal(planner.resolveRunnerProgramTier('full', 43.9), 'general')
  assert.equal(planner.resolveRunnerProgramTier('full', 44), 'competitive')
  assert.equal(planner.resolveRunnerProgramTier('full', 52.9), 'competitive')
  assert.equal(planner.resolveRunnerProgramTier('full', 53), 'elite')
  assert.equal(planner.resolveRunnerProgramTier('5k', Number.NaN), 'general')
  for (const d of ['5k', '10k', 'half', 'full']) {
    assert.equal(planner.PLANNER_PROGRAM_TIER_THRESHOLDS[d].competitive, 44)
    assert.equal(planner.PLANNER_PROGRAM_TIER_THRESHOLDS[d].elite, 53)
  }
  assert.equal(planner.plannerProgramTierLabel('general'), '입문')
  assert.equal(planner.plannerProgramTierLabel('competitive'), '기록형')
  assert.equal(planner.plannerProgramTierLabel('elite'), '스페셜')
  assert.equal(planner.plannerProgramTierLabel('nope'), null)
})

test('4종목 × 3레벨 전부 생성 — 등급이 목표 기록으로 자동 판정되고 계획이 깨지지 않는다', () => {
  // VDOT 대략: 풀 4:00=35(입문) 3:10=50(기록형) 2:40=57(스페셜)
  const tiers = [
    { seconds: 4 * 3600, expect: 'general' },
    { seconds: 3 * 3600 + 10 * 60, expect: 'competitive' },
    { seconds: 2 * 3600 + 40 * 60, expect: 'elite' },
  ]
  const distances = ['5k', '10k', 'half', 'full']
  for (const d of distances) {
    const day = patterns.PLANNER_GOAL_DISTANCES[d]
    for (const t of tiers) {
      // 목표 시간은 종목별 프리셋 범위 안에서 VDOT 기준을 만족하도록 고른다
      let seconds = t.seconds
      if (d === '5k') seconds = t.expect === 'general' ? 25 * 60 : t.expect === 'competitive' ? 20 * 60 : 16 * 60
      if (d === '10k') seconds = t.expect === 'general' ? 52 * 60 : t.expect === 'competitive' ? 42 * 60 : 34 * 60
      if (d === 'half') seconds = t.expect === 'general' ? 2 * 3600 : t.expect === 'competitive' ? 1 * 3600 + 35 * 60 : 1 * 3600 + 15 * 60
      const plan = planner.buildTrainingPlan({ ...baseInput, goalDistance: d, goalSeconds: seconds, duration: '4m' })
      assert.equal(plan.programTier, t.expect, `${d} ${seconds}s → ${plan.programTier}`)
      assert.equal(plan.weeks.length, 17)
      for (const w of plan.weeks) assert.equal(w.days.length, 7)
      assert.ok(day.label.length > 0)
    }
  }
})

test('같은 종목·같은 주차라도 레벨이 다르면 세션 구성이 달라진다 (4종목×3레벨 시그니처)', () => {
  // 풀 마라톤, 4개월 계획의 같은 주차(주 2, 기초) — 기록형 vs 스페셜 세션 타이틀 비교
  const comp = planner.buildTrainingPlan({ ...baseInput, duration: '4m', goalSeconds: 3 * 3600 + 10 * 60 })
  const elite = planner.buildTrainingPlan({ ...baseInput, duration: '4m', goalSeconds: 2 * 3600 + 40 * 60 })
  const gen = planner.buildTrainingPlan({ ...baseInput, duration: '4m', goalSeconds: 4 * 3600 })
  assert.equal(comp.programTier, 'competitive')
  assert.equal(elite.programTier, 'elite')
  assert.equal(gen.programTier, 'general')
  const sig = (p) => p.weeks.flatMap((w) => w.days.map((d) => `${d.kind}|${d.title}`)).join('\n')
  const compSig = sig(comp)
  const eliteSig = sig(elite)
  const genSig = sig(gen)
  assert.notEqual(compSig, eliteSig, '기록형과 스페셜 세션 구성이 같으면 안 된다')
  assert.notEqual(compSig, genSig, '기록형과 입문 세션 구성이 같으면 안 된다')
})

/* ------------------------------------------------------------------ */
/*  2. 5단계 실행 풀이 · 스텝 카드 파서                                  */
/* ------------------------------------------------------------------ */

test('엔진 main 줄은 1️⃣~5️⃣ 단계 + 📖 용어 설명으로 만들어진다', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '4m' })
  const quality = plan.weeks.find((w) => w.phase === 'vo2' && !w.isDeload).days[3]
  const joined = quality.main.join('\n')
  for (const n of ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣']) assert.ok(joined.includes(n), `${n} 누락`)
  assert.ok(joined.includes('📖 용어 설명'), '용어 설명 줄 누락')
  assert.ok(joined.includes('1km당'), '1km당 페이스 누락')
  assert.ok(joined.includes('400m(1바퀴)'), '400m(1바퀴) 페이스 누락')
})

test('parseSessionLines — 단계별 카드 분리 · 색상 톤 · 페이스 칩 · 📖 용어 박스', () => {
  const MAIN = [
    '1️⃣ 워밍업: 조깅 15분 · E 5\'22"~6\'25"/km (대화가 편하게 가능한 아주 편안한 속도) + 드릴 4~5종 → 몸이 따뜻해지면 출발',
    '2️⃣ 본훈련: 1km를 매우 힘든 속도로 달리기 — I 1km당 4\'12"~4\'23"/km · 400m(1바퀴) 1\'41"~1\'45" · 1회 1km 4\'12"~4\'23" (세트마다 같은 속도 유지)',
    '3️⃣ 세트 사이 회복: 200m 조깅 2분 — 멈추거나 걷지 말고 아주 가벼운 조깅으로 호흡을 고른 뒤 다음 세트 출발!',
    '4️⃣ 반복: 총 6세트 — 회복을 끼고 6번째 세트까지 같은 페이스로 마무리',
    '5️⃣ 쿨다운: 10분 천천히 조깅 · E 5\'22"~6\'25"/km → 마지막 2분은 걷기 + 스트레칭 5분',
    '📖 용어 설명 — VO₂max(I) 인터벌: 최대산소섭취량을 자극하는 강한 페이스로 심폐 엔진 크기를 키우는 훈련입니다.',
  ]
  const { items, glossary } = steps.parseSessionLines(MAIN)
  assert.equal(items.length, 5)
  assert.deepEqual(items.map((i) => i.type), ['step', 'step', 'step', 'step', 'step'])
  assert.deepEqual(items.map((i) => i.order), [1, 2, 3, 4, 5])
  assert.deepEqual(items.map((i) => i.tone), ['sky', 'blue', 'emerald', 'amber', 'slate'])
  // 페이스는 본문에서 걷어내 칩으로
  const main = items[1]
  assert.ok(main.paceChips.length >= 3, `페이스 칩 ${main.paceChips.length}개`)
  const chipTexts = main.paceChips.map((c) => c.text).join(' | ')
  assert.ok(chipTexts.includes("1km당 4'12\"~4'23\"/km"))
  assert.ok(chipTexts.includes('400m(1바퀴)'))
  assert.ok(chipTexts.includes('1회 1km'))
  assert.equal(main.paceChips[0].key, 'I')
  assert.ok(!main.body.includes("4'12\""), '본문에 페이스가 남아 있으면 칩과 중복')
  // 세트/반복 숫자 강조 세그먼트
  assert.ok(items[3].segments.some((s) => s.kind === 'set'), '세트 숫자 강조')
  // 용어 박스 분리
  assert.equal(glossary.length, 1)
  assert.equal(glossary[0].term, 'VO₂max(I) 인터벌')
  assert.ok(glossary[0].desc.includes('최대산소섭취량'))
})

test('스텝 카드 UI — 단계 독립 카드 · 색상 배지 · 1km/400m 칩 · 용어 박스 (정적 검증)', () => {
  const comp = readFileSync(path.join(root, 'components/training-planner/training-session-steps.tsx'), 'utf8')
  assert.ok(comp.includes('space-y-2.5'), '단계별 독립 카드 간격')
  assert.ok(comp.includes('rounded-xl border px-3 py-2.5'), '독립 카드')
  for (const tone of ['sky', 'blue', 'emerald', 'amber', 'slate']) assert.ok(comp.includes(`${tone}:`), `${tone} 톤`)
  assert.ok(comp.includes('data-step-tone'), '단계 색상 속성')
  assert.ok(comp.includes('PaceChips'), '페이스 미니 칩')
  assert.ok(comp.includes('GlossaryBox') && comp.includes('📖'), '용어 설명 박스')
  // 옛 플랜(1️⃣~5️⃣ 없는 문장)은 노트 카드로 폴백
  const legacy = steps.parseSessionLines(['조깅 30분 · E 6\'00"/km', '스트라이드 100m × 4'])
  assert.equal(legacy.items.length, 2)
  assert.ok(legacy.items.every((i) => i.type === 'note'))
})

/* ------------------------------------------------------------------ */
/*  3. 1km/400m 페이스 · 용어 설명                                      */
/* ------------------------------------------------------------------ */

test('buildPaceTable — E·M·T·I·R 각 존 1km/400m/2km 페이스와 심박 라벨', () => {
  const v = planner.buildTrainingPlan({ ...baseInput })
  const table = planner.buildPaceTable(v.vdot.goalResult, v.hr.zones)
  assert.deepEqual(table.map((r) => r.key), ['E', 'M', 'T', 'I', 'R'])
  for (const row of table) {
    assert.ok(row.rangeLabel.includes('/km'), `${row.key} 1km당 페이스`)
    assert.match(row.lap400, /^400m /, `${row.key} 400m 1바퀴 페이스`)
    assert.match(row.lap1000, /^1km /, `${row.key} 1km 페이스`)
    assert.match(row.lap2000, /^2km /, `${row.key} 2km 페이스`)
  }
})

test('쉬운 용어 설명 — 20종 모두 비어 있지 않고, 엔진 문장에 📖 줄로 붙는다', () => {
  const keys = Object.keys(planner.PLANNER_GLOSSARY)
  assert.equal(keys.length, 20)
  for (const k of keys) {
    assert.ok(planner.PLANNER_GLOSSARY[k].length > 20, `${k} 설명 부족`)
  }
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '4m' })
  const allLines = plan.weeks.flatMap((w) => w.days.flatMap((d) => d.main))
  const glossaryLines = allLines.filter((l) => l.startsWith('📖 용어 설명 — '))
  assert.ok(glossaryLines.length > 10, `용어 설명 줄 ${glossaryLines.length}`)
})

test('문장 회귀 — 1회 시간 표기(1회 200m · 1회 1km)와 400m(1바퀴)가 본훈련에 함께 들어간다', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '4m' })
  const vo2 = plan.weeks.find((w) => w.phase === 'vo2' && !w.isDeload)
  const text = vo2.days.map((d) => d.main.join(' ')).join(' ')
  assert.ok(text.includes('400m(1바퀴)'))
  assert.ok(text.includes('1회 '))
})

/* ------------------------------------------------------------------ */
/*  4. 부상 · 경력 · 단기 가드 · 강도 4단계                              */
/* ------------------------------------------------------------------ */

test('강도 4단계 — 안정 0.85× · 표준 1.00× · 강화 1.12× · 집중 1.25× 계수와 라벨', () => {
  assert.deepEqual([...planner.PLANNER_INTENSITY_MODES], ['conservative', 'balanced', 'aggressive', 'very_aggressive'])
  assert.equal(planner.PLANNER_INTENSITY_PROFILES.conservative.weeklyVolumeFactor, 0.85)
  assert.equal(planner.PLANNER_INTENSITY_PROFILES.balanced.weeklyVolumeFactor, 1)
  assert.equal(planner.PLANNER_INTENSITY_PROFILES.aggressive.weeklyVolumeFactor, 1.12)
  assert.equal(planner.PLANNER_INTENSITY_PROFILES.very_aggressive.weeklyVolumeFactor, 1.25)
  assert.equal(planner.PLANNER_INTENSITY_PROFILES.very_aggressive.injuryWarning, true)
  assert.equal(intensityLabels.plannerIntensityLabel('conservative'), '안정')
  assert.equal(intensityLabels.plannerIntensityLabel('balanced'), '표준')
  assert.equal(intensityLabels.plannerIntensityLabel('aggressive'), '강화')
  assert.equal(intensityLabels.plannerIntensityLabel('very_aggressive'), '집중')
  assert.ok(intensityLabels.plannerIntensityHint('conservative').includes('0.85×'))
  assert.ok(intensityLabels.plannerIntensityWarning('very_aggressive'))
  assert.equal(intensityLabels.plannerIntensityWarning('balanced'), null)
})

test('강도별 주간 볼륨 단조 증가 + 집중 강도는 경고·intensityWarning 플래그', () => {
  const volumes = {}
  for (const mode of planner.PLANNER_INTENSITY_MODES) {
    const plan = planner.buildTrainingPlan({ ...baseInput, duration: '3m', intensityMode: mode })
    volumes[mode] = plan.weeks.reduce((a, w) => a + w.trainingKm, 0)
    assert.equal(plan.intensityMode, mode)
    if (mode === 'very_aggressive') {
      assert.equal(plan.intensityWarning, true)
      assert.ok(plan.warnings.some((w) => w.text.includes('집중 강도')))
    } else {
      assert.equal(plan.intensityWarning, false)
    }
  }
  assert.ok(volumes.conservative < volumes.balanced)
  assert.ok(volumes.balanced < volumes.aggressive)
  assert.ok(volumes.aggressive < volumes.very_aggressive)
})

test('표준(미지정) 은 기존 계산과 100% 동일 — intensityMode 없음과 balanced 결과가 같다', () => {
  const a = planner.buildTrainingPlan({ ...baseInput, duration: '2m' })
  const b = planner.buildTrainingPlan({ ...baseInput, duration: '2m', intensityMode: 'balanced' })
  assert.deepEqual(a.weeks, b.weeks)
  assert.deepEqual(a.warnings, b.warnings)
})

test('부상 · 경력 가드 — 코드별 경고와 회복 중 0.85× 상한', () => {
  const recHigh = planner.buildPlannerSafetyWarnings({ intensityMode: 'aggressive', injuryStatus: 'recovering' })
  assert.ok(recHigh.some((w) => w.code === 'recovering_high_risk' && w.level === 'danger'))
  const recStd = planner.buildPlannerSafetyWarnings({ intensityMode: 'balanced', injuryStatus: 'recovering' })
  assert.ok(recStd.some((w) => w.code === 'recovering_volume_cap' && w.level === 'warn'))
  const minorAgg = planner.buildPlannerSafetyWarnings({ intensityMode: 'aggressive', injuryStatus: 'minor' })
  assert.ok(minorAgg.some((w) => w.code === 'minor_high_intensity'))
  const beginnerPeak = planner.buildPlannerSafetyWarnings({ intensityMode: 'very_aggressive', runningExperience: 'beginner' })
  assert.ok(beginnerPeak.some((w) => w.code === 'beginner_overload'))
  assert.deepEqual(planner.buildPlannerSafetyWarnings({}), [])

  const good = planner.buildTrainingPlan({ ...baseInput, duration: '3m' })
  const recovering = planner.buildTrainingPlan({ ...baseInput, duration: '3m', injuryStatus: 'recovering' })
  const avg = (p) => p.weeks.reduce((a, w) => a + w.trainingKm, 0) / p.weeks.length
  assert.ok(avg(recovering) < avg(good), '회복 중은 볼륨 상한(0.85×)')
  assert.ok(recovering.safetyWarnings.some((w) => w.code === 'recovering_volume_cap'))
})

test('단기 플랜 안내(4~9주) — 입문자는 warn, 그 외 info, 10주 이상은 대상 아님', () => {
  assert.equal(planner.isShortPlanWeeks(4), true)
  assert.equal(planner.isShortPlanWeeks(9), true)
  assert.equal(planner.isShortPlanWeeks(13), false)
  const warn = safetyLabels.plannerShortPlanNotice(4, 'beginner')
  assert.equal(warn.tone, 'warn')
  const info = safetyLabels.plannerShortPlanNotice(9, 'experienced')
  assert.equal(info.tone, 'info')
  assert.equal(safetyLabels.plannerShortPlanNotice(13, 'beginner'), null)
  assert.equal(safetyLabels.plannerRunningExperienceLabel('beginner'), '입문 · 6개월 미만')
  assert.equal(safetyLabels.plannerInjuryStatusLabel('recovering'), '부상 회복 중')
  assert.deepEqual(safetyLabels.plannerSafetyBadges({ runningExperience: 'beginner', injuryStatus: 'minor' }), [
    '러닝 경력 입문 · 6개월 미만',
    '부상 상태 가벼운 통증 · 주의',
  ])
})

test('검증 오류 문구는 한국어 전용(i18n 없음) — 잘못된 입력에 한국어 메시지', () => {
  const bad = planner.validatePlannerInput({ ...baseInput, heightCm: 50, goalSeconds: 10 })
  assert.equal(bad.ok, false)
  assert.ok(bad.errors.some((e) => e.includes('키는 120~220cm')))
  assert.ok(bad.errors.some((e) => e.includes('목표 기록')))
  const badIntensity = planner.validatePlannerInput({ ...baseInput, intensityMode: 'extreme' })
  assert.equal(badIntensity.ok, false)
  assert.ok(badIntensity.errors.some((e) => e.includes('안정 · 표준 · 강화 · 집중')))
  const src = readFileSync(path.join(root, 'lib/training-planner.ts'), 'utf8')
  assert.ok(!src.includes('@/lib/i18n/'), '원스텝은 i18n 의존 없는 한국어 순수 버전이어야 한다')
})

/* ------------------------------------------------------------------ */
/*  5. 기존 training-planner · 코치 UI 무회귀                            */
/* ------------------------------------------------------------------ */

test('기존 기능 무회귀 — CSV · 카톡 텍스트 · 엑셀 내보내기 함수 존재 · 4시트', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '2m' })
  const csv = exporter.buildPlanCsv(plan)
  assert.ok(csv.startsWith('\ufeff'))
  assert.equal(csv.trim().split('\r\n').length, 1 + plan.weeks.length * 7)
  assert.ok(exporter.buildWeekCopyText(plan, 1).includes('■ 월'))
  assert.ok(exporter.buildPlanFileName(plan).includes('원스텝_맞춤훈련'))
  const xlsx = readFileSync(path.join(root, 'lib/training-planner-xlsx.ts'), 'utf8')
  for (const sheet of ['요약', '주간 스케줄 표', '일간 상세', '코칭 가이드']) assert.ok(xlsx.includes(sheet), `xlsx ${sheet} 시트`)
})

test('코치 training-planner UI — 근거 한 줄 · 스텝 카드 · 강도/경력/부상 선택 연결', () => {
  const app = readFileSync(path.join(root, 'components/training-planner/training-planner-app.tsx'), 'utf8')
  assert.ok(app.includes('PLANNER_PLAN_BASIS_LINE'), '근거 한 줄')
  assert.ok(app.includes('planner-basis'), '근거 표시')
  assert.ok(app.includes('planner-program-tier'), '등급 배지')
  assert.ok(app.includes("intensityMode: 'balanced'"), '기본 강도')
  const form = readFileSync(path.join(root, 'components/training-planner/planner-form.tsx'), 'utf8')
  for (const id of ['planner-intensity-group', 'planner-safety-section', 'planner-safety-warnings', 'weight-tier-group']) {
    assert.ok(form.includes(id), `폼 ${id}`)
  }
  assert.ok(form.includes('planner-experience-') && form.includes('planner-injury-'))
  const schedule = readFileSync(path.join(root, 'components/training-planner/planner-schedule.tsx'), 'utf8')
  assert.ok(schedule.includes('TrainingSessionSteps'), '일간 상세 스텝 카드')
  assert.ok(schedule.includes('lines={day.main}'))
  const overview = readFileSync(path.join(root, 'components/training-planner/planner-overview.tsx'), 'utf8')
  assert.ok(overview.includes('planner-engine-badges') && overview.includes('weight-tier-badge'))
})

/* ------------------------------------------------------------------ */
/*  6. 러닝포털 이번 주 스케줄 미리보기                                  */
/* ------------------------------------------------------------------ */

test('회원 PB → 이번 주 미리보기 — 7일 · 이번 주 월요일 시작 · PB 기준 표시', () => {
  const p = preview.buildMemberWeeklyTrainingPreview({
    member: { gender: 'male', height_cm: 175, weight_kg: 68, age: 40 },
    pbRecords: [{ distance_event: 'half', time_seconds: 1 * 3600 + 45 * 60, time_text: '1:45:00' }],
    todayKst: '2027-01-02', // 토요일
  })
  assert.ok(p)
  assert.equal(p.source, 'pb')
  assert.equal(p.days.length, 7)
  assert.equal(p.days[0].date, '2026-12-28') // 이번 주 월요일
  assert.equal(p.days[0].weekday, '월')
  assert.equal(p.days[5].isToday, true)
  assert.ok(p.sourceLabel.includes('하프'))
  assert.ok(p.sourceLabel.includes('1:45:00'))
  assert.ok(p.basisLine.includes('원스텝 현장 커리큘럼'))
  assert.ok(p.tierLabel, '등급 라벨')
  assert.equal(p.intensityLabel, '표준')
  // 일간 스텝 카드가 스텝 카드로 그려질 수 있어야 한다
  const quality = p.days.find((d) => d.isKey && d.kind !== 'rest' && d.kind !== 'long')
  assert.ok(quality)
  const parsed = steps.parseSessionLines(quality.main)
  assert.ok(parsed.items.length > 0)
})

test('PB 없음 → 기본 예시(풀 3:30)로 폴백하고 안내 문구가 붙는다', () => {
  const p = preview.buildMemberWeeklyTrainingPreview({
    member: { gender: null, height_cm: null, weight_kg: null, age: null },
    pbRecords: [],
    todayKst: '2027-01-02',
  })
  assert.ok(p)
  assert.equal(p.source, 'default')
  assert.ok(p.sourceLabel.includes('풀'))
  assert.ok(p.goalTimeLabel.includes('3:30'))
  assert.ok(p.notices.some((n) => n.includes('기본 예시')))
  assert.equal(p.days.length, 7)
})

test('이상한 PB·프로필도 throw 없이 안전하게 처리한다', () => {
  const p = preview.buildMemberWeeklyTrainingPreview({
    member: { gender: 'female', height_cm: 999, weight_kg: -3, birth_date: '1986-12-13' },
    pbRecords: [{ distance_event: 'full', time_seconds: 60, time_text: 'x' }, { distance_event: '3km', time_text: '10:00' }],
    todayKst: '2027-01-02',
  })
  assert.ok(p)
  assert.equal(p.days.length, 7)
  assert.equal(preview.parsePreviewTimeText('1:45:00'), 6300)
  assert.equal(preview.parsePreviewTimeText('19:08'), 1148)
  assert.equal(preview.parsePreviewTimeText('bogus'), null)
  assert.equal(preview.mondayOfWeek('2027-01-02'), '2026-12-28')
  assert.equal(preview.mondayOfWeek('2026-12-28'), '2026-12-28')
})

test('러닝포털 연결 — 미리보기 컴포넌트 · 페이지 3곳 · 기존 탭/리그 기능 유지 (카드 자체는 2단계 전까지 임시 숨김)', () => {
  const comp = readFileSync(path.join(root, 'components/running-portal/member-weekly-training-plan.tsx'), 'utf8')
  assert.ok(comp.includes('이번 주 훈련 스케줄'))
  assert.ok(comp.includes('VDOT 기반 미리보기 · 코치 맞춤 배정 예정'))
  assert.ok(comp.includes('portal-weekly-days') && comp.includes('TrainingSessionSteps'))
  const myPage = readFileSync(path.join(root, 'app/dashboard/my/member-my-page.tsx'), 'utf8')
  assert.ok(myPage.includes('MemberWeeklyTrainingPlan'))
  assert.ok(myPage.includes('weeklyTrainingPreview'))
  // 기존 리그 · 체중 · 트레이닝 랩 · 탭 유지
  for (const kept of ['MemberRunningLeagueRankings', 'RunningPortalWeightPanel', 'TrainingLabTabPanel', 'RunningPortalSegmentTabs']) {
    assert.ok(myPage.includes(kept), `기존 기능 ${kept} 유지`)
  }
  for (const pagePath of [
    'app/dashboard/running-portal/page.tsx',
    'app/dashboard/members/[id]/running-portal/page.tsx',
  ]) {
    const page = readFileSync(path.join(root, pagePath), 'utf8')
    assert.ok(page.includes('buildMemberWeeklyTrainingPreview'), `${pagePath} 미리보기 계산`)
    assert.ok(page.includes('weeklyTrainingPreview'), `${pagePath} prop 전달`)
    assert.ok(page.includes('SHOW_WEEKLY_TRAINING_PREVIEW'), `${pagePath} 숨김 플래그로 계산 차단`)
  }
  const flags = readFileSync(path.join(root, 'lib/running-portal-feature-flags.ts'), 'utf8')
  assert.match(flags, /SHOW_WEEKLY_TRAINING_PREVIEW:\s*boolean\s*=\s*false/, '미리보기 카드 임시 숨김 상태')
  assert.ok(
    myPage.includes('SHOW_WEEKLY_TRAINING_PREVIEW && weeklyTrainingPreview'),
    'MemberMyPage 렌더도 같은 플래그로 막힌다',
  )
  // 숨김과 무관하게 2단계에서 그대로 재사용할 자산은 유지
  for (const keptPath of [
    'lib/running-portal-training-preview.ts',
    'lib/training-planner.ts',
    'lib/training-session-steps.ts',
    'components/running-portal/member-weekly-training-plan.tsx',
    'app/dashboard/training-planner/page.tsx',
  ]) {
    assert.ok(existsSync(path.join(root, keptPath)), `유지 자산 ${keptPath}`)
  }
})

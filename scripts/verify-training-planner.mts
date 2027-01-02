/**
 * 원스텝 관리자 전용 맞춤 훈련 스케줄 생성기 — 단위 검증
 *   실행: node scripts/verify-training-planner.mts   (OneStep-Coach 폴더에서)
 *
 *  · 감량 안전선(저체중 금지·주당 상한·상태 보정)
 *  · 1~6개월 모든 기간 생성(주수·단계·7일·레이스 데이·디로딩)
 *  · 갭 적응(현재 기록 → 목표 기록 점진 적응, 과도한 갭 경고)
 *  · 트레이닝 랩(VDOT) 페이스 정합성 · 심박 구간 · 요일 배치
 *  · 관리자 권한 가드(메뉴·경로·페이지 requireRole)
 *  · 카톡 복사 텍스트 · CSV 내보내기
 */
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
const exporter = await import('../lib/training-planner-export.ts')
const xlsxExporter = await import('../lib/training-planner-xlsx.ts')
const vdot = await import('../lib/vdot.ts')
const roles = await import('../lib/roles.ts')
const menu = await import('../lib/dashboard-menu-order.ts')

let passed = 0
function check(name: string, fn: () => void) {
  try {
    fn()
    passed += 1
    console.log(`  ✓ ${name}`)
  } catch (e) {
    console.error(`  ✗ ${name}`)
    throw e
  }
}

const baseInput = {
  athleteName: '테스트회원',
  goalDistance: 'full',
  goalSeconds: 3 * 3600 + 30 * 60,
  currentDistance: null,
  currentSeconds: null,
  weeklyKm: null,
  daysPerWeek: 5,
  pointDays: ['목', '일'],
  gender: 'male',
  heightCm: 175,
  weightKg: 72,
  strengthLevel: 3,
  muscleCondition: 'good',
  age: 39,
  bodyFatPct: null,
  maxHr: null,
  duration: '6m',
  startDate: '2026-12-28', // 월요일
} as any

/* ---------------------------------------------------------------- */
console.log('\n[1] 감량 안전선')
/* ---------------------------------------------------------------- */

check('저체중(BMI<18.5)은 감량 0 · 경고', () => {
  const w = planner.analyzeRunnerBody({ ...baseInput, heightCm: 160, weightKg: 45, gender: 'female' }, 26)
  assert.ok(w.bmi < 18.5)
  assert.equal(w.status, 'underweight')
  assert.equal(w.recommendedLossKg, 0)
  assert.equal(w.targetKg, 45)
  assert.ok(w.warnings.some((t: string) => t.includes('저체중')))
})

check('적정 체중 이내면 감량 불필요(유지)', () => {
  const w = planner.analyzeRunnerBody({ ...baseInput, heightCm: 175, weightKg: 70 }, 26)
  assert.equal(w.status, 'maintain')
  assert.equal(w.recommendedLossKg, 0)
  assert.ok(w.statusLabel.includes('유지'))
})

check('과체중 남성 26주: 주당 0.5kg 상한 · 총 감량은 기간 내 안전 한도', () => {
  const w = planner.analyzeRunnerBody({ ...baseInput, heightCm: 175, weightKg: 85, strengthLevel: 4 }, 26)
  assert.equal(w.status, 'loss')
  assert.ok(w.weeklyRateKg <= 0.5)
  assert.ok(w.weeklyRateKg <= 85 * 0.007)
  assert.ok(w.recommendedLossKg > 0)
  assert.ok(w.recommendedLossKg <= w.weeklyRateKg * 26 + 0.001)
  assert.ok(w.recommendedLossKg % 0.5 === 0)
  assert.ok(w.targetKg >= 175 * 0.175 * 0 + 0) // targetKg positive
  assert.equal(Math.round((85 - w.targetKg) * 10) / 10, w.recommendedLossKg)
  assert.ok(w.band.highKg === 70.4)
  assert.ok(w.weeklyPaceGainSec && w.weeklyPaceGainSec[0] === w.recommendedLossKg * 1)
  assert.ok(w.timeGainSec && w.timeGainSec[1] > w.timeGainSec[0])
})

check('근력 낮음·근육통·짧은 기간일수록 감량 속도를 보수적으로 낮춘다', () => {
  const good = planner.analyzeRunnerBody({ ...baseInput, weightKg: 85, strengthLevel: 5 }, 26)
  const weak = planner.analyzeRunnerBody({ ...baseInput, weightKg: 85, strengthLevel: 1 }, 26)
  const sore = planner.analyzeRunnerBody({ ...baseInput, weightKg: 85, strengthLevel: 4, muscleCondition: 'sore' }, 26)
  const short = planner.analyzeRunnerBody({ ...baseInput, weightKg: 85, strengthLevel: 4, duration: '1m' }, 4)
  assert.ok(weak.weeklyRateKg < good.weeklyRateKg)
  assert.ok(sore.weeklyRateKg < good.weeklyRateKg)
  assert.ok(short.weeklyRateKg < good.weeklyRateKg)
  assert.ok(short.recommendedLossKg <= 1.5)
})

check('부상 복귀는 감량 보류(hold) + 경고 배너', () => {
  const w = planner.analyzeRunnerBody({ ...baseInput, weightKg: 85, muscleCondition: 'recovering' }, 26)
  assert.equal(w.status, 'hold')
  assert.equal(w.recommendedLossKg, 0)
  assert.ok(w.warnings.some((t: string) => t.includes('부상 복귀')))
})

check('체중 마일스톤은 주차 수만큼 · 감소는 단조', () => {
  const w = planner.analyzeRunnerBody({ ...baseInput, weightKg: 85 }, 26)
  assert.equal(w.weeklyWeights.length, 26)
  for (let i = 1; i < w.weeklyWeights.length; i += 1) {
    assert.ok(w.weeklyWeights[i] <= w.weeklyWeights[i - 1])
  }
  assert.equal(w.weeklyWeights[25], w.targetKg)
  assert.equal(w.monthlyMilestones[w.monthlyMilestones.length - 1].weightKg, w.targetKg)
})

/* ---------------------------------------------------------------- */
console.log('\n[2] 1~6개월 모든 기간 생성')
/* ---------------------------------------------------------------- */

const expectedWeeks: Record<string, number> = { '6m': 26, '5m': 22, '4m': 17, '3m': 13, '2m': 9, '1m': 4 }
const durationKeys = Object.keys(expectedWeeks)

for (const dur of durationKeys) {
  check(`${dur} — ${expectedWeeks[dur]}주 · 단계 합 일치 · 매주 7일 · 날짜 연속`, () => {
    const plan = planner.buildTrainingPlan({ ...baseInput, duration: dur })
    assert.equal(plan.weeksCount, expectedWeeks[dur])
    assert.equal(plan.weeks.length, expectedWeeks[dur])
    const phaseSum = plan.phases.reduce((a: number, p: any) => a + p.weeks, 0)
    assert.equal(phaseSum, expectedWeeks[dur])
    assert.equal(plan.phases[0].startWeek, 1)
    assert.equal(plan.phases[plan.phases.length - 1].endWeek, expectedWeeks[dur])
    let prevDate = ''
    for (const week of plan.weeks) {
      assert.equal(week.days.length, 7)
      week.days.forEach((d: any, i: number) => {
        assert.equal(d.date, planner.addDaysKey(week.startDate, i))
        assert.equal(d.weekday, patterns.PLANNER_WEEKDAYS[i])
        if (prevDate) assert.equal(d.date, planner.addDaysKey(prevDate, 1))
        prevDate = d.date
        assert.ok(d.main.length > 0)
        assert.ok(d.distanceKm >= 0)
      })
    }
    // 마지막 날 = 레이스 데이
    const lastDay = plan.weeks[plan.weeks.length - 1].days[6]
    assert.equal(lastDay.kind, 'race')
    assert.equal(lastDay.isRace, true)
    assert.equal(lastDay.distanceKm, Math.round(plan.goal.km * 10) / 10)
    assert.ok(lastDay.title.includes(plan.goal.timeLabel))
    // 월간 요약 합 = 주수
    const monthWeekSum = plan.months.reduce((a: number, m: any) => a + (m.endWeek - m.startWeek + 1), 0)
    assert.equal(monthWeekSum, expectedWeeks[dur])
    assert.equal(plan.months[0].index, 1)
  })
}

check('6개월: 기초 → 근질 → 지구력 → VO₂ → 특화 → 테이퍼 순서', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '6m' })
  assert.deepEqual(
    plan.phases.map((p: any) => p.id),
    ['base', 'hills', 'endurance', 'vo2', 'specific', 'taper'],
  )
  assert.equal(plan.phases[plan.phases.length - 1].weeks, 3)
})

check('1개월: 점검(지구력) → VO₂ → 특화 → 테이퍼 4주', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '1m' })
  assert.deepEqual(plan.phases.map((p: any) => p.id), ['endurance', 'vo2', 'specific', 'taper'])
})

check('디로딩 주간(4주차마다)은 테이퍼 제외 · 전 주보다 볼륨이 낮다', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '6m' })
  const deloads = plan.weeks.filter((w: any) => w.isDeload)
  assert.ok(deloads.length >= 4)
  for (const d of deloads) {
    assert.notEqual(d.phase, 'taper')
    assert.equal(d.index % 4, 0)
    const prev = plan.weeks[d.index - 2]
    assert.ok(d.trainingKm < prev.trainingKm, `week ${d.index} ${d.trainingKm} < ${prev.trainingKm}`)
  }
})

/* ---------------------------------------------------------------- */
console.log('\n[3] 요일 배치 · 포인트 훈련')
/* ---------------------------------------------------------------- */

check('기본 포인트 요일(목·일): 목 = 품질, 일 = 장거리', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '4m' })
  for (const week of plan.weeks) {
    if (week.isRaceWeek) continue
    const thu = week.days[3]
    const sun = week.days[6]
    assert.ok(thu.isKey && thu.kind !== 'rest' && thu.kind !== 'long', `week ${week.index} 목: ${thu.kind}`)
    assert.ok(sun.isKey && sun.kind === 'long', `week ${week.index} 일: ${sun.kind}`)
  }
})

check('3 포인트 요일(화·목·일): 품질 2개 + 장거리 1개', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, pointDays: ['화', '목', '일'], duration: '3m' })
  const week = plan.weeks.find((w: any) => w.phase === 'vo2') ?? plan.weeks[4]
  assert.ok(week.days[1].isKey && week.days[1].kind !== 'long')
  assert.ok(week.days[3].isKey && week.days[3].kind !== 'long')
  assert.ok(week.days[6].isKey && week.days[6].kind === 'long')
})

check('이지런은 E 페이스, 품질 세션은 해당 강도 페이스가 본문에 들어간다', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '6m' })
  const vo2Week = plan.weeks.find((w: any) => w.phase === 'vo2' && !w.isDeload)!
  const q = vo2Week.days[3]
  assert.ok(q.paceText && /I |R |T |M /.test(q.paceText))
  assert.ok(q.main.join(' ').includes('/km') || q.main.join(' ').includes('/회'))
  const vdotResult = vdot.buildVdotResultFromVdot(vo2Week.vdot)
  const iZone = vdotResult.zones.find((z: any) => z.key === 'I')
  const fast = Math.min(iZone.fastSecPerKm, iZone.slowSecPerKm)
  const slow = Math.max(iZone.fastSecPerKm, iZone.slowSecPerKm)
  const fastLabel = vdot.formatPace(fast).replace('/km', '')
  const slowLabel = vdot.formatPace(slow)
  assert.ok(q.main.join(' ').includes(fastLabel) || q.paceText.includes(fastLabel) || q.paceText.includes(slowLabel))
  const easy = vo2Week.days.find((d: any) => d.kind === 'easy' || d.kind === 'recovery')
  assert.ok(easy)
  assert.ok((easy.paceText ?? '').startsWith('E '))
})

check('주당 훈련 일수(3~6일)에 따라 러닝 일수가 조절된다', () => {
  for (const days of [3, 4, 5, 6]) {
    const plan = planner.buildTrainingPlan({ ...baseInput, duration: '3m', daysPerWeek: days })
    const week = plan.weeks.find((w: any) => w.phase === 'vo2' && !w.isDeload)!
    const runDays = week.days.filter((d: any) => d.kind !== 'rest').length
    assert.equal(runDays, days, `${days}일 → 실제 ${runDays}`)
  }
})

check('3일 훈련에서도 이지런 하루 볼륨이 과해지지 않는다(주간의 40% 이하)', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '6m', daysPerWeek: 3 })
  for (const week of plan.weeks) {
    if (week.isRaceWeek) continue
    for (const d of week.days) {
      if (d.kind === 'easy' || d.kind === 'recovery') {
        assert.ok(d.distanceKm <= week.totalKm * 0.4, `week ${week.index} ${d.weekday} ${d.distanceKm}/${week.totalKm}`)
      }
      assert.ok(d.distanceKm <= 35 || d.isRace, `week ${week.index} ${d.weekday} ${d.distanceKm}km`)
    }
  }
})

/* ---------------------------------------------------------------- */
console.log('\n[4] 갭 적응 · 과도한 갭 경고')
/* ---------------------------------------------------------------- */

check('현재 기록 미입력 → 목표 VDOT 기준 일괄 처방', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput })
  assert.equal(plan.vdot.currentVdot, null)
  assert.equal(plan.vdot.startVdot, plan.vdot.goalVdot)
  assert.ok(plan.vdot.notes[0].includes('현재 기록 미입력'))
  const vdots = new Set(plan.weeks.map((w: any) => w.vdot))
  assert.equal(vdots.size, 1)
})

check('현재 기록이 느리면 초기 VDOT = 현재, 마지막 = 목표 방향으로 상승(점진 적응)', () => {
  // 현재 하프 1:55 → 목표 풀 3:30 (약 VDOT 42 → 52)
  const input = { ...baseInput, currentDistance: 'half', currentSeconds: 1 * 3600 + 55 * 60 }
  const plan = planner.buildTrainingPlan(input)
  assert.ok(plan.vdot.currentVdot != null)
  assert.ok(Math.abs(plan.vdot.startVdot - plan.vdot.currentVdot!) < 0.11)
  assert.ok(plan.weeks[0].vdot < plan.weeks[plan.weeks.length - 1].vdot)
  // 주차별 VDOT 은 단조 비감소
  for (let i = 1; i < plan.weeks.length; i += 1) {
    assert.ok(plan.weeks[i].vdot >= plan.weeks[i - 1].vdot - 1e-9)
  }
  // 초기 인터벌 페이스가 최종(테이퍼)보다 느리다(큰 초/km)
  const paceOf = (v: number) => {
    const r = vdot.buildVdotResultFromVdot(v)
    const z = r.zones.find((x: any) => x.key === 'I')!
    return Math.max(z.fastSecPerKm, z.slowSecPerKm)
  }
  assert.ok(paceOf(plan.weeks[0].vdot) > paceOf(plan.weeks[plan.weeks.length - 1].vdot))
  // 과도한 갭 경고
  assert.ok(plan.warnings.some((w: any) => w.text.includes('갭')))
  assert.ok(plan.vdot.shortfall > 0)
})

check('갭이 작으면(현재 하프 1:42 → 목표 풀 3:30) 단계 상승으로 목표 VDOT에 도달', () => {
  const input = { ...baseInput, currentDistance: 'half', currentSeconds: 1 * 3600 + 42 * 60 }
  const plan = planner.buildTrainingPlan(input)
  assert.ok(plan.vdot.gap! > 0)
  assert.equal(plan.vdot.shortfall, 0)
  assert.ok(Math.abs(plan.weeks[plan.weeks.length - 1].vdot - plan.vdot.goalVdot) < 0.11)
})

check('현재 기록이 목표보다 빠르면 유지·강화 모드', () => {
  const input = { ...baseInput, currentDistance: 'full', currentSeconds: 3 * 3600 + 10 * 60 }
  const plan = planner.buildTrainingPlan(input)
  assert.ok(plan.vdot.gap! < 0)
  assert.equal(plan.vdot.startVdot, plan.vdot.currentVdot)
  assert.equal(plan.vdot.endVdot, plan.vdot.currentVdot)
})

/* ---------------------------------------------------------------- */
console.log('\n[5] 심박 · 체중 · 상태 보정')
/* ---------------------------------------------------------------- */

check('나이 → 최대심박수 추정(208 − 0.7×나이) · 7구간 · LT1/LT2', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, age: 40 })
  assert.equal(plan.hr.hrMaxSource, 'age')
  assert.equal(plan.hr.hrMax, 180) // 208 - 28
  assert.equal(plan.hr.zones.length, 7)
  assert.deepEqual(plan.hr.zones.map((z: any) => z.key), ['z1', 'z2', 'z3', 'subThreshold', 'threshold', 'race10k', 'vo2max'])
  assert.equal(plan.hr.lt.lt1.low, Math.round(180 * 0.75))
  assert.equal(plan.hr.lt.lt2.high, Math.round(180 * 0.92))
})

check('최대심박수 직접 입력 우선 · 미입력·나이 없으면 기본 175', () => {
  const p1 = planner.buildTrainingPlan({ ...baseInput, maxHr: 190, age: 40 })
  assert.equal(p1.hr.hrMax, 190)
  assert.equal(p1.hr.hrMaxSource, 'input')
  const p2 = planner.buildTrainingPlan({ ...baseInput, age: null })
  assert.equal(p2.hr.hrMax, 175)
  assert.equal(p2.hr.hrMaxSource, 'default')
})

check('부상 복귀·근육통은 볼륨을 낮추고 경고 배너(danger)를 띄운다', () => {
  const good = planner.buildTrainingPlan({ ...baseInput, duration: '3m' })
  const rec = planner.buildTrainingPlan({ ...baseInput, duration: '3m', muscleCondition: 'recovering' })
  const avg = (p: any) => p.weeks.reduce((a: number, w: any) => a + w.trainingKm, 0) / p.weeks.length
  assert.ok(avg(rec) < avg(good))
  assert.ok(rec.warnings.some((w: any) => w.level === 'danger'))
})

check('현재 주간 마일리지가 낮으면 그 수준에서 시작해 주당 +7%로 상승', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '4m', weeklyKm: 30 })
  assert.ok(plan.warnings.some((w: any) => w.text.includes('주당 최대 +7%')))
  assert.ok(plan.weeks[0].trainingKm < 30 * 1.2)
  assert.ok(plan.weeks.some((w: any) => w.phase === 'vo2' && w.trainingKm > plan.weeks[0].trainingKm))
})

check('검증: 잘못된 입력은 에러 메시지를 돌려준다', () => {
  const bad = planner.validatePlannerInput({ ...baseInput, heightCm: 50, goalSeconds: 10 })
  assert.equal(bad.ok, false)
  if (!bad.ok) {
    assert.ok(bad.errors.some((e: string) => e.includes('키')))
    assert.ok(bad.errors.some((e: string) => e.includes('목표 기록')))
  }
  assert.throws(() => planner.buildTrainingPlan({ ...baseInput, weightKg: 5 }))
})

/* ---------------------------------------------------------------- */
console.log('\n[6] 관리자 전용 권한 가드')
/* ---------------------------------------------------------------- */

check('경로 가드: 비관리자(강사·회원·학부모·성인회원)는 /dashboard/training-planner 차단', () => {
  assert.equal(roles.isAdminPath('/dashboard/training-planner'), true)
  assert.equal(roles.canAccessPath('admin', '/dashboard/training-planner'), true)
  assert.equal(roles.canAccessPath('instructor', '/dashboard/training-planner'), false)
  assert.equal(roles.canAccessPath('member', '/dashboard/training-planner'), false)
  assert.equal(roles.canAccessPath('guardian', '/dashboard/training-planner'), false)
  assert.equal(roles.canAccessPath('adult_member', '/dashboard/training-planner'), false)
})

check('사이드바 메뉴는 admin 역할에만 노출', () => {
  const item = menu.SIDEBAR_MENU_ITEMS.find((i: any) => i.id === '/dashboard/training-planner')
  assert.ok(item, '메뉴 항목 존재')
  assert.deepEqual(item.roles, ['admin'])
  assert.equal(item.url, '/dashboard/training-planner')
  const adminOrder = menu.getDefaultSidebarMenuOrder('admin')
  assert.ok(adminOrder.includes('/dashboard/training-planner'))
  const instructorOrder = menu.getDefaultSidebarMenuOrder('instructor')
  assert.ok(!instructorOrder.includes('/dashboard/training-planner'))
  const adminItems = menu.orderSidebarMenuItems('admin', adminOrder)
  assert.ok(adminItems.some((i: any) => i.id === '/dashboard/training-planner'))
})

check('페이지는 서버에서 requireRole([admin]) 로 막고, DB 를 수정하지 않는다', () => {
  const page = readFileSync(path.join(root, 'app/dashboard/training-planner/page.tsx'), 'utf8')
  assert.ok(page.includes("requireRole(['admin'])"))
  assert.ok(!/\.update\(|\.insert\(|\.delete\(|\.upsert\(|rpc\(/.test(page))
  const client = readFileSync(path.join(root, 'components/training-planner/training-planner-app.tsx'), 'utf8')
  assert.ok(!/supabase|\.update\(|\.insert\(/.test(client))
})

check('공개 페이지(/pace 등)에 생성기 링크가 노출되지 않는다', () => {
  const pace = readFileSync(path.join(root, 'app/pace/page.tsx'), 'utf8')
  assert.ok(!pace.includes('training-planner'))
  const pub = readFileSync(path.join(root, 'app/page.tsx'), 'utf8')
  assert.ok(!pub.includes('training-planner'))
})

/* ---------------------------------------------------------------- */
console.log('\n[7] 내보내기 · 분석 근거')
/* ---------------------------------------------------------------- */

check('카톡 복사 텍스트 · 월간 텍스트 · CSV', () => {
  const plan = planner.buildTrainingPlan({ ...baseInput, duration: '2m' })
  const weekText = exporter.buildWeekCopyText(plan, 1)
  assert.ok(weekText.includes('1주차'))
  assert.ok(weekText.includes('■ 월'))
  assert.ok(weekText.includes('페이스:'))
  const monthText = exporter.buildMonthCopyText(plan, 1)
  assert.ok(monthText.includes('1개월차'))
  const csv = exporter.buildPlanCsv(plan)
  assert.ok(csv.startsWith('\ufeff'))
  const lines = csv.trim().split('\r\n')
  assert.equal(lines[0].split(',').length, 16)
  assert.ok(lines[0].startsWith('회원,개월차,주차'))
  assert.ok(lines[1].startsWith('테스트회원,'))
  assert.equal(lines.length, 1 + plan.weeks.length * 7)
  assert.ok(exporter.buildPlanFileName(plan).includes('원스텝_맞춤훈련_테스트회원'))
})

check('62개 엑셀 분석 근거: 파일 62 · 고유 58 · 시리즈 3개 · 코칭 규칙 10개', () => {
  assert.equal(patterns.PLANNER_SOURCE_TOTALS.files, 62)
  assert.equal(patterns.PLANNER_SOURCE_TOTALS.uniqueContents, 58)
  const sum = patterns.PLANNER_SOURCE_SERIES.reduce((a: number, s: any) => a + s.files, 0)
  assert.equal(sum, 62)
  assert.equal(patterns.ONESTEP_COACHING_RULES.length, 10)
  const sumUnique = patterns.PLANNER_SOURCE_SERIES.reduce((a: number, s: any) => a + s.uniqueContents, 0)
  assert.equal(sumUnique, 58)
})

check('포인트 훈련 요일 정규화 (1개면 주말 추가 · 4개면 3개로 제한)', () => {
  assert.deepEqual(planner.normalizePointDays(['목']), ['목', '일'])
  assert.deepEqual(planner.normalizePointDays(['일']), ['토', '일'])
  assert.deepEqual(planner.normalizePointDays(['월', '화', '목', '일']), ['월', '화', '목'])
  assert.deepEqual(planner.normalizePointDays([]), ['목', '일'])
})

check('시작일 기본값: 오늘 이후 가장 가까운 월요일', () => {
  assert.equal(planner.nextMondayFrom('2026-12-27'), '2026-12-28') // 일 → 다음 날 월
  assert.equal(planner.nextMondayFrom('2026-12-28'), '2026-12-28') // 월 → 당일
  assert.equal(planner.nextMondayFrom('2026-12-30'), '2027-01-04') // 수 → 다음 주 월
})

/* ---------------------------------------------------------------- */
console.log('\n[8] 스타일 엑셀(.xlsx) 내보내기 — v2 초간결 4시트')

const cellText = (v: any): string => {
  if (v == null) return ''
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((r: any) => r.text).join('')
    if ('result' in v) return String(v.result ?? '')
    if ('text' in v) return String(v.text ?? '')
    return ''
  }
  return String(v)
}
const sheetText = (ws: any): string => {
  const parts: string[] = []
  ws.eachRow({ includeEmpty: false }, (row: any) => {
    row.eachCell({ includeEmpty: false }, (cell: any) => parts.push(cellText(cell.value)))
  })
  return parts.join('\n')
}
const fillOf = (cell: any): string => String(cell.fill?.fgColor?.argb ?? cell.fill?.bgColor?.argb ?? '').toUpperCase()
const argbEnds = (cell: any, hex: string): boolean => fillOf(cell).endsWith(hex.toUpperCase())
const rowHeightSum = (ws: any, from: number, to: number): number => {
  let h = 0
  for (let i = from; i <= to; i += 1) h += Number(ws.getRow(i).height ?? 15)
  return h
}

const xlsxPlan = planner.buildTrainingPlan({
  ...baseInput,
  currentDistance: 'half',
  currentSeconds: 1 * 3600 + 45 * 60,
})
const xlsxBuf = await xlsxExporter.buildPlanXlsxArrayBuffer(xlsxPlan, { generatedAt: '2026-12-27' })
const ExcelJSMod: any = await import('exceljs')
const ExcelJSLib = ExcelJSMod.default ?? ExcelJSMod
const xlsxWb = new ExcelJSLib.Workbook()
await xlsxWb.xlsx.load(Buffer.from(xlsxBuf))
const xlsxSummary = xlsxWb.worksheets[0]
const xlsxWeekly = xlsxWb.worksheets[1]
const xlsxDetail = xlsxWb.worksheets[2]
const xlsxGuide = xlsxWb.worksheets[3]

const shortPlan = planner.buildTrainingPlan({ ...baseInput, duration: '1m', currentDistance: null, currentSeconds: null })
const shortBuf = await xlsxExporter.buildPlanXlsxArrayBuffer(shortPlan, { generatedAt: '2026-12-27' })
const shortWb = new ExcelJSLib.Workbook()
await shortWb.xlsx.load(Buffer.from(shortBuf))

check('.xlsx 파일명 · 4개 시트(요약 / 주간 스케줄 표 / 일간 상세 / 코칭 가이드) · 바이너리 생성', () => {
  const name = xlsxExporter.buildPlanXlsxFileName(xlsxPlan)
  assert.ok(name.endsWith('.xlsx'))
  assert.ok(name.includes('원스텝_맞춤훈련_테스트회원'))
  assert.deepEqual(
    xlsxWb.worksheets.map((w: any) => w.name),
    ['요약', '주간 스케줄 표', '일간 상세', '코칭 가이드'],
  )
  assert.ok(xlsxBuf.byteLength > 20000)
  assert.equal(xlsxExporter.PLAN_XLSX_MIME, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
})

check('요약 시트(v2): 배너 · 핵심 숫자 카드 4개 · 페이스 5구간 · 월별 목표·거리 표 · A4 세로 1페이지', () => {
  assert.equal(cellText(xlsxSummary.getCell('A1').value), '원스텝 맞춤 훈련 스케줄')
  assert.ok(argbEnds(xlsxSummary.getCell('A1'), '1D4ED8'))
  assert.equal(xlsxSummary.getCell('A1').font.bold, true)
  assert.ok(String(xlsxSummary.getCell('A1').font.color?.argb ?? '').toUpperCase().endsWith('FFFFFF'))
  assert.ok(argbEnds(xlsxSummary.getCell('A2'), '0284C7'))
  const txt = sheetText(xlsxSummary)
  const w = xlsxPlan.weight
  const v = xlsxPlan.vdot
  for (const needle of [
    '■ 핵심 요약',
    '목표 기록',
    '훈련 기간',
    '현재 → 목표 체중',
    '지수 갭 (VDOT)',
    '3:30:00',
    '6개월 · 26주',
    `${w.currentKg} → ${w.targetKg}kg`,
    `+${v.gap.toFixed(1)}`,
    `시작 ${v.startVdot.toFixed(1)} → 목표 ${v.endVdot.toFixed(1)}`,
    '■ 트레이닝 랩 페이스 (E · M · T · I · R)',
    'E · Easy',
    'M · Marathon',
    'T · Threshold',
    'I · Interval',
    'R · Repetition',
    '■ 월별 목표 · 거리',
    '월별 목표 · 거리',
    '기간',
    '단계',
    '평균 주간',
    '피크 주간',
    '월말 체중',
    '핵심 훈련',
    '1개월차',
    '6개월차',
  ]) {
    assert.ok(txt.includes(needle), `요약 시트에 '${needle}' 누락`)
  }
  // 복잡한 설명은 요약에서 제거되고 코칭 가이드로 이동
  for (const moved of [
    w.safeRateNote,
    w.rationale[0],
    xlsxPlan.months[0].focus,
    xlsxPlan.principles[0].title,
    '■ 심박 구간',
    'LT1 · 유산소 역치',
    'Z1 · 회복 조깅',
    '■ 원스텝 엑셀 62개 공통 코칭 원칙 10',
  ]) {
    assert.ok(!txt.includes(moved), `요약 시트에 긴 설명이 남아 있음: '${moved.slice(0, 24)}'`)
  }
  // 인쇄 설정: A4 세로 · 1페이지 고정
  assert.equal(xlsxSummary.pageSetup.orientation, 'portrait')
  assert.equal(Number(xlsxSummary.pageSetup.paperSize), 9)
  assert.equal(xlsxSummary.pageSetup.fitToPage, true)
  assert.equal(Number(xlsxSummary.pageSetup.fitToWidth), 1)
  assert.equal(Number(xlsxSummary.pageSetup.fitToHeight), 1)
  // A4 세로 인쇄 영역(약 770pt) 안에 들어가는 높이
  assert.ok(rowHeightSum(xlsxSummary, 1, xlsxSummary.rowCount) <= 800, '요약 시트가 1페이지 높이를 초과')
})

check('주간 스케줄 표(v2): 초간결 3~4줄 셀 · 슬림 행 높이 · 6주 이상 1페이지 · 파스텔 배경', () => {
  // 배너 + 범례
  assert.equal(cellText(xlsxWeekly.getCell('A1').value), '원스텝 맞춤 훈련 · 주간 스케줄 표')
  assert.ok(argbEnds(xlsxWeekly.getCell('A1'), '1D4ED8'))
  assert.ok(cellText(xlsxWeekly.getCell('A3').value).includes('색상 범례'))
  // 범례 7종 색상
  const legend: Array<[string, string]> = [
    ['C3', 'F1F5F9'],
    ['D3', 'E0F2FE'],
    ['E3', 'FEF3C7'],
    ['F3', 'DCFCE7'],
    ['G3', 'EDE9FE'],
    ['H3', 'CCFBF1'],
    ['I3', '1D4ED8'],
  ]
  for (const [addr, hex] of legend) {
    assert.ok(argbEnds(xlsxWeekly.getCell(addr), hex), `범례 ${addr} 색상 ${hex} 불일치`)
  }
  assert.ok(cellText(xlsxWeekly.getCell('E3').value).includes('포인트'))
  assert.ok(cellText(xlsxWeekly.getCell('G3').value).includes('보강'))
  assert.ok(cellText(xlsxWeekly.getCell('H3').value).includes('디로딩'))
  assert.ok(cellText(xlsxWeekly.getCell('I3').value).includes('RACE DAY'))
  // 헤더 행: 주차/주간/월~일
  assert.ok(cellText(xlsxWeekly.getCell('A4').value).includes('주차'))
  assert.ok(cellText(xlsxWeekly.getCell('B4').value).includes('주간 거리'))
  const days = ['월', '화', '수', '목', '금', '토', '일']
  days.forEach((d, i) => {
    assert.equal(cellText(xlsxWeekly.getCell(4, 3 + i).value), d)
  })
  // 틀 고정 + 인쇄: A4 가로 · 1페이지 너비 · 상단 4행 반복
  const view: any = xlsxWeekly.views[0]
  assert.equal(view.state, 'frozen')
  assert.equal(Number(view.ySplit), 4)
  assert.equal(Number(view.xSplit), 2)
  assert.equal(xlsxWeekly.pageSetup.orientation, 'landscape')
  assert.equal(Number(xlsxWeekly.pageSetup.paperSize), 9)
  assert.equal(xlsxWeekly.pageSetup.fitToPage, true)
  assert.equal(Number(xlsxWeekly.pageSetup.fitToWidth), 1)
  assert.equal(xlsxWeekly.pageSetup.printTitlesRow, '1:4')
  assert.ok(Number(xlsxWeekly.getColumn(3).width) >= 18, '월 열 너비 부족')

  const kindFill: Record<string, string> = {
    rest: 'F1F5F9',
    recovery: 'F1F5F9',
    easy: 'E0F2FE',
    hills: 'FEF3C7',
    tempo: 'FEF3C7',
    threshold: 'FEF3C7',
    interval: 'FEF3C7',
    speed: 'FEF3C7',
    long: 'DCFCE7',
    race: '1D4ED8',
  }
  let dayCellCount = 0
  let deloadRow = -1
  let raceCell = ''
  let tagCells = 0
  let restMetricCells = 0
  xlsxPlan.weeks.forEach((week: any, wi: number) => {
    const row = 5 + wi
    assert.ok(cellText(xlsxWeekly.getCell(row, 1).value).includes(`${week.index}주차`), `${week.index}주차 라벨`)
    const rowH = Number(xlsxWeekly.getRow(row).height)
    assert.ok(rowH >= 44 && rowH <= 60, `${week.index}주차 슬림 행 높이 (${rowH})`)
    if (week.isDeload) {
      deloadRow = row
      assert.ok(argbEnds(xlsxWeekly.getCell(row, 1), 'CCFBF1'), '디로딩 주차 라벨 색')
    }
    for (const d of week.days) {
      const col = 3 + days.indexOf(d.weekday)
      const cell = xlsxWeekly.getCell(row, col)
      const text = cellText(cell.value)
      const lines = text.split('\n')
      assert.ok(lines.length >= 3 && lines.length <= 4, `${d.date} 셀은 3~4줄 (${lines.length}줄: ${JSON.stringify(text)})`)
      assert.ok(!text.includes('※'), `${d.date} 셀에 ※ 주의사항 금지`)
      assert.ok(!text.includes('심박'), `${d.date} 셀에 심박 설명 금지`)
      assert.ok(text.length <= 64, `${d.date} 셀 텍스트 과다 (${text.length}자)`)
      assert.ok(lines[0].includes(`${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))}`), `${d.date} 날짜 라벨`)
      assert.ok(lines.some((ln: string) => ln.includes('+ 보강')) === Boolean(d.strength), `${d.date} 보강 태그`)
      if (text.includes('+ 보강') || text.includes('+ 스트라이드') || text.includes('+ 후반')) tagCells += 1
      if (text.includes('가벼운 회복')) restMetricCells += 1
      assert.ok(argbEnds(cell, kindFill[d.kind]), `${d.date} ${d.kind} 배경색`)
      assert.equal(cell.alignment?.wrapText, true, `${d.date} 줄바꿈`)
      // 둘째 줄 = 굵고 큰 훈련명 (10pt 이상)
      const headRun = cell.value?.richText?.find((run: any) => run.text.includes(d.kind === 'race' ? '★' : lines[1]))
      if (headRun) assert.ok(Number(headRun.font?.size ?? 0) >= 10, `${d.date} 훈련명 글씨 크기`)
      if (d.isRace) raceCell = `${row}:${col}`
      dayCellCount += 1
    }
  })
  assert.equal(dayCellCount, xlsxPlan.weeks.length * 7)
  assert.ok(deloadRow > 0, '디로딩 주차 존재')
  assert.ok(tagCells > 0 && restMetricCells > 0)
  assert.ok(raceCell !== '')
  const [raceRow, raceCol] = raceCell.split(':').map(Number)
  const raceDayCell = xlsxWeekly.getCell(raceRow, raceCol)
  assert.ok(argbEnds(raceDayCell, '1D4ED8'), 'RACE DAY 진한 블루')
  assert.ok(cellText(raceDayCell.value).includes('★ 풀 마라톤'), 'RACE DAY 강조 훈련명')
  assert.ok(cellText(raceDayCell.value).includes('목표 '), 'RACE DAY 목표 페이스')
  // A4 가로 인쇄 영역(약 541pt)에 6주(헤더 4행 + 6주차)가 들어간다
  assert.ok(rowHeightSum(xlsxWeekly, 1, 4 + 6) <= 541, 'A4 가로 1장에 6주가 들어가지 않음')
  // 모든 행 높이가 엑셀 상한(409pt) 이하
  xlsxWeekly.eachRow((row: any) => {
    assert.ok((row.height ?? 15) <= 409, `행 ${row.number} 높이 상한 초과`)
  })
})

check('일간 상세: 헤더 · 틀 고정 · 자동 필터 · 줄무늬 배경 · 세부 세트/보강/코칭 메모 전문', () => {
  const header = [
    '개월차', '주차', '날짜', '요일', '단계', '주제', '구분', '훈련',
    '거리(km)', '시간(분)', '페이스', '심박', '메인 내용', '보강', '코칭 메모',
  ]
  header.forEach((h, i) => {
    assert.equal(cellText(xlsxDetail.getCell(3, i + 1).value), h)
    assert.ok(argbEnds(xlsxDetail.getCell(3, i + 1), '1D4ED8'))
  })
  assert.equal(xlsxDetail.rowCount, 3 + xlsxPlan.weeks.length * 7)
  const view: any = xlsxDetail.views[0]
  assert.equal(view.state, 'frozen')
  assert.equal(Number(view.ySplit), 3)
  assert.equal(Number(view.xSplit), 4)
  assert.ok(xlsxDetail.autoFilter, '자동 필터 없음')
  const af: any = xlsxDetail.autoFilter
  assert.equal(Number(af.from?.row ?? 3), 3)
  // 줄무늬: 1주차(홀수) 흰색 → 2주차(짝수) slate50
  assert.ok(argbEnds(xlsxDetail.getCell(4, 5), 'FFFFFF'), '1주차 줄무늬')
  assert.ok(argbEnds(xlsxDetail.getCell(11, 5), 'F8FAFC'), '2주차 줄무늬')
  // 구분 열(7) 유형별 파스텔: 1일차 easy
  assert.ok(argbEnds(xlsxDetail.getCell(4, 7), 'E0F2FE'))
  assert.equal(cellText(xlsxDetail.getCell(4, 7).value), '이지런')
  // 메인 내용·보강·코칭 메모 전문 수록
  const firstDay = xlsxPlan.weeks[0].days[0]
  assert.equal(cellText(xlsxDetail.getCell(4, 8).value), firstDay.title)
  assert.equal(cellText(xlsxDetail.getCell(4, 13).value), firstDay.main.join('\n'))
  assert.ok(firstDay.main.length > 1 && cellText(xlsxDetail.getCell(4, 13).value).includes('\n'), '메인 내용 여러 줄')
  assert.equal(cellText(xlsxDetail.getCell(4, 14).value), firstDay.strength)
  assert.ok(cellText(xlsxDetail.getCell(4, 15).value).startsWith('※ '), '코칭 메모 ※ 표기')
  assert.ok(cellText(xlsxDetail.getCell(4, 15).value).includes(firstDay.note.slice(0, 12)), '코칭 메모 전문')
  // 레이스 행
  let raceRow = -1
  for (let r = 4; r <= xlsxDetail.rowCount; r += 1) {
    if (cellText(xlsxDetail.getCell(r, 7).value) === '레이스') raceRow = r
  }
  assert.ok(raceRow > 0, '일간 상세 레이스 행')
  assert.ok(argbEnds(xlsxDetail.getCell(raceRow, 7), '1D4ED8'))
  assert.equal(xlsxDetail.pageSetup.orientation, 'landscape')
  assert.equal(xlsxDetail.pageSetup.fitToPage, true)
  assert.equal(Number(xlsxDetail.pageSetup.fitToWidth), 1)
  assert.equal(xlsxDetail.pageSetup.printTitlesRow, '1:3')
})

check('코칭 가이드(v2): 감량 근거 · 심박 7구간+LT1/LT2 · 페이스 활용법 · 원칙 10 · 대체 원칙 · 월간 코칭 포인트', () => {
  assert.equal(cellText(xlsxGuide.getCell('A1').value), '원스텝 맞춤 훈련 · 코칭 가이드')
  assert.ok(argbEnds(xlsxGuide.getCell('A1'), '1D4ED8'))
  const txt = sheetText(xlsxGuide)
  const w = xlsxPlan.weight
  for (const needle of [
    '■ 감량 · 체중 관리 근거',
    `상태   ${w.statusLabel}`,
    w.safeRateNote,
    w.rationale[0],
    w.rationale[w.rationale.length - 1],
    '월별 체중 목표',
    '■ 심박 구간',
    ...xlsxPlan.hr.zones.map((z: any) => z.name),
    'LT1 · 유산소 역치',
    'LT2 · 젖산 역치',
    '■ 트레이닝 랩 페이스 활용법 (E · M · T · I · R)',
    '회복 · 유산소 베이스',
    '■ 원스텝 엑셀 62개 공통 코칭 원칙 10',
    ...xlsxPlan.principles.map((p: any) => p.title),
    xlsxPlan.principles[0].detail,
    '■ 부상 · 근육통 · 날씨 대체 원칙',
    '비 오는 날',
    '추운 날',
    '매우 더운 날',
    '■ 월간 코칭 포인트 · 핵심 훈련',
    xlsxPlan.months[0].focus,
    xlsxPlan.months[xlsxPlan.months.length - 1].keySessions[0],
    `파일 ${xlsxPlan.sourceTotals.files}개`,
  ]) {
    assert.ok(txt.includes(needle), `코칭 가이드에 '${needle.slice(0, 30)}' 누락`)
  }
  assert.equal(xlsxGuide.pageSetup.orientation, 'portrait')
  assert.equal(Number(xlsxGuide.pageSetup.paperSize), 9)
  assert.equal(xlsxGuide.pageSetup.fitToPage, true)
  assert.equal(Number(xlsxGuide.pageSetup.fitToWidth), 1)
  assert.equal(Number(xlsxGuide.pageSetup.fitToHeight), 0)
})

check('1개월 · 현재 기록 미입력 스케줄도 오류 없이 생성(시작 페이스 열 없음)', () => {
  assert.ok(shortBuf.byteLength > 15000)
  const txt = sheetText(shortWb.worksheets[0])
  assert.ok(txt.includes('1개월차'))
  assert.ok(!txt.includes('2개월차'))
  assert.ok(!txt.includes('시작 페이스'), '갭 없음이면 시작 페이스 열 없음')
  assert.equal(shortWb.worksheets[1].rowCount, 4 + shortPlan.weeksCount + 1) // 배너·범례·헤더 4행 + 4주 + 꼬리말
})

check('xlsx 모듈은 순수 클라이언트 계산 · exceljs 는 동적 import · 버튼 UI 정리', () => {
  const mod = readFileSync(path.join(root, 'lib/training-planner-xlsx.ts'), 'utf8')
  assert.ok(/import\(\s*['"]exceljs['"]\s*\)/.test(mod), 'exceljs 동적 import 누락')
  const runtimeOnly = mod
    .split('\n')
    .filter((line) => !/^\s*import type\b/.test(line))
    .join('\n')
  assert.ok(!/from\s+['"]exceljs['"]/.test(runtimeOnly), 'exceljs 정적 import 금지')
  assert.ok(!/supabase|fetch\(|\/api\//.test(mod), 'xlsx 모듈에 서버 호출 금지')
  const app = readFileSync(path.join(root, 'components/training-planner/training-planner-app.tsx'), 'utf8')
  assert.ok(/import\(\s*['"]@\/lib\/training-planner-xlsx['"]\s*\)/.test(app), '클라이언트 동적 import')
  assert.ok(!/from\s+['"]@\/lib\/training-planner-xlsx['"]/.test(app), 'xlsx 모듈 정적 import 금지')
  assert.ok(app.includes('data-testid="download-xlsx"'))
  assert.ok(app.includes('엑셀(.xlsx) 다운로드'))
  assert.ok(app.includes('data-testid="download-csv"'))
})

console.log(`\n✅ training-planner 검증 ${passed}개 통과`)

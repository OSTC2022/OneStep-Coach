import type { AdminSettings } from './config'
import { addDays, diffDays, mondayOf } from './format'
import { EVENT_DISTANCE_M, pickReferenceRecord, riegelTime } from './pace'
import type { GoalEvent, MemberProfile, TrainingPhase } from './types'

type PhaseWeeks = Partial<Record<TrainingPhase, number>>

/** 기간별 주기 배분 (Race 주 1주 포함, Recovery 는 대회 이후 별도) */
const PHASE_TABLE: Record<number, PhaseWeeks> = {
  4: { Build: 1, Specific: 1, Taper: 1, Race: 1 },
  8: { Base: 1, Build: 2, Specific: 2, Peak: 1, Taper: 1, Race: 1 },
  10: { Base: 2, Build: 3, Specific: 2, Peak: 1, Taper: 1, Race: 1 },
  12: { Base: 3, Build: 3, Specific: 3, Peak: 1, Taper: 1, Race: 1 },
  16: { Base: 4, Build: 5, Specific: 4, Peak: 1, Taper: 1, Race: 1 },
  20: { Base: 6, Build: 6, Specific: 5, Peak: 1, Taper: 1, Race: 1 },
}

const PHASE_ORDER: TrainingPhase[] = ['Base', 'Build', 'Specific', 'Peak', 'Taper', 'Race']
const RECOVERY_WEEKS = 2

export type RaceWeek = { index: number; weekStart: string; phase: TrainingPhase }

export type RacePlan = {
  raceDate: string
  weeksUntilRace: number
  /** 선택된 계획 기간(4/8/10/12/16/20) */
  planWeeks: number
  planStart: string
  weeks: RaceWeek[]
  recoveryWeeks: RaceWeek[]
  /** 대회가 4주 미만으로 남아 압축 계획인 경우 */
  compressed: boolean
  feasibility: { level: 'ok' | 'caution' | 'review'; reasons: string[] }
}

export function pickPlanWeeks(weeksUntilRace: number, supported: number[]): number {
  const sorted = [...supported].sort((a, b) => a - b)
  const fit = sorted.filter((w) => w <= weeksUntilRace)
  return fit.length > 0 ? fit[fit.length - 1] : sorted[0]
}

function buildPhaseWeeks(planWeeks: number, event: GoalEvent | undefined): PhaseWeeks {
  const table = { ...(PHASE_TABLE[planWeeks] ?? PHASE_TABLE[4]) }
  // 풀코스는 테이퍼 2주 (12주 이상)
  if (event === 'FULL MARATHON' && planWeeks >= 12 && table.Specific && table.Specific > 1) {
    table.Taper = 2
    table.Specific -= 1
  }
  return table
}

/** 회원의 목표 대회일 기준 개별 훈련 주기 계산 */
export function planRace(
  member: MemberProfile,
  settings: AdminSettings,
  today: string,
): RacePlan | null {
  const raceDate = member.goal.raceDate
  if (!raceDate) return null
  const daysLeft = diffDays(raceDate, today)
  if (daysLeft < 0) return null

  const weeksUntilRace = Math.floor(daysLeft / 7)
  const planWeeks = pickPlanWeeks(weeksUntilRace, settings.race.supportedWeeks)
  const compressed = weeksUntilRace < Math.min(...settings.race.supportedWeeks)
  const raceMonday = mondayOf(raceDate)
  const planStart = addDays(raceMonday, -(planWeeks - 1) * 7)

  const phaseWeeks = buildPhaseWeeks(planWeeks, member.goal.event)
  const weeks: RaceWeek[] = []
  let index = 0
  for (const phase of PHASE_ORDER) {
    const count = phaseWeeks[phase] ?? 0
    for (let i = 0; i < count; i += 1) {
      weeks.push({ index, weekStart: addDays(planStart, index * 7), phase })
      index += 1
    }
  }
  const recoveryWeeks: RaceWeek[] = Array.from({ length: RECOVERY_WEEKS }, (_, i) => ({
    index: planWeeks + i,
    weekStart: addDays(raceMonday, (i + 1) * 7),
    phase: 'Recovery' as TrainingPhase,
  }))

  return {
    raceDate,
    weeksUntilRace,
    planWeeks,
    planStart,
    weeks,
    recoveryWeeks,
    compressed,
    feasibility: assessFeasibility(member, settings, today, weeksUntilRace),
  }
}

export function phaseOnDate(plan: RacePlan | null, date: string): TrainingPhase | null {
  if (!plan) return null
  const monday = mondayOf(date)
  const all = [...plan.weeks, ...plan.recoveryWeeks]
  const week = all.find((w) => w.weekStart === monday)
  if (week) return week.phase
  if (monday < plan.planStart) return 'Base'
  return null
}

/** 무리한 목표·준비 기간 부족 판단 → 코치 확인 대상 */
export function assessFeasibility(
  member: MemberProfile,
  settings: AdminSettings,
  today: string,
  weeksUntilRace: number,
): RacePlan['feasibility'] {
  const reasons: string[] = []
  let level: 'ok' | 'caution' | 'review' = 'ok'
  const raise = (next: 'caution' | 'review') => {
    if (next === 'review' || level === 'ok') level = next
  }
  const event = member.goal.event
  if (!event || event === 'FITNESS' || event === 'WEIGHT MANAGEMENT') {
    return { level, reasons: ['기록 목표 종목이 아니어서 준비 기간 평가를 생략했습니다.'] }
  }

  const minWeeks = settings.race.minWeeksByEvent[event]
  if (weeksUntilRace < minWeeks) {
    reasons.push(`${event} 권장 준비 ${minWeeks}주 대비 ${weeksUntilRace}주 남음 — 준비 기간 부족`)
    raise('review')
  }

  const minKm = settings.race.minWeeklyKmByEvent[event]
  if (member.avgWeeklyKm4w == null) {
    reasons.push('최근 4주 마일리지 미입력 — 준비도 평가 불가')
    raise('caution')
  } else if (member.avgWeeklyKm4w < minKm) {
    reasons.push(`주 ${member.avgWeeklyKm4w}km 로 ${event} 권장 최소 ${minKm}km 미만`)
    raise(weeksUntilRace < minWeeks ? 'review' : 'caution')
  }

  const ref = pickReferenceRecord(member, settings, today)
  const distance = EVENT_DISTANCE_M[event]
  const goal = member.goal.goalTimeSec
  if (!goal) {
    reasons.push('목표 기록 미입력 — 목표 달성 가능성 평가 불가')
    raise('caution')
  } else if (!ref || !distance) {
    reasons.push('유효한 기록이 없어 목표 달성 가능성을 평가할 수 없습니다.')
    raise('review')
  } else {
    const predicted = riegelTime(ref.distanceM, ref.timeSec, distance)
    const improvementPct = ((predicted - goal) / predicted) * 100
    const allowed = Math.min(
      settings.race.maxImprovementPct,
      Math.max(0, weeksUntilRace) * settings.race.improvementPctPerWeek,
    )
    if (improvementPct > allowed) {
      reasons.push(
        `현재 능력 예상 대비 ${improvementPct.toFixed(1)}% 단축 필요 (허용 ${allowed.toFixed(1)}%) — 무리한 목표 가능성`,
      )
      raise('review')
    }
  }
  if (reasons.length === 0) reasons.push('준비 기간·훈련량·목표가 현재 능력 범위 안입니다.')
  return { level, reasons }
}

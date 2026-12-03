import { analyzeCondition } from './condition'
import { classifyMember } from './classification'
import type { AdminSettings } from './config'
import { diffDays } from './format'
import type { OutboundMessage } from './messaging'
import { computePaceTable, type PaceTableResult } from './pace'
import { planRace, type RacePlan } from './phases'
import type {
  ClassificationResult,
  ConditionAnalysis,
  MemberHealth,
  MemberProfile,
  MemberWeeklySchedule,
  TrainingLog,
} from './types'

export type MemberOverview = {
  member: MemberProfile
  classification: ClassificationResult
  analysis: ConditionAnalysis
  pace: PaceTableResult
  race: RacePlan | null
  health: MemberHealth
  healthReasons: string[]
  needsCoach: boolean
  adjustTarget: boolean
  hasPain: boolean
  /** 최근 14일 훈련 기록 없음 */
  unregistered: boolean
}

export const HEALTH_LABELS: Record<MemberHealth, string> = {
  green: '정상 관리',
  yellow: '훈련 조정 검토',
  red: '코치 확인 필요',
  gray: '데이터 부족/미등록',
}

export function buildOverview(
  member: MemberProfile,
  logs: TrainingLog[],
  settings: AdminSettings,
  today: string,
): MemberOverview {
  const memberLogs = logs.filter((l) => l.memberId === member.id)
  const classification = classifyMember(member, memberLogs, settings, today)
  const analysis = analyzeCondition({ member, logs: memberLogs, today, settings })
  const pace = computePaceTable(member, settings, today)
  const race = planRace(member, settings, today)

  const reasons: string[] = []
  const hasPain = analysis.signals.some((s) => s.code === 'pain')
  const recent14 = memberLogs.some((l) => diffDays(today, l.date) <= 14 && diffDays(today, l.date) >= 0)
  const unregistered = !recent14

  let red = false
  let yellow = false
  let gray = false

  if (analysis.status === 'coach_review' || analysis.status === 'rest') {
    red = true
    reasons.push(...analysis.reasons)
  }
  if (race?.feasibility.level === 'review') {
    red = true
    reasons.push(...race.feasibility.reasons.filter((r) => !r.startsWith('준비 기간·훈련량')))
  }
  if (!pace.ok) {
    gray = true
    reasons.push(pace.reason)
  } else if (pace.table.confidence === 'low') {
    red = true
    reasons.push('기록 신뢰도가 낮아 코치 확인이 필요합니다.')
  } else if (pace.table.confidence === 'medium') {
    reasons.push('PB 기준 페이스(측정 날짜 미상)')
  }
  if (!classification.volumeLevel) {
    gray = gray || !pace.ok
    reasons.push('훈련량 수준 미분류(최근 4주 마일리지 미입력)')
  }
  if (
    analysis.status === 'reduce_volume' ||
    analysis.status === 'reduce_intensity' ||
    analysis.status === 'recovery'
  ) {
    yellow = true
    reasons.push(...analysis.reasons)
  }
  if (race?.feasibility.level === 'caution') {
    yellow = true
    reasons.push(...race.feasibility.reasons)
  }
  if (unregistered && memberLogs.length > 0) {
    yellow = true
    reasons.push('최근 14일 훈련 기록이 없습니다.')
  }

  const health: MemberHealth = red ? 'red' : gray ? 'gray' : yellow ? 'yellow' : 'green'
  const adjustTarget = ['reduce_volume', 'reduce_intensity', 'recovery', 'rest'].includes(
    analysis.status,
  )

  return {
    member,
    classification,
    analysis,
    pace,
    race,
    health,
    healthReasons: [...new Set(reasons)],
    needsCoach: red,
    adjustTarget,
    hasPain,
    unregistered,
  }
}

export type DashboardStats = {
  totalMembers: number
  todayPlanned: number
  todayCompleted: number
  avgWeeklyCompletionPct: number | null
  avgWeeklyKm: number | null
  unregistered: number
  adjustTargets: number
  painReports: number
  coachReview: number
  upcomingRaces: number
  messagePreview: { scheduled: number; sentMock: number; failed: number; draft: number }
  health: Record<MemberHealth, number>
}

export function buildDashboardStats(input: {
  overviews: MemberOverview[]
  schedules: MemberWeeklySchedule[]
  logs: TrainingLog[]
  outbox: OutboundMessage[]
  today: string
  todayDayIndex: number
}): DashboardStats {
  const { overviews, schedules, logs, outbox, today, todayDayIndex } = input
  const health: Record<MemberHealth, number> = { green: 0, yellow: 0, red: 0, gray: 0 }
  for (const o of overviews) health[o.health] += 1

  const planned = new Set(
    schedules
      .filter((s) => s.days.some((d) => d.day === todayDayIndex && d.workout && d.workout.type !== 'REST'))
      .map((s) => s.memberId),
  )
  const todayDone = new Set(
    logs.filter((l) => l.date === today && l.completed).map((l) => l.memberId),
  )

  const last7 = logs.filter((l) => diffDays(today, l.date) >= 0 && diffDays(today, l.date) < 7)
  const completionByMember: number[] = []
  const kmByMember: number[] = []
  for (const o of overviews) {
    const mine = last7.filter((l) => l.memberId === o.member.id)
    if (mine.length > 0) {
      completionByMember.push(mine.filter((l) => l.completed).length / mine.length)
      kmByMember.push(mine.filter((l) => l.completed).reduce((s, l) => s + (l.distanceKm ?? 0), 0))
    }
  }
  const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)
  const completion = avg(completionByMember)
  const km = avg(kmByMember)

  return {
    totalMembers: overviews.length,
    todayPlanned: planned.size,
    todayCompleted: [...planned].filter((id) => todayDone.has(id)).length,
    avgWeeklyCompletionPct: completion == null ? null : Math.round(completion * 100),
    avgWeeklyKm: km == null ? null : Math.round(km * 10) / 10,
    unregistered: overviews.filter((o) => o.unregistered).length,
    adjustTargets: overviews.filter((o) => o.adjustTarget).length,
    painReports: overviews.filter((o) => o.hasPain).length,
    coachReview: overviews.filter((o) => o.needsCoach).length,
    upcomingRaces: overviews.filter((o) => o.race && o.race.weeksUntilRace <= 20).length,
    messagePreview: {
      scheduled: outbox.filter((m) => m.status === 'scheduled' || m.status === 'retry_pending').length,
      sentMock: outbox.filter((m) => m.status === 'sent_mock').length,
      failed: outbox.filter((m) => m.status === 'failed').length,
      draft: outbox.filter((m) => m.status === 'draft').length,
    },
    health,
  }
}

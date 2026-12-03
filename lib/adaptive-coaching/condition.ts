import type { AdminSettings } from './config'
import { diffDays } from './format'
import type {
  AdjustmentStatus,
  ConditionAnalysis,
  ConditionSignal,
  MemberProfile,
  TrainingLog,
} from './types'
import { isHardType, isNonRunType } from './workout-meta'

const SEVERITY_RANK: Record<AdjustmentStatus, number> = {
  maintain: 0,
  reduce_volume: 1,
  reduce_intensity: 2,
  recovery: 3,
  rest: 4,
  coach_review: 5,
}

export const ADJUSTMENT_LABELS: Record<AdjustmentStatus, string> = {
  maintain: '기존 훈련 유지',
  reduce_volume: '훈련량 감소 제안',
  reduce_intensity: '강도 감소 제안',
  recovery: '회복 훈련 제안',
  rest: '휴식 권장',
  coach_review: '코치 확인 필요',
}

const avg = (values: number[]) =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length

/**
 * 훈련 결과·컨디션 분석. 결과는 "제안"이며 실제 변경은 관리자 승인으로만 반영된다.
 * 수행률이 높다는 이유만으로 강도를 올리지 않는다.
 */
export function analyzeCondition(input: {
  member: MemberProfile
  logs: TrainingLog[]
  today: string
  settings: AdminSettings
}): ConditionAnalysis {
  const { member, today, settings } = input
  const logs = input.logs
    .filter((l) => l.memberId === member.id && diffDays(today, l.date) >= 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  const signals: ConditionSignal[] = []
  let status: AdjustmentStatus = 'maintain'
  let blockHigh = false
  const raise = (next: AdjustmentStatus) => {
    if (SEVERITY_RANK[next] > SEVERITY_RANK[status]) status = next
  }

  // 1) 통증
  const recentPainLog = logs.filter((l) => diffDays(today, l.date) <= 7).some((l) => l.pain)
  if (member.condition.pain || recentPainLog) {
    const area = member.condition.painArea ? ` (${member.condition.painArea})` : ''
    signals.push({
      code: 'pain',
      severity: 'danger',
      message: `통증 보고${area} — 고강도 자동 배정을 보류하고 코치 확인이 필요합니다.`,
    })
    blockHigh = settings.safety.blockHardOnPain
    raise('coach_review')
  }

  // 2) 데이터 부족/장기 미등록
  if (logs.length === 0) {
    signals.push({ code: 'no_data', severity: 'info', message: '훈련 기록이 없어 분석할 수 없습니다.' })
  } else {
    const last = logs.at(-1)!.date
    const gap = diffDays(today, last)
    if (gap >= 21) {
      signals.push({
        code: 'long_absence',
        severity: 'warn',
        message: `마지막 훈련 기록이 ${gap}일 전입니다. 복귀 프로그램 검토가 필요합니다.`,
      })
      raise('coach_review')
    }
  }

  // 3) 반복 실패 (최근 계획된 달리기 4회 중 2회 이상 미수행/RPE 9 이상)
  const planned = logs.filter((l) => !isNonRunType(l.planned)).slice(-4)
  const failures = planned.filter((l) => !l.completed || (l.rpe != null && l.rpe >= 9)).length
  if (planned.length >= 3 && failures >= 2) {
    signals.push({
      code: 'repeated_failure',
      severity: 'warn',
      message: `최근 ${planned.length}회 중 ${failures}회가 미완료이거나 매우 힘들었습니다(RPE ≥ 9).`,
    })
    raise('reduce_intensity')
  }

  // 4) 훈련량 급증: 최근 7일 vs 직전 21일 주평균
  const kmIn = (from: number, to: number) =>
    logs
      .filter((l) => {
        const d = diffDays(today, l.date)
        return d >= from && d < to && l.completed
      })
      .reduce((sum, l) => sum + (l.distanceKm ?? 0), 0)
  const last7 = kmIn(0, 7)
  const prev3wAvg = kmIn(7, 28) / 3
  if (prev3wAvg > 0 && last7 / prev3wAvg > settings.safety.weeklySpikeRatio) {
    signals.push({
      code: 'volume_spike',
      severity: 'warn',
      message: `최근 7일 ${last7.toFixed(1)}km 로 직전 3주 평균(${prev3wAvg.toFixed(1)}km)의 ${(last7 / prev3wAvg).toFixed(2)}배입니다.`,
    })
    raise('reduce_volume')
  }

  // 5) 고강도 집중
  const hardLast7 = logs.filter((l) => diffDays(today, l.date) < 7 && l.completed && isHardType(l.planned)).length
  if (hardLast7 >= settings.safety.hardPerWeekLimit) {
    signals.push({
      code: 'high_intensity_cluster',
      severity: 'warn',
      message: `최근 7일간 고강도 훈련 ${hardLast7}회 — 한도(${settings.safety.hardPerWeekLimit}회) 도달.`,
    })
    raise('reduce_intensity')
  }

  // 6) 지속 피로: 최근 5개 기록 평균 + 현재 입력값
  const recent5 = logs.slice(-5)
  const fatigues = recent5.map((l) => l.fatigue).filter((v): v is number => v != null)
  const sores = recent5.map((l) => l.soreness).filter((v): v is number => v != null)
  const sleeps = recent5.map((l) => l.sleepHours).filter((v): v is number => v != null)
  if (member.condition.fatigue != null) fatigues.push(member.condition.fatigue)
  if (member.condition.soreness != null) sores.push(member.condition.soreness)
  if (member.condition.sleepHours != null) sleeps.push(member.condition.sleepHours)
  const fAvg = avg(fatigues)
  const sAvg = avg(sores)
  const slAvg = avg(sleeps)
  const tiredScore = Math.max(fAvg ?? 0, sAvg ?? 0)
  if (tiredScore >= settings.safety.fatigueRestThreshold) {
    signals.push({
      code: 'persistent_fatigue',
      severity: 'danger',
      message: `피로/근육통 평균 ${tiredScore.toFixed(1)}/10 — 휴식을 권장합니다.`,
    })
    raise('rest')
  } else if (tiredScore >= settings.safety.fatigueRecoveryThreshold || (slAvg != null && slAvg < 5.5)) {
    const why =
      tiredScore >= settings.safety.fatigueRecoveryThreshold
        ? `피로/근육통 평균 ${tiredScore.toFixed(1)}/10`
        : `평균 수면 ${slAvg?.toFixed(1)}시간`
    signals.push({
      code: 'persistent_fatigue',
      severity: 'warn',
      message: `${why} — 회복 훈련을 제안합니다.`,
    })
    raise('recovery')
  }

  if (tiredScore >= settings.safety.fatigueRecoveryThreshold) blockHigh = true

  const reasons: string[] = signals.map((s) => s.message)
  const completion =
    member.condition.recentCompletion ??
    (planned.length ? planned.filter((l) => l.completed).length / planned.length : undefined)
  if (status === 'maintain' && completion != null && completion >= 0.9) {
    reasons.push(
      `수행률 ${Math.round(completion * 100)}% 로 양호하지만, 수행률만으로 강도를 자동 상향하지 않습니다.`,
    )
  }
  if (reasons.length === 0) reasons.push('특이 신호가 없어 기존 훈련을 유지합니다.')

  return { status, signals, blockHighIntensity: blockHigh, reasons }
}

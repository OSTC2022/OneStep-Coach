import { analyzeCondition } from './condition'
import { classifyMember } from './classification'
import type { AdminSettings } from './config'
import { formatPace, formatPaceRange, round } from './format'
import { computePaceTable } from './pace'
import { computeRepRecoverySec } from './recovery'
import {
  clamp,
  computeVolumeFactor,
  describeVolume,
  longRunCapKm,
} from './volume'
import {
  LONG_TYPES,
  isHardType,
  isNonRunType,
  isRepeatType,
} from './workout-meta'
import type {
  ClassificationResult,
  ConditionAnalysis,
  MemberProfile,
  PaceRange,
  PersonalWorkout,
  TrainingLog,
  TrainingPhase,
  WorkoutTemplate,
} from './types'

export type PrescribeContext = {
  member: MemberProfile
  logs: TrainingLog[]
  settings: AdminSettings
  today: string
  phase?: TrainingPhase | null
  classification?: ClassificationResult
  analysis?: ConditionAnalysis
}

const DEFAULT_WARMUP_MIN = 10
const DEFAULT_COOLDOWN_MIN = 8

export function minutesFromText(text: string, fallback: number): number {
  const m = /(\d+)\s*분/.exec(text)
  return m ? Number(m[1]) : fallback
}

const mid = (r: PaceRange) => (r.minSec + r.maxSec) / 2

function baseWorkout(template: WorkoutTemplate): PersonalWorkout {
  return {
    templateId: template.id,
    name: template.name,
    type: template.type,
    status: 'ready',
    rpe: template.rpe,
    warmup: template.warmup,
    cooldown: template.cooldown,
    coachComment: template.coachComment,
    reasons: [],
    flags: [],
  }
}

function blocked(template: WorkoutTemplate, reason: string, flag: string): PersonalWorkout {
  const w = baseWorkout(template)
  w.status = 'blocked'
  w.reasons.push(reason, '데이터가 부족해 자동 확정하지 않고 코치 확인 대상으로 분류했습니다.')
  w.flags.push(flag)
  return w
}

/** ONE STEP TRAINING ENGINE: 공통 템플릿 → 회원 개인 처방 */
export function prescribeWorkout(
  template: WorkoutTemplate,
  ctx: PrescribeContext,
): PersonalWorkout {
  const { member, settings, today } = ctx
  const classification =
    ctx.classification ?? classifyMember(member, ctx.logs, settings, today)
  const analysis =
    ctx.analysis ?? analyzeCondition({ member, logs: ctx.logs, today, settings })
  const type = template.type

  // ── 휴식·보조 훈련
  if (type === 'REST') {
    const w = baseWorkout(template)
    w.reasons.push('휴식일 — 개인 보정 없음')
    return w
  }
  if (isNonRunType(type)) {
    const w = baseWorkout(template)
    w.totalMinutes = template.main.durationMin
    w.reasons.push('보조 훈련 — 달리기 능력 보정 없이 템플릿 그대로 사용')
    if (analysis.signals.some((s) => s.code === 'pain')) {
      w.status = 'needs_review'
      w.flags.push('통증 보고: 동작 범위 코치 확인')
    }
    return w
  }

  // ── 필수 데이터 확인
  const level = classification.recordLevel
  if (!level) {
    return blocked(template, '기록 수준을 분류할 수 없습니다(유효한 기록 없음).', '기록 없음')
  }
  const paceResult = computePaceTable(member, settings, ctx.today)
  if (!paceResult.ok) return blocked(template, paceResult.reason, '기록 없음')
  const { table, reference } = paceResult

  const w = baseWorkout(template)
  const review: string[] = []
  w.reasons.push(
    `기록 수준 ${level}${classification.locked ? ' (코치 고정)' : ''} · ${table.basis}`,
  )
  if (table.confidence !== 'high') {
    review.push(`페이스 신뢰도 ${table.confidence === 'medium' ? '보통' : '낮음'}`)
    w.reasons.push(...table.notes)
  }
  if (reference.stale) review.push('최근 대회 기록이 오래됨')
  if (!classification.volumeLevel) review.push('훈련량 수준 미분류')
  if (template.applicableLevels.length > 0 && !template.applicableLevels.includes(level)) {
    review.push(`템플릿 적용 수준(${template.applicableLevels.join('/')}) 밖`)
  }
  if (
    ctx.phase &&
    template.applicablePhases.length > 0 &&
    !template.applicablePhases.includes(ctx.phase)
  ) {
    w.flags.push(`${ctx.phase} 주기에는 권장되지 않는 훈련`)
  }

  const fatigue = member.condition.fatigue
  const soreness = member.condition.soreness
  const hard = isHardType(type)

  // ── 안전 대체
  if (analysis.status === 'rest' && !hard) {
    // 일반 훈련도 휴식 권장 시에는 그대로 두되 코치 확인
    review.push('휴식 권장 상태')
  }
  if (hard && (analysis.blockHighIntensity || analysis.status === 'rest' || analysis.status === 'recovery')) {
    const pain = analysis.signals.some((s) => s.code === 'pain')
    const sub = baseWorkout(template)
    sub.status = pain ? 'needs_review' : 'substituted'
    if (pain) {
      sub.type = 'REST'
      sub.name = `${template.name} → 휴식(통증 확인)`
      sub.alternative = '통증 부위 확인 후 코치 승인 시 MOBILITY 또는 저강도 대체'
      sub.reasons.push('통증이 보고되어 고강도 자동 배정을 보류했습니다.')
      sub.flags.push('고강도 보류', '코치 확인 필요')
    } else {
      const easy = table.zones.recovery
      sub.type = 'RECOVERY RUN'
      sub.name = `${template.name} → 회복 조깅`
      sub.paceZone = 'recovery'
      sub.paceRange = easy
      sub.totalMinutes = 25
      sub.totalDistanceKm = round((25 * 60) / mid(easy), 0.1)
      sub.rpe = 3
      sub.alternative = '컨디션이 회복되면 원래 훈련으로 복귀'
      sub.reasons.push(
        `컨디션 신호(${analysis.reasons.join(' / ')})로 고강도를 회복 조깅으로 대체했습니다.`,
      )
      sub.flags.push('고강도 보류')
    }
    sub.reasons.unshift(...w.reasons)
    return sub
  }

  // ── 훈련량 배수
  const repeat = isRepeatType(type)
  const levelRule = settings.levelRules[level]
  const scaling = computeVolumeFactor({
    level,
    volumeLevel: classification.volumeLevel,
    phase: ctx.phase,
    fatigue,
    soreness,
    settings,
    levelFactor: repeat
      ? { label: `${level} 반복 배수`, factor: levelRule.repsScale }
      : undefined,
  })
  let factor = scaling.factor
  if (analysis.status === 'reduce_volume') {
    factor *= 0.8
    w.reasons.push('최근 훈련량 급증 신호 → 훈련량 ×0.80')
  }
  if (analysis.status === 'reduce_intensity' && hard) {
    factor *= 0.85
    w.reasons.push('반복 실패/고강도 집중 신호 → 고강도 훈련량 ×0.85, 페이스는 느린 쪽으로')
  }
  w.reasons.push(`훈련량 배수 ${factor.toFixed(2)} = ${describeVolume(scaling)}`)

  const zone = template.zone ?? settings.zoneByType[type]
  let range: PaceRange | undefined = zone ? table.zones[zone] : undefined
  if (analysis.status === 'reduce_intensity' && range) {
    range = { minSec: mid(range), maxSec: range.maxSec }
  }
  if (type === 'PROGRESSION RUN') {
    range = { minSec: table.zones.marathon.minSec, maxSec: table.zones.easy.maxSec }
  }
  if (type === 'HILL TRAINING') range = undefined
  w.paceZone = zone
  w.paceRange = range
  if (range && zone) {
    w.reasons.push(`${zone} 구간 ${formatPaceRange(range)} (5K 환산 ${formatPace(table.fiveKEquivalentSec / 5)}/km 기준)`)
  }
  if (type === 'HILL TRAINING') w.reasons.push('오르막 훈련은 페이스 대신 RPE 기준으로 수행')
  if (template.hrPctRange && member.maxHr) {
    w.hrRange = [
      Math.round(member.maxHr * template.hrPctRange[0]),
      Math.round(member.maxHr * template.hrPctRange[1]),
    ]
  } else if (template.hrPctRange && !member.maxHr) {
    w.flags.push('최대 심박수 미입력 — 심박 구간 생략')
  }

  const warmMin = minutesFromText(template.warmup, DEFAULT_WARMUP_MIN)
  const coolMin = minutesFromText(template.cooldown, DEFAULT_COOLDOWN_MIN)

  if (repeat) {
    const sets = Math.max(1, template.main.sets ?? 1)
    const baseReps = template.main.reps ?? 1
    w.sets = sets
    w.recoveryMode = template.main.repRecoveryMode

    if (levelRule.mode === 'run_walk') {
      const reps = clamp(Math.round(baseReps * factor * 2), 4, 12)
      const easy = table.zones.easy
      w.repTimeSec = 60
      w.reps = reps
      w.recoverySec = 90
      w.recoveryMode = 'walk'
      w.paceRange = easy
      w.paceZone = 'easy'
      w.alternative = '달리기 1분 + 걷기 90초 반복 (초보 기초 훈련)'
      w.totalMinutes = Math.round(reps * 2.5 + 5 + 5)
      w.totalDistanceKm = round((reps * 60) / mid(easy), 0.1)
      w.reasons.push(
        `STARTER 는 인터벌 대신 달리기/걷기 혼합: 1분 달리기 + 90초 걷기 × ${reps}회`,
      )
    } else {
      const baseRepM =
        template.main.repDistanceM ??
        (template.main.repTimeSec && range
          ? (template.main.repTimeSec / mid(range)) * 1000
          : undefined)
      if (!baseRepM && !template.main.repTimeSec) {
        return blocked(template, '템플릿에 반복 거리/시간이 없습니다.', '템플릿 오류')
      }
      const timeBased = !template.main.repDistanceM && Boolean(template.main.repTimeSec)
      let repM = baseRepM ?? 0
      let capped = false
      if (!timeBased && levelRule.repDistanceCapM && repM > levelRule.repDistanceCapM) {
        repM = levelRule.repDistanceCapM
        capped = true
        w.reasons.push(`${level} 반복 거리 상한 ${levelRule.repDistanceCapM}m 적용`)
      }
      let reps = Math.max(1, Math.round(baseReps * factor))
      const unitKm = timeBased
        ? (template.main.repTimeSec! / mid(range ?? { minSec: 300, maxSec: 300 })) // 시간 기반은 대략 거리
        : repM / 1000
      if (template.main.repTimeSec && timeBased) w.repTimeSec = template.main.repTimeSec
      else w.repDistanceM = Math.round(repM)

      if (template.maxVolumeKm) {
        const maxReps = Math.max(1, Math.floor(template.maxVolumeKm / (unitKm * sets)))
        if (reps > maxReps) {
          reps = maxReps
          w.reasons.push(`템플릿 최대 훈련량 ${template.maxVolumeKm}km 로 제한`)
        }
      }
      if (template.minVolumeKm && factor >= 1) {
        const minReps = Math.ceil(template.minVolumeKm / (unitKm * sets))
        if (reps < minReps) reps = minReps
      }
      w.reps = reps
      const repTimeSec = timeBased
        ? template.main.repTimeSec!
        : range
          ? (repM / 1000) * mid(range)
          : (repM / 1000) * mid(table.zones.interval) * 1.05
      const recovery = computeRepRecoverySec({
        repTimeSec,
        level,
        baselineSec: template.main.repRecoverySec,
        fatigue,
        settings,
      })
      w.recoverySec = recovery.seconds
      w.setRecoverySec = sets > 1 ? (template.main.setRecoverySec ?? 180) : undefined
      w.reasons.push(recovery.reason)
      if (capped) w.reasons.push(`반복 수 ${baseReps} → ${reps}회 (거리 상한 적용 후)`)
      else w.reasons.push(`반복 수 ${baseReps} → ${reps}회`)

      let mainSec =
        reps * sets * repTimeSec +
        Math.max(0, reps - 1) * sets * recovery.seconds +
        Math.max(0, sets - 1) * (w.setRecoverySec ?? 0)
      let totalMin = Math.round(mainSec / 60 + warmMin + coolMin)

      if (member.minutesPerDay && totalMin > member.minutesPerDay) {
        const before = reps
        while (reps > 1 && totalMin > member.minutesPerDay) {
          reps -= 1
          mainSec =
            reps * sets * repTimeSec +
            Math.max(0, reps - 1) * sets * recovery.seconds +
            Math.max(0, sets - 1) * (w.setRecoverySec ?? 0)
          totalMin = Math.round(mainSec / 60 + warmMin + coolMin)
        }
        w.reps = reps
        if (reps < before) {
          w.reasons.push(`하루 운동 가능 ${member.minutesPerDay}분에 맞춰 반복 ${before} → ${reps}회로 축소`)
        }
        if (totalMin > member.minutesPerDay) {
          w.flags.push(`운동 가능 시간(${member.minutesPerDay}분) 초과 예상 ${totalMin}분`)
          review.push('운동 가능 시간 초과')
        }
      }
      w.totalMinutes = totalMin
      w.totalDistanceKm = round(reps * sets * unitKm, 0.1)
    }
  } else {
    // 연속주
    const pace = range ? mid(range) : mid(table.zones.easy)
    let km: number
    let durationMin: number
    if (template.main.distanceKm) {
      km = template.main.distanceKm * factor
      durationMin = (km * pace) / 60
    } else {
      durationMin = (template.main.durationMin ?? 30) * factor
      km = (durationMin * 60) / pace
    }
    if (template.maxVolumeKm && km > template.maxVolumeKm) {
      km = template.maxVolumeKm
      w.reasons.push(`템플릿 최대 훈련량 ${template.maxVolumeKm}km 로 제한`)
    }
    if (template.minVolumeKm && factor >= 1 && km < template.minVolumeKm) km = template.minVolumeKm
    if (LONG_TYPES.has(type)) {
      const cap = longRunCapKm(member.longestRunKm, member.avgWeeklyKm4w, settings)
      if (cap == null) {
        review.push('최근 최장거리·주간 마일리지 미입력(롱런 상한 계산 불가)')
      } else if (km > cap) {
        w.reasons.push(
          `롱런 거리를 ${round(km, 0.1)}km → ${round(cap, 0.1)}km 로 제한 (최장거리 ×${settings.safety.longRunGrowthRatio}, 주간 40% 기준)`,
        )
        km = cap
      }
    }
    durationMin = (km * pace) / 60
    if (member.minutesPerDay) {
      const warmCool = hard ? warmMin + coolMin : 0
      const limit = member.minutesPerDay - warmCool
      if (durationMin > limit && limit > 0) {
        durationMin = limit
        km = (durationMin * 60) / pace
        w.reasons.push(`하루 운동 가능 ${member.minutesPerDay}분에 맞춰 시간 축소`)
      }
    }
    w.totalDistanceKm = round(km, 0.1)
    w.totalMinutes = Math.round(durationMin + (hard ? warmMin + coolMin : 0))
    w.reps = undefined
    w.reasons.push(`연속주 ${w.totalDistanceKm}km · ${w.totalMinutes}분`)
  }

  // 대체 훈련 안내
  if (!w.alternative) {
    w.alternative =
      hard || LONG_TYPES.has(type)
        ? '컨디션이 나쁜 날: EASY RUN 30~40분 또는 RECOVERY RUN'
        : '컨디션이 나쁜 날: 시간·거리 30% 축소'
  }

  if (review.length > 0) {
    w.status = 'needs_review'
    w.flags.push(...review.map((r) => `코치 확인: ${r}`))
  }
  return w
}

export function summarizeWorkout(w: PersonalWorkout): string {
  if (w.type === 'REST') return 'REST'
  const parts: string[] = []
  if (w.reps && (w.repDistanceM || w.repTimeSec)) {
    const unit = w.repDistanceM ? `${w.repDistanceM}m` : `${w.repTimeSec}초`
    parts.push(`${unit} × ${w.reps}회${w.sets && w.sets > 1 ? ` × ${w.sets}세트` : ''}`)
    if (w.recoverySec) parts.push(`회복 ${w.recoverySec}초`)
  } else if (w.totalDistanceKm) {
    parts.push(`${w.totalDistanceKm}km`)
  } else if (w.totalMinutes) {
    parts.push(`${w.totalMinutes}분`)
  }
  if (w.paceRange) parts.push(formatPaceRange(w.paceRange))
  if (w.status === 'blocked') return '처방 보류 (코치 확인)'
  return parts.join(' · ') || w.name
}

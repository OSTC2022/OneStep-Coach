import type { AdminSettings } from './config'
import { round } from './format'
import type { RecordLevel } from './types'

export type RecoveryResult = { seconds: number; reason: string }

/**
 * 반복 간 회복 시간.
 * 템플릿 기준 회복(INTERMEDIATE)이 있으면 수준 비율로 비례 보정하고,
 * 없으면 반복 시간 × 수준별 회복 비율로 계산한다.
 */
export function computeRepRecoverySec(input: {
  repTimeSec: number
  level: RecordLevel
  baselineSec?: number
  fatigue?: number
  settings: AdminSettings
}): RecoveryResult {
  const { repTimeSec, level, baselineSec, fatigue, settings } = input
  const ratio = settings.recoveryRatio[level]
  const midRatio = settings.recoveryRatio.INTERMEDIATE
  let seconds =
    baselineSec != null && baselineSec > 0
      ? baselineSec * (ratio / midRatio)
      : repTimeSec * ratio
  const parts: string[] = [
    baselineSec != null
      ? `템플릿 기준 ${baselineSec}초 × (${level} ${ratio} / 기준 ${midRatio})`
      : `반복 ${Math.round(repTimeSec)}초 × ${level} 회복 비율 ${ratio}`,
  ]
  if (fatigue != null && fatigue >= settings.safety.fatigueRecoveryThreshold) {
    seconds *= 1.25
    parts.push('피로도가 높아 회복 +25%')
  }
  seconds = Math.min(300, Math.max(30, seconds))
  return { seconds: round(seconds, 5), reason: `회복 ${round(seconds, 5)}초 (${parts.join(', ')})` }
}

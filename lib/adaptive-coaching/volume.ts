import type { AdminSettings } from './config'
import type { RecordLevel, TrainingPhase, VolumeLevel } from './types'

export type VolumeFactor = { label: string; factor: number }

export type VolumeScaling = {
  /** 모든 배수의 곱 */
  factor: number
  factors: VolumeFactor[]
}

/** 훈련량 조정 배수 (기록 수준 × 훈련량 수준 × 주기 × 컨디션) */
export function computeVolumeFactor(input: {
  level: RecordLevel
  volumeLevel: VolumeLevel | null
  phase?: TrainingPhase | null
  fatigue?: number
  soreness?: number
  /** 반복 훈련처럼 수준 배수를 다른 값으로 대체할 때 */
  levelFactor?: { label: string; factor: number }
  settings: AdminSettings
}): VolumeScaling {
  const { level, volumeLevel, phase, fatigue, soreness, settings } = input
  const factors: VolumeFactor[] = [
    input.levelFactor ?? {
      label: `기록 수준 ${level}`,
      factor: settings.levelRules[level].volumeScale,
    },
  ]
  if (volumeLevel) {
    factors.push({ label: volumeLevel, factor: settings.volumeFactor[volumeLevel] })
  }
  if (phase) factors.push({ label: `${phase} 주기`, factor: settings.phaseFactor[phase] })
  const tired = Math.max(fatigue ?? 0, soreness ?? 0)
  if (tired >= settings.safety.fatigueRecoveryThreshold) {
    factors.push({ label: `피로·근육통 ${tired}/10`, factor: 0.8 })
  }
  const factor = factors.reduce((acc, f) => acc * f.factor, 1)
  return { factor, factors }
}

export function describeVolume(scaling: VolumeScaling): string {
  return scaling.factors.map((f) => `${f.label} ×${f.factor.toFixed(2)}`).join(' · ')
}

/**
 * 롱런 상한: 최장 거리 × 허용 성장비, 주간 거리의 40%.
 * 두 값 중 큰 값(알려진 값만)을 상한으로 쓴다. 둘 다 없으면 null.
 */
export function longRunCapKm(
  longestRunKm: number | undefined,
  avgWeeklyKm: number | undefined,
  settings: AdminSettings,
): number | null {
  const caps: number[] = []
  if (longestRunKm && longestRunKm > 0) caps.push(longestRunKm * settings.safety.longRunGrowthRatio)
  if (avgWeeklyKm && avgWeeklyKm > 0) caps.push(avgWeeklyKm * 0.4)
  if (caps.length === 0) return null
  return Math.max(...caps)
}

export const clamp = (value: number, min?: number, max?: number) => {
  let v = value
  if (max != null) v = Math.min(v, max)
  if (min != null) v = Math.max(v, min)
  return v
}

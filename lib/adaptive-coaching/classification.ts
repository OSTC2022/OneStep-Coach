import type { AdminSettings } from './config'
import { diffDays } from './format'
import { pickReferenceRecord, riegelTime } from './pace'
import {
  MARATHON_TARGETS,
  type ClassificationResult,
  type MarathonTarget,
  type MemberProfile,
  type RecordLevel,
  type TrainingLog,
  type VolumeLevel,
} from './types'

export const MARATHON_TARGET_SECONDS: Record<Exclude<MarathonTarget, 'FINISHER'>, number> = {
  'SUB 2:30': 2 * 3600 + 30 * 60,
  'SUB 2:45': 2 * 3600 + 45 * 60,
  'SUB 3:00': 3 * 3600,
  'SUB 3:15': 3 * 3600 + 15 * 60,
  'SUB 3:30': 3 * 3600 + 30 * 60,
  'SUB 3:45': 3 * 3600 + 45 * 60,
  'SUB 4:00': 4 * 3600,
  'SUB 4:30': 4 * 3600 + 30 * 60,
  'SUB 5:00': 5 * 3600,
}

/** 목표 기록 → 마라톤 목표 구간. 목표 기록이 없으면 null (임의 추정 금지) */
export function classifyMarathonTarget(goalTimeSec: number | undefined): MarathonTarget | null {
  if (!goalTimeSec || goalTimeSec <= 0) return null
  for (const target of MARATHON_TARGETS) {
    if (target === 'FINISHER') break
    if (goalTimeSec < MARATHON_TARGET_SECONDS[target]) return target
  }
  return 'FINISHER'
}

export function classifyRecordLevel(
  fiveKEquivalentSec: number,
  gender: 'M' | 'F',
  settings: AdminSettings,
): RecordLevel {
  const t = settings.classification.record[gender]
  if (fiveKEquivalentSec < t.ELITE) return 'ELITE'
  if (fiveKEquivalentSec < t.ADVANCED) return 'ADVANCED'
  if (fiveKEquivalentSec < t.INTERMEDIATE) return 'INTERMEDIATE'
  if (fiveKEquivalentSec < t.BEGINNER) return 'BEGINNER'
  return 'STARTER'
}

export function classifyVolumeLevel(
  avgWeeklyKm: number | undefined,
  logs: TrainingLog[],
  today: string,
  settings: AdminSettings,
): { level: VolumeLevel | null; reason: string } {
  const absenceDays = settings.classification.returnToRunAbsenceDays
  const done = logs.filter((l) => l.completed)
  if (done.length > 0) {
    const last = done.map((l) => l.date).sort().at(-1)!
    if (diffDays(today, last) >= absenceDays) {
      return {
        level: 'RETURN TO RUN',
        reason: `최근 ${absenceDays}일 이상 훈련 기록이 없어 RETURN TO RUN 으로 분류했습니다.`,
      }
    }
  }
  if (avgWeeklyKm == null) {
    return { level: null, reason: '최근 4주 평균 마일리지 미입력 — 훈련량 수준 미분류' }
  }
  const v = settings.classification.volume
  if (avgWeeklyKm >= v.high) return { level: 'HIGH VOLUME', reason: `주 ${avgWeeklyKm}km ≥ ${v.high}km` }
  if (avgWeeklyKm >= v.medium) return { level: 'MEDIUM VOLUME', reason: `주 ${avgWeeklyKm}km ≥ ${v.medium}km` }
  if (avgWeeklyKm >= v.low) return { level: 'LOW VOLUME', reason: `주 ${avgWeeklyKm}km ≥ ${v.low}km` }
  return { level: 'RETURN TO RUN', reason: `주 ${avgWeeklyKm}km < ${v.low}km` }
}

/**
 * 기록 수준(현재 능력)과 목표(종목/마라톤 목표)를 분리해 분류한다.
 * 코치가 고정(override.locked)한 값은 자동 계산보다 우선한다.
 */
export function classifyMember(
  member: MemberProfile,
  logs: TrainingLog[],
  settings: AdminSettings,
  today: string,
): ClassificationResult {
  const reasons: string[] = []
  const locked = Boolean(member.override?.locked)

  let recordLevel: RecordLevel | null = null
  const ref = pickReferenceRecord(member, settings, today)
  if (ref) {
    const fiveK = riegelTime(ref.distanceM, ref.timeSec, 5000)
    const gender = member.gender ?? 'M'
    if (!member.gender) reasons.push('성별 미입력 — 남성 기준표를 임시 적용했습니다.')
    recordLevel = classifyRecordLevel(fiveK, gender, settings)
    reasons.push(`5K 환산 ${Math.round(fiveK)}초 → ${recordLevel}`)
  } else {
    reasons.push('유효한 기록이 없어 기록 수준을 분류하지 않았습니다.')
  }

  const vol = classifyVolumeLevel(member.avgWeeklyKm4w, logs, today, settings)
  let volumeLevel = vol.level
  reasons.push(vol.reason)

  if (member.override?.recordLevel) {
    recordLevel = member.override.recordLevel
    reasons.push(`코치 지정 기록 수준 ${recordLevel}${locked ? ' (고정)' : ''}`)
  }
  if (member.override?.volumeLevel) {
    volumeLevel = member.override.volumeLevel
    reasons.push(`코치 지정 훈련량 수준 ${volumeLevel}${locked ? ' (고정)' : ''}`)
  }

  const goalEvent = member.goal.event ?? null
  let marathonTarget: MarathonTarget | null = null
  if (goalEvent === 'FULL MARATHON') {
    marathonTarget =
      member.goal.marathonTargetOverride ?? classifyMarathonTarget(member.goal.goalTimeSec)
    if (!marathonTarget) reasons.push('풀코스 목표 기록 미입력 — 마라톤 목표 미분류')
  }

  return { recordLevel, volumeLevel, goalEvent, marathonTarget, locked, reasons }
}

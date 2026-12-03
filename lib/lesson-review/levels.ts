/**
 * 회원 훈련 수준(LEVEL 1~5) 판정 — 순수 함수.
 *
 * 우선순위: 지도자 수동 지정 → 러닝 기록(5K 환산) → 알 수 없음(null)
 * 알 수 없으면 무리한 처방을 하지 않고 보수적 기본 가이드를 제공한다.
 */
import { DEFAULT_SETTINGS } from '@/lib/adaptive-coaching/config'
import { classifyRecordLevel } from '@/lib/adaptive-coaching/classification'
import { riegelTime } from '@/lib/adaptive-coaching/pace'
import type { RecordLevel } from '@/lib/adaptive-coaching/types'
import { LEVEL_LABELS, type MemberLevel } from './types'

export type RaceRecordInput = {
  distanceEvent: string
  timeSeconds: number | null | undefined
}

export type LevelSource = 'manual' | 'records' | 'unknown'

export type ResolvedLevel = {
  level: MemberLevel | null
  label: string
  source: LevelSource
  /** 사람이 읽는 판정 근거 */
  reason: string
}

const EVENT_METERS: Record<string, number> = {
  '1km': 1000,
  '3km': 3000,
  '5km': 5000,
  '10km': 10000,
  half: 21097.5,
  full: 42195,
}

const RECORD_LEVEL_TO_MEMBER_LEVEL: Record<RecordLevel, MemberLevel> = {
  STARTER: 1,
  BEGINNER: 2,
  INTERMEDIATE: 3,
  ADVANCED: 4,
  ELITE: 5,
}

export function isMemberLevel(value: unknown): value is MemberLevel {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5
}

/** 여러 기록 중 가장 좋은 5K 환산 기록(초). 사용할 수 없으면 null */
export function bestFiveKEquivalentSec(records: RaceRecordInput[]): number | null {
  let best: number | null = null
  for (const record of records) {
    const meters = EVENT_METERS[record.distanceEvent]
    const sec = record.timeSeconds
    if (!meters || !sec || !Number.isFinite(sec) || sec <= 0) continue
    // 1km 단일 기록은 5K 환산 오차가 커서 사용하지 않는다.
    if (record.distanceEvent === '1km') continue
    const eq = riegelTime(meters, sec, 5000)
    if (best == null || eq < best) best = eq
  }
  return best
}

export function normalizeGender(value: unknown): 'M' | 'F' | null {
  if (value === 'male' || value === 'M') return 'M'
  if (value === 'female' || value === 'F') return 'F'
  return null
}

export function resolveMemberLevel(input: {
  manualLevel?: number | null
  gender?: unknown
  records?: RaceRecordInput[]
}): ResolvedLevel {
  if (isMemberLevel(input.manualLevel)) {
    return {
      level: input.manualLevel,
      label: LEVEL_LABELS[input.manualLevel],
      source: 'manual',
      reason: '지도자가 직접 지정한 수준입니다.',
    }
  }

  const gender = normalizeGender(input.gender)
  const fiveK = bestFiveKEquivalentSec(input.records ?? [])
  if (gender && fiveK != null) {
    const recordLevel = classifyRecordLevel(fiveK, gender, DEFAULT_SETTINGS)
    const level = RECORD_LEVEL_TO_MEMBER_LEVEL[recordLevel]
    return {
      level,
      label: LEVEL_LABELS[level],
      source: 'records',
      reason: `5K 환산 기록 ${Math.round(fiveK)}초 기준으로 분류했습니다.`,
    }
  }

  return {
    level: null,
    label: '수준 미확인',
    source: 'unknown',
    reason: !gender
      ? '성별 정보가 없어 수준을 계산하지 못했습니다.'
      : '사용할 수 있는 러닝 기록이 없어 수준을 계산하지 못했습니다.',
  }
}

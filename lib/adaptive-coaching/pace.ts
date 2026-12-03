import type { AdminSettings } from './config'
import { diffDays } from './format'
import {
  PACE_ZONE_KEYS,
  type MemberProfile,
  type PaceMethod,
  type PaceRange,
  type PaceTable,
  type PaceZoneKey,
  type RacePace,
  type RaceRecord,
} from './types'

const RIEGEL_EXPONENT = 1.06
const FIVE_K_M = 5000

/** Riegel 환산: 거리 d1 기록 t1 → 거리 d2 예상 기록 */
export function riegelTime(distanceM: number, timeSec: number, targetDistanceM: number): number {
  return timeSec * Math.pow(targetDistanceM / distanceM, RIEGEL_EXPONENT)
}

export type ReferenceRecord = RaceRecord & {
  source: 'recent_race' | 'pb' | 'short_test'
  /** 날짜를 알 수 없는 PB 이면 true */
  dateUnknown: boolean
  stale: boolean
}

/**
 * 페이스 계산에 사용할 "최근 유효 기록" 선택.
 * 1) 기한 내 최근 대회 기록 → 2) (날짜 미상) PB 5K/10K/하프/풀 → 3) 1K/3K 측정
 * 기록이 전혀 없으면 null (임의 값을 만들지 않는다).
 */
export function pickReferenceRecord(
  member: MemberProfile,
  settings: AdminSettings,
  today: string,
): ReferenceRecord | null {
  const stale = settings.classification.staleRecordDays
  const recent = member.recentRace
  if (recent && recent.distanceM > 0 && recent.timeSec > 0) {
    const age = recent.date ? diffDays(today, recent.date) : null
    const isStale = age == null ? false : age > stale
    if (!isStale) {
      return { ...recent, source: 'recent_race', dateUnknown: age == null, stale: false }
    }
  }
  const r = member.records
  const pbs: Array<[number, number | undefined, string]> = [
    [5000, r.pb5kSec, '5km PB'],
    [10000, r.pb10kSec, '10km PB'],
    [21097.5, r.pbHalfSec, '하프 PB'],
    [42195, r.pbFullSec, '풀코스 PB'],
  ]
  for (const [distanceM, timeSec, label] of pbs) {
    if (timeSec && timeSec > 0) {
      return { distanceM, timeSec, label, source: 'pb', dateUnknown: true, stale: false }
    }
  }
  const shorts: Array<[number, number | undefined, string]> = [
    [3000, r.t3kSec, '3km 기록'],
    [1000, r.t1kSec, '1km 기록'],
  ]
  for (const [distanceM, timeSec, label] of shorts) {
    if (timeSec && timeSec > 0) {
      return { distanceM, timeSec, label, source: 'short_test', dateUnknown: true, stale: false }
    }
  }
  // 오래된 최근 기록만 있는 경우: 사용은 하되 stale 표시
  if (recent && recent.distanceM > 0 && recent.timeSec > 0) {
    return { ...recent, source: 'recent_race', dateUnknown: false, stale: true }
  }
  return null
}

function vo2AtVelocity(vMetersPerMin: number): number {
  return -4.6 + 0.182258 * vMetersPerMin + 0.000104 * vMetersPerMin * vMetersPerMin
}

function pctMaxAtMinutes(tMin: number): number {
  return 0.8 + 0.1894393 * Math.exp(-0.012778 * tMin) + 0.2989558 * Math.exp(-0.1932605 * tMin)
}

/** 원스텝 자체 추정 지수 — 공식 VDOT 가 아니다. */
export function estimateFitnessIndex(distanceM: number, timeSec: number): number {
  const tMin = timeSec / 60
  const v = distanceM / tMin
  return vo2AtVelocity(v) / pctMaxAtMinutes(tMin)
}

function secPerKmAtVo2(vo2: number): number {
  const a = 0.000104
  const b = 0.182258
  const c = -(4.6 + vo2)
  const v = (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a)
  return (1000 / v) * 60
}

function zoneFromFitnessIndex(
  index: number,
  zone: PaceZoneKey,
  settings: AdminSettings,
): PaceRange {
  const f = settings.fitnessZones[zone]
  // 강도 비율이 높을수록 빠르다
  return {
    minSec: secPerKmAtVo2(index * f.max),
    maxSec: secPerKmAtVo2(index * f.min),
  }
}

function zoneFromOnestep(fiveKPaceSec: number, zone: PaceZoneKey, settings: AdminSettings): PaceRange {
  const z = settings.onestepZones[zone]
  return { minSec: fiveKPaceSec * z.min, maxSec: fiveKPaceSec * z.max }
}

export type PaceTableResult =
  | { ok: true; table: PaceTable; reference: ReferenceRecord }
  | { ok: false; reason: string }

/**
 * 현재 능력 기반 훈련 페이스 계산.
 * 목표 기록에 따른 레이스 페이스는 computeRacePace 로 별도 계산한다.
 */
export function computePaceTable(
  member: MemberProfile,
  settings: AdminSettings,
  today: string,
  methodOverride?: PaceMethod,
): PaceTableResult {
  const reference = pickReferenceRecord(member, settings, today)
  if (!reference) return { ok: false, reason: '유효한 러닝 기록이 없어 페이스를 계산할 수 없습니다.' }

  const method = methodOverride ?? settings.paceMethod
  const fiveK = riegelTime(reference.distanceM, reference.timeSec, FIVE_K_M)
  const fiveKPace = fiveK / 5
  const adjust = settings.paceAdjustSecPerKm

  const zones = {} as Record<PaceZoneKey, PaceRange>
  let fitnessIndex: number | undefined
  if (method === 'fitness_index') {
    fitnessIndex = estimateFitnessIndex(reference.distanceM, reference.timeSec)
  }
  for (const key of PACE_ZONE_KEYS) {
    const raw =
      method === 'fitness_index' && fitnessIndex != null
        ? zoneFromFitnessIndex(fitnessIndex, key, settings)
        : zoneFromOnestep(fiveKPace, key, settings)
    zones[key] = { minSec: raw.minSec + adjust, maxSec: raw.maxSec + adjust }
  }

  const notes: string[] = []
  let confidence: PaceTable['confidence'] = 'high'
  if (reference.source === 'pb') {
    confidence = 'medium'
    notes.push('PB 는 측정 날짜를 알 수 없어 신뢰도를 한 단계 낮췄습니다.')
  }
  if (reference.source === 'short_test') {
    confidence = 'low'
    notes.push('단거리 기록을 5K 로 환산했습니다. 장거리 처방은 코치 확인이 필요합니다.')
  }
  if (reference.stale) {
    confidence = 'low'
    notes.push('최근 대회 기록이 오래되어 현재 능력과 다를 수 있습니다.')
  }
  if (method === 'fitness_index') {
    notes.push('자체 추정 지수이며 공식 VDOT 수치가 아닙니다.')
  }

  const label = reference.label ?? `${reference.distanceM}m 기록`
  return {
    ok: true,
    reference,
    table: {
      method,
      fiveKEquivalentSec: fiveK,
      fitnessIndex,
      zones,
      basis: `${label} → 5K 환산 ${Math.round(fiveK)}초 (Riegel ${RIEGEL_EXPONENT})`,
      confidence,
      notes,
    },
  }
}

/** 목표 기록 기반 레이스 페이스 (현재 능력 페이스와 별개) */
export function computeRacePace(distanceM: number, goalTimeSec: number): RacePace | null {
  if (!(distanceM > 0) || !(goalTimeSec > 0)) return null
  return { distanceM, goalTimeSec, paceSecPerKm: goalTimeSec / (distanceM / 1000) }
}

export const EVENT_DISTANCE_M: Record<string, number> = {
  '5K': 5000,
  '10K': 10000,
  'HALF MARATHON': 21097.5,
  'FULL MARATHON': 42195,
}

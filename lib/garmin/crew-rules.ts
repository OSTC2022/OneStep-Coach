/**
 * 크루원(CrewOne) 가민 브릿지 — 시즌/대항전 점수 룰 계산 (외부 import 없는 순수 함수).
 *
 * 원칙
 *  · 개인 마일리지(내 훈련 러닝 기록 · MY CARD 오늘/이번 달 · 누적)는 항상 실제 원거리 100%.
 *    어떤 룰도 개인 기록을 자르거나 부풀리지 않는다 (credited_km = distance_km).
 *  · 최소 거리 · 일일 상한 · 주말 배수 · 인정 종목 룰은
 *    "진행 중(active) 시즌에 참전(entry)한 크루"의 시즌/대항전 점수(season_counted_km)에만 적용된다.
 *  · 설정하지 않은 값(NULL · 빈 값)은 제한 없음이다:
 *      minDistanceKm 0 · dailyMaxKm null(무제한) · weekendBonusMultiplier 1 · allowedTypes 전체.
 *
 * ⚠️ booster-crew 앱의 lib/rules-core.ts 와 같은 규칙을 미러링한다. 한쪽을 고치면 다른 쪽도 함께 고칠 것.
 */

export const CREW_ACTIVITY_CATEGORIES = [
  'OUTDOOR_RUN',
  'TREADMILL_RUN',
  'TRAIL_RUN',
  'TRACK_RUN',
] as const

export type CrewActivityCategory = (typeof CREW_ACTIVITY_CATEGORIES)[number]

export type CrewRuleConfig = {
  allowedTypes: string[]
  /** 0 = 최소 거리 제한 없음 */
  minDistanceKm: number
  /** null = 일일 상한 없음(무제한) */
  dailyMaxKm: number | null
  /** 1 = 주말 배수 없음 */
  weekendBonusMultiplier: number
}

export type CrewRuleSource = {
  allowed_types?: string[] | null
  min_distance_km?: number | string | null
  daily_max_km?: number | string | null
  weekend_bonus_multiplier?: number | string | null
}

export type CrewEvaluation = {
  accepted: boolean
  creditedKm: number
  reason: string | null
  note: string
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function isCrewCategory(value: unknown): value is CrewActivityCategory {
  return (
    typeof value === 'string' &&
    (CREW_ACTIVITY_CATEGORIES as readonly string[]).includes(value)
  )
}

function isWeekendDateKey(dateKey: string): boolean {
  const [y, m, d] = dateKey.slice(0, 10).split('-').map(Number)
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return wd === 0 || wd === 6
}

function parseRuleNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** 크루 오버라이드(entry, 있으면) + 시즌 기본값(season)으로 최종 룰을 만든다. 둘 다 미설정이면 제한 없음. */
export function resolveCrewRules(
  season: CrewRuleSource | null | undefined,
  entry?: CrewRuleSource | null,
): CrewRuleConfig {
  const seasonAllowed = Array.isArray(season?.allowed_types)
    ? season!.allowed_types!.filter(isCrewCategory)
    : []
  const entryAllowed = Array.isArray(entry?.allowed_types)
    ? entry!.allowed_types!.filter(isCrewCategory)
    : []
  const entryMin = parseRuleNumber(entry?.min_distance_km)
  const seasonMin = parseRuleNumber(season?.min_distance_km)
  const entryMax = parseRuleNumber(entry?.daily_max_km)
  const seasonMax = parseRuleNumber(season?.daily_max_km)
  const entryBonus = parseRuleNumber(entry?.weekend_bonus_multiplier)
  const seasonBonus = parseRuleNumber(season?.weekend_bonus_multiplier)
  const maxKm = entryMax !== null ? entryMax : seasonMax
  return {
    allowedTypes:
      entryAllowed.length > 0
        ? entryAllowed
        : seasonAllowed.length > 0
          ? seasonAllowed
          : [...CREW_ACTIVITY_CATEGORIES],
    minDistanceKm: Math.max(0, entryMin !== null ? entryMin : seasonMin ?? 0),
    dailyMaxKm: maxKm !== null && maxKm > 0 ? maxKm : null,
    weekendBonusMultiplier: Math.max(1, entryBonus !== null ? entryBonus : seasonBonus ?? 1),
  }
}

/**
 * 시즌/대항전 점수용 룰 평가.
 * 설정하지 않은 룰은 아무 제한도 하지 않는다(상한 null = 무제한, 최소 0 = 컷 없음, 배수 1 = 그대로).
 */
export function evaluateCrewRules(input: {
  category: CrewActivityCategory
  distanceKm: number
  dateKey: string
  rules: CrewRuleConfig
  creditedSoFarKm: number
}): CrewEvaluation {
  const { category, distanceKm, dateKey, rules } = input
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return { accepted: false, creditedKm: 0, reason: '거리 없음', note: '' }
  }
  if (!rules.allowedTypes.includes(category)) {
    return { accepted: false, creditedKm: 0, reason: `${category} 미인정 종목`, note: '' }
  }
  if (rules.minDistanceKm > 0 && distanceKm < rules.minDistanceKm) {
    return {
      accepted: false,
      creditedKm: 0,
      reason: `최소 거리(${rules.minDistanceKm}km) 미달`,
      note: '',
    }
  }

  const weekend = isWeekendDateKey(dateKey)
  const multiplier = weekend ? Math.max(1, rules.weekendBonusMultiplier) : 1
  const baseKm = round2(distanceKm * multiplier)

  let creditedKm = baseKm
  let capped = false
  const cap = rules.dailyMaxKm
  if (cap !== null && Number.isFinite(cap) && cap > 0) {
    const remaining = round2(Math.max(0, cap - input.creditedSoFarKm))
    if (remaining <= 0) {
      return {
        accepted: false,
        creditedKm: 0,
        reason: `일일 인정 상한(${cap}km) 도달`,
        note: '',
      }
    }
    capped = baseKm > remaining
    creditedKm = round2(Math.min(baseKm, remaining))
  }

  const parts: string[] = []
  if (weekend && multiplier > 1) parts.push(`주말 ${multiplier}배 적용`)
  if (capped) parts.push(`일일 상한 ${cap}km까지만 인정`)
  return { accepted: true, creditedKm, reason: null, note: parts.join(' · ') }
}

export type CrewSeasonCredit = {
  /** 진행 중 시즌에 이 크루가 참전하고 룰 계산을 시도했는지 */
  inSeason: boolean
  /** 시즌 점수로 인정된 기록에만 시즌 id 를 붙인다(룰 미달이면 null) */
  seasonId: string | null
  /** 시즌/대항전 점수 전용 거리. 시즌 밖/미참전이면 null, 룰 미달이면 0 */
  seasonCountedKm: number | null
}

/**
 * 가민 활동 1건의 시즌 점수만 계산한다.
 *  · seasonId · entry(참전) 가 없으면 시즌 룰을 아예 적용하지 않는다 → null (개인 기록만 남는다)
 *  · 참전 중이면 그 시즌/크루가 "설정한" 룰만 evaluateCrewRules 가 적용한다(미설정 항목은 제한 없음).
 */
export function computeCrewSeasonCredit(input: {
  category: CrewActivityCategory
  distanceKm: number
  dateKey: string
  seasonId: string | null
  season: CrewRuleSource | null | undefined
  entry: CrewRuleSource | null | undefined
  seasonCountedSoFarKm: number
}): CrewSeasonCredit {
  if (!input.seasonId || !input.season || !input.entry) {
    return { inSeason: false, seasonId: null, seasonCountedKm: null }
  }
  const rules = resolveCrewRules(input.season, input.entry)
  const evaluation = evaluateCrewRules({
    category: input.category,
    distanceKm: input.distanceKm,
    dateKey: input.dateKey,
    rules,
    creditedSoFarKm: input.seasonCountedSoFarKm,
  })
  const seasonCountedKm = evaluation.accepted ? evaluation.creditedKm : 0
  return {
    inSeason: true,
    seasonId: seasonCountedKm > 0 ? input.seasonId : null,
    seasonCountedKm,
  }
}

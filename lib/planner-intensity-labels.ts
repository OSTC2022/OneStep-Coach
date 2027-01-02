/**
 * 4단계 훈련 강도·양(intensityMode) 표시 문구 도우미 — 한국어 전용 (i18n 없음).
 *
 *  · 순수 모듈(React·DOM 없음) — 서버·클라이언트·단위 테스트가 함께 쓴다.
 *  · 알 수 없는 값·없음(null/undefined)은 기존과 같은 balanced(표준) 로 하위호환한다.
 */
import { PLANNER_INTENSITY_COPY, fillPlannerTemplate } from '@/lib/planner-korean-copy'
import { normalizePlannerIntensityMode, type PlannerIntensityMode } from '@/lib/training-planner'

export type PlannerIntensityCopyKey = 'conservative' | 'balanced' | 'aggressive' | 'veryAggressive'

/** intensityMode → 문구 키 매핑 (모르는 값은 balanced) */
export function plannerIntensityCopyKey(mode: unknown): PlannerIntensityCopyKey {
  if (mode === 'conservative') return 'conservative'
  if (mode === 'aggressive') return 'aggressive'
  if (mode === 'very_aggressive') return 'veryAggressive'
  return 'balanced'
}

/** 표시 라벨 — 안정 / 표준 / 강화 / 집중 */
export function plannerIntensityLabel(mode: unknown): string {
  return PLANNER_INTENSITY_COPY[plannerIntensityCopyKey(mode)]
}

/** 한 줄 설명 — 계수·방향 안내 */
export function plannerIntensityHint(mode: unknown): string {
  const key = plannerIntensityCopyKey(mode)
  if (key === 'conservative') return PLANNER_INTENSITY_COPY.conservativeHint
  if (key === 'aggressive') return PLANNER_INTENSITY_COPY.aggressiveHint
  if (key === 'veryAggressive') return PLANNER_INTENSITY_COPY.veryAggressiveHint
  return PLANNER_INTENSITY_COPY.balancedHint
}

/** 강도 배지 — "강도 표준" */
export function plannerIntensityBadge(mode: unknown): string {
  return fillPlannerTemplate(PLANNER_INTENSITY_COPY.modeBadge, { label: plannerIntensityLabel(mode) })
}

/** very_aggressive 경고 문구 — 그 외에는 null */
export function plannerIntensityWarning(mode: unknown): string | null {
  if (plannerIntensityCopyKey(mode) !== 'veryAggressive') return null
  return PLANNER_INTENSITY_COPY.veryAggressiveWarning
}

/** 강도 버튼 한 줄 — "주간 0.85× · 포인트 0.85×" */
export function plannerIntensityVolumeLine(profile: {
  weeklyVolumeFactor: number
  pointSessionFactor: number
}): string {
  return fillPlannerTemplate(PLANNER_INTENSITY_COPY.volumeLine, {
    weekly: profile.weeklyVolumeFactor.toFixed(2),
    point: profile.pointSessionFactor.toFixed(2),
  })
}

export function isPlannerIntensity(mode: unknown): mode is PlannerIntensityMode {
  return normalizePlannerIntensityMode(mode) === mode && mode != null
}

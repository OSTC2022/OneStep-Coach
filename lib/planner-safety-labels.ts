/**
 * 러닝 경력 · 부상 이력 · 단기 플랜 안내 문구 도우미 — 한국어 전용 (i18n 없음).
 *
 *  · 순수 모듈(React·DOM 없음) — 서버·클라이언트·단위 테스트가 함께 쓴다.
 *  · 알 수 없는 값·없음(null/undefined)은 미지정으로 본다 — 기존 계산·표시를 바꾸지 않는다.
 */
import { PLANNER_SAFETY_COPY, fillPlannerTemplate } from '@/lib/planner-korean-copy'
import {
  isShortPlanWeeks,
  normalizePlannerInjuryStatus,
  normalizePlannerRunningExperience,
  shortPlanNoticeTone,
  type PlannerInjuryStatus,
  type PlannerRunningExperience,
  type PlannerSafetyWarningItem,
} from '@/lib/training-planner'

/** 러닝 경력 표시 라벨 — 미지정·알 수 없는 값이면 null */
export function plannerRunningExperienceLabel(value: unknown): string | null {
  const key = normalizePlannerRunningExperience(value)
  if (!key) return null
  const map: Record<PlannerRunningExperience, string> = {
    beginner: PLANNER_SAFETY_COPY.experienceBeginner,
    intermediate: PLANNER_SAFETY_COPY.experienceIntermediate,
    experienced: PLANNER_SAFETY_COPY.experienceExperienced,
  }
  return map[key]
}

/** 부상 상태 표시 라벨 — 미지정·알 수 없는 값이면 null */
export function plannerInjuryStatusLabel(value: unknown): string | null {
  const key = normalizePlannerInjuryStatus(value)
  if (!key) return null
  const map: Record<PlannerInjuryStatus, string> = {
    none: PLANNER_SAFETY_COPY.injuryNone,
    minor: PLANNER_SAFETY_COPY.injuryMinor,
    recovering: PLANNER_SAFETY_COPY.injuryRecovering,
  }
  return map[key]
}

/** 요약 배지 — 입력된 러닝 경력 · 부상 상태만 순서대로 돌려준다 */
export function plannerSafetyBadges(input: { runningExperience?: unknown; injuryStatus?: unknown }): string[] {
  const out: string[] = []
  const exp = plannerRunningExperienceLabel(input.runningExperience)
  if (exp) out.push(fillPlannerTemplate(PLANNER_SAFETY_COPY.badgeExperience, { label: exp }))
  const injury = plannerInjuryStatusLabel(input.injuryStatus)
  if (injury) out.push(fillPlannerTemplate(PLANNER_SAFETY_COPY.badgeInjury, { label: injury }))
  return out
}

/** 4~9주 단기 플랜 안내 — 대상 아니면 null. 입문자 + 단기는 warn(주황), 그 외 info(하늘) */
export function plannerShortPlanNotice(
  weeks: unknown,
  runningExperience?: unknown,
): { tone: 'info' | 'warn'; text: string } | null {
  if (!isShortPlanWeeks(weeks)) return null
  const tone = shortPlanNoticeTone(weeks, normalizePlannerRunningExperience(runningExperience))
  return {
    tone: tone === 'warn' ? 'warn' : 'info',
    text: tone === 'warn' ? PLANNER_SAFETY_COPY.shortPlanBeginnerWarn : PLANNER_SAFETY_COPY.shortPlanNotice,
  }
}

/** 안전 경고 배너 className — danger(장미) / warn(주황) 공통 톤 */
export function plannerSafetyWarningClass(level: PlannerSafetyWarningItem['level']): string {
  return level === 'danger'
    ? 'rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-[11.5px] leading-relaxed font-bold break-keep text-rose-800'
    : 'rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-[11.5px] leading-relaxed font-bold break-keep text-orange-800'
}

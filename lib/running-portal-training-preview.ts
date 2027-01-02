/**
 * 러닝 포털 「이번 주 훈련 스케줄」 미리보기 — 순수 계산(서버·클라이언트 공용, DB 접근 없음).
 *
 *  · 2단계에서 코치가 회원별 훈련표를 배정하기 전까지, 회원의 최근 PB(러닝리그 기록)와
 *    프로필(성별·키·체중·나이)만으로 크루원 이식 엔진(4종목×3레벨)의 이번 주 스케줄을 미리 보여 준다.
 *  · PB가 없으면 기본 예시(풀 마라톤 3:30:00)로 만들고, 화면에는 「VDOT 기반 미리보기 · 코치 맞춤 배정 예정」을 함께 표시한다.
 *  · 시작일은 이번 주 월요일 → 계획의 1주차가 곧 「이번 주」다.
 */
import {
  addDaysKey,
  buildTrainingPlan,
  plannerProgramTierLabel,
  suggestWeightTierForGoal,
  validatePlannerInput,
  weekdayIndexFromKey,
  type PlannerDayKind,
  type PlannerInput,
  type PlannerWeekday,
} from '@/lib/training-planner'
import {
  PLANNER_GOAL_DISTANCES,
  type PlannerGoalDistance,
} from '@/lib/training-planner-patterns'
import { PLANNER_PLAN_BASIS_LINE } from '@/lib/planner-korean-copy'
import { plannerIntensityLabel } from '@/lib/planner-intensity-labels'

export type WeeklyTrainingPreviewDay = {
  date: string
  weekday: PlannerWeekday
  kind: PlannerDayKind
  kindLabel: string
  title: string
  /** 5단계 실행 풀이 줄 (1️⃣~5️⃣ + 📖 용어 설명) — TrainingSessionSteps 가 스텝 카드로 그린다 */
  main: string[]
  paceText: string | null
  hrText: string | null
  distanceKm: number
  durationMin: number | null
  note: string | null
  isKey: boolean
  isRace: boolean
  isToday: boolean
}

export type WeeklyTrainingPreview = {
  /** pb: 회원 PB 기준 / default: PB 없음 → 기본 예시 */
  source: 'pb' | 'default'
  /** 화면에 그대로 보여 줄 기준 한 줄 (예: "최근 PB 하프 1:45:00 기준") */
  sourceLabel: string
  basisLine: string
  tierLabel: string | null
  intensityLabel: string
  goalLabel: string
  goalTimeLabel: string
  goalPaceLabel: string
  weekTheme: string
  weekFocus: string
  weekIndex: number
  weeksCount: number
  weekTotalKm: number
  vdot: number
  days: WeeklyTrainingPreviewDay[]
  /** 이번 주에 함께 띄우는 안전·안내 문구 (짧게) */
  notices: string[]
}

export type PreviewPbRecord = {
  distance_event?: string | null
  time_seconds?: number | null
  time_text?: string | null
}

export type PreviewMemberLike = {
  gender?: 'male' | 'female' | null
  height_cm?: number | null
  weight_kg?: number | null
  age?: number | null
  birth_date?: string | null
}

const PB_TO_GOAL: Record<string, PlannerGoalDistance> = {
  '5km': '5k',
  '10km': '10k',
  half: 'half',
  full: 'full',
}

/** PB를 고를 때 우선순위 — 더 긴 종목의 PB가 있으면 그 종목을 목표로 미리보기 */
const GOAL_PRIORITY: PlannerGoalDistance[] = ['full', 'half', '10k', '5k']

const DEFAULT_GOAL_DISTANCE: PlannerGoalDistance = 'full'
const DEFAULT_GOAL_SECONDS = 3 * 3600 + 30 * 60

/** "1:45:00" · "45:00" · "19:08" 문자열 → 초 (형식이 어긋나면 null) */
export function parsePreviewTimeText(raw: string | null | undefined): number | null {
  const text = String(raw ?? '').trim()
  if (!text) return null
  const parts = text.split(':').map((p) => p.trim())
  if (parts.length === 2) {
    if (!/^\d{1,3}$/.test(parts[0]) || !/^\d{2}$/.test(parts[1])) return null
    const sec = Number(parts[1])
    if (sec >= 60) return null
    return Number(parts[0]) * 60 + sec
  }
  if (parts.length === 3) {
    if (!/^\d{1,2}$/.test(parts[0]) || !/^\d{2}$/.test(parts[1]) || !/^\d{2}$/.test(parts[2])) return null
    const min = Number(parts[1])
    const sec = Number(parts[2])
    if (min >= 60 || sec >= 60) return null
    return Number(parts[0]) * 3600 + min * 60 + sec
  }
  return null
}

/** 회원 PB 목록 → 종목별 최고 기록(초) */
export function pickBestPbSeconds(records: PreviewPbRecord[] | null | undefined): Partial<Record<PlannerGoalDistance, number>> {
  const best: Partial<Record<PlannerGoalDistance, number>> = {}
  for (const rec of Array.isArray(records) ? records : []) {
    if (!rec) continue
    const goal = PB_TO_GOAL[String(rec.distance_event ?? '')]
    if (!goal) continue
    const secFromNumber = Number(rec.time_seconds)
    const sec = Number.isFinite(secFromNumber) && secFromNumber > 0 ? secFromNumber : parsePreviewTimeText(rec.time_text)
    if (sec == null || !Number.isFinite(sec) || sec <= 0) continue
    if (best[goal] == null || sec < best[goal]!) best[goal] = sec
  }
  return best
}

/** 오늘이 속한 주의 월요일 (YYYY-MM-DD) */
export function mondayOfWeek(todayKey: string): string {
  return addDaysKey(todayKey, -weekdayIndexFromKey(todayKey))
}

function ageFromBirthDate(birthDate: string | null | undefined, todayKey: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(birthDate ?? ''))
  if (!m) return null
  const ty = Number(todayKey.slice(0, 4))
  const tm = Number(todayKey.slice(5, 7))
  const td = Number(todayKey.slice(8, 10))
  const by = Number(m[1])
  const bm = Number(m[2])
  const bd = Number(m[3])
  if (!Number.isFinite(ty) || !Number.isFinite(by) || by < 1900) return null
  let age = ty - by
  if (tm < bm || (tm === bm && td < bd)) age -= 1
  return age >= 10 && age <= 90 ? age : null
}

/**
 * 회원 정보 + PB 기록 → 이번 주 훈련 스케줄 미리보기.
 *  · 어떤 입력이 어긋나도 절대 throw 하지 않는다 — 기본 예시로 떨어지거나 null 을 돌려준다.
 */
export function buildMemberWeeklyTrainingPreview(args: {
  member: PreviewMemberLike
  pbRecords?: PreviewPbRecord[] | null
  todayKst: string
}): WeeklyTrainingPreview | null {
  const { member, todayKst } = args
  const bestPb = pickBestPbSeconds(args.pbRecords)
  const pbGoal = GOAL_PRIORITY.find((g) => bestPb[g] != null) ?? null
  const source: 'pb' | 'default' = pbGoal ? 'pb' : 'default'
  const goalDistance: PlannerGoalDistance = pbGoal ?? DEFAULT_GOAL_DISTANCE
  const goalSeconds = pbGoal ? Math.round(bestPb[pbGoal]!) : DEFAULT_GOAL_SECONDS

  const gender = member.gender === 'female' ? 'female' : 'male'
  const heightCm = Number.isFinite(Number(member.height_cm)) && Number(member.height_cm) >= 120 && Number(member.height_cm) <= 220
    ? Number(member.height_cm)
    : 175
  const weightKg = Number.isFinite(Number(member.weight_kg)) && Number(member.weight_kg) >= 30 && Number(member.weight_kg) <= 200
    ? Number(member.weight_kg)
    : 70
  const ageRaw = Number(member.age)
  const age =
    Number.isFinite(ageRaw) && ageRaw >= 10 && ageRaw <= 90
      ? ageRaw
      : ageFromBirthDate(member.birth_date, todayKst)

  const goalLabel = PLANNER_GOAL_DISTANCES[goalDistance].label
  const baseInput: PlannerInput = {
    athleteName: '',
    goalDistance,
    goalSeconds,
    currentDistance: source === 'pb' ? goalDistance : null,
    currentSeconds: source === 'pb' ? goalSeconds : null,
    weeklyKm: null,
    daysPerWeek: 5,
    pointDays: ['목', '일'],
    gender,
    heightCm,
    weightKg,
    weightTier: suggestWeightTierForGoal(goalDistance, goalSeconds),
    strengthLevel: 3,
    muscleCondition: 'good',
    age: age ?? null,
    bodyFatPct: null,
    maxHr: null,
    duration: '4m',
    startDate: mondayOfWeek(todayKst),
    intensityMode: 'balanced',
    runningExperience: null,
    injuryStatus: null,
  }

  const input = validatePlannerInput(baseInput).ok
    ? baseInput
    : {
        // PB 시간이 종목 범위를 벗어나는 등 드문 경우 → 기본 예시로 폴백
        ...baseInput,
        goalDistance: DEFAULT_GOAL_DISTANCE,
        goalSeconds: DEFAULT_GOAL_SECONDS,
        currentDistance: null,
        currentSeconds: null,
        weightTier: suggestWeightTierForGoal(DEFAULT_GOAL_DISTANCE, DEFAULT_GOAL_SECONDS),
      }
  const fallbackUsed = input !== baseInput

  let plan
  try {
    plan = buildTrainingPlan(input)
  } catch (error) {
    console.warn('[running-portal-preview] build failed', error instanceof Error ? error.message : error)
    return null
  }

  const week = plan.weeks[0]
  if (!week) return null
  const days: WeeklyTrainingPreviewDay[] = week.days.map((d) => ({
    date: d.date,
    weekday: d.weekday,
    kind: d.kind,
    kindLabel: d.kindLabel,
    title: d.title,
    main: d.main,
    paceText: d.paceText,
    hrText: d.hrText,
    distanceKm: d.distanceKm,
    durationMin: d.durationMin,
    note: d.note,
    isKey: d.isKey,
    isRace: d.isRace,
    isToday: d.date === todayKst,
  }))

  const notices: string[] = []
  for (const w of plan.safetyWarnings ?? []) notices.push(w.text)
  if (source === 'default') {
    notices.push('아직 등록된 PB 기록이 없어 풀 마라톤 3:30:00 기본 예시로 미리보기를 만들었어요.')
  }

  const sourceLabel =
    source === 'pb' && !fallbackUsed
      ? `최근 PB ${goalLabel} ${plan.goal.timeLabel} 기준`
      : `기본 예시 ${plan.goal.label} ${plan.goal.timeLabel} 기준`

  return {
    source,
    sourceLabel,
    basisLine: PLANNER_PLAN_BASIS_LINE,
    tierLabel: plannerProgramTierLabel(plan.programTier),
    intensityLabel: plannerIntensityLabel(plan.intensityMode),
    goalLabel: plan.goal.label,
    goalTimeLabel: plan.goal.timeLabel,
    goalPaceLabel: plan.goal.paceLabel,
    weekTheme: week.theme,
    weekFocus: week.focus,
    weekIndex: week.index,
    weeksCount: plan.weeksCount,
    weekTotalKm: week.totalKm,
    vdot: week.vdot,
    days,
    notices,
  }
}

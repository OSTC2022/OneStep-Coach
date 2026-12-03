/**
 * 레슨 리포트 생성 (훈련 유형 + 핵심 지도 내용 + 회원 상황 → 리포트 스냅샷)
 */
import { differenceInCalendarDays, parseISO } from 'date-fns'
import {
  buildRecoveryGuide,
  buildSelfTraining,
  buildRestPlan,
} from './self-training'
import {
  INTENSITY_LABELS,
  LEVEL_LABELS,
  type ContentCatalog,
  type FocusKey,
  type LessonIntensity,
  type LessonReportData,
  type MemberLevel,
  type SelfTrainingItem,
  type SelfTrainingPlan,
  type TrainingTypeKey,
} from './types'

export type BuildReportInput = {
  catalog: ContentCatalog
  lessonDate: string
  startTime: string | null
  trainingType: TrainingTypeKey
  intensity: LessonIntensity
  focusKeys: FocusKey[]
  /** 지도자가 적은 실제 진행 내용 */
  actualContent: string
  coachComment: string
  /** 지도자가 직접 수정한 자율 훈련(줄바꿈 구분). 비어 있으면 자동 구성 */
  selfTrainingOverride: string
  level: MemberLevel | null
  nextLessonDate: string | null
  recentWeeklyKm: number | null
  recentHighIntensityCount: number
  restSignal: 'pain' | 'tired' | null
  hasInjuryHistory: boolean
}

export function daysBetween(fromDate: string, toDate: string): number {
  return differenceInCalendarDays(parseISO(toDate), parseISO(fromDate))
}

/** 지도자가 직접 적은 자율 훈련 → 체크리스트 */
export function parseSelfTrainingOverride(text: string): SelfTrainingItem[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s\-•*·\d.)]+/, '').trim())
    .filter(Boolean)
    .slice(0, 10)
    .map((line, index) => ({
      id: `custom-${index + 1}`,
      label: line.length > 60 ? `${line.slice(0, 57)}…` : line,
      detail: line.length > 60 ? line : '',
      intensity: 'low' as const,
    }))
}

export function buildLessonReport(input: BuildReportInput): LessonReportData {
  const type = input.catalog.trainingTypes[input.trainingType]
  const focus = input.focusKeys
    .map((key) => input.catalog.focusPoints[key])
    .filter(Boolean)
    .map((row) => ({ key: row.key, label: row.label, reviewPoint: row.reviewPoint }))

  const soloCautions = [
    ...type.soloCautions,
    ...input.focusKeys
      .map((key) => input.catalog.focusPoints[key]?.soloTip)
      .filter((tip): tip is string => Boolean(tip)),
  ]

  const daysToNextLesson =
    input.nextLessonDate != null ? daysBetween(input.lessonDate, input.nextLessonDate) : null

  let selfTraining: SelfTrainingPlan
  const override = input.selfTrainingOverride.trim()
  if (override) {
    const customItems = parseSelfTrainingOverride(override)
    selfTraining = {
      mode: 'custom',
      notes: ['지도자가 직접 구성한 자율 훈련입니다.'],
      items: customItems,
    }
    if (input.restSignal) {
      // 통증/피로 등록이 있으면 지도자 지정 훈련이라도 휴식 안내를 앞에 둔다.
      const rest = buildRestPlan(input.restSignal)
      selfTraining = {
        mode: 'custom',
        notes: [...rest.notes, ...selfTraining.notes],
        items: selfTraining.items,
      }
    }
  } else {
    selfTraining = buildSelfTraining({
      level: input.level,
      lessonIntensity: input.intensity,
      focusKeys: input.focusKeys,
      focusCatalog: input.catalog.focusPoints,
      daysToNextLesson,
      recentWeeklyKm: input.recentWeeklyKm,
      recentHighIntensityCount: input.recentHighIntensityCount,
      restSignal: input.restSignal,
      hasInjuryHistory: input.hasInjuryHistory,
    })
  }

  const recovery = buildRecoveryGuide({
    lessonIntensity: input.intensity,
    daysToNextLesson,
    restSignal: input.restSignal,
  })

  const actual = input.actualContent.trim()
  const comment = input.coachComment.trim()

  return {
    version: 1,
    lessonDate: input.lessonDate,
    startTime: input.startTime,
    trainingType: { key: type.key, label: type.label },
    intensity: input.intensity,
    intensityLabel: INTENSITY_LABELS[input.intensity],
    todaySummary: actual || type.description,
    trainingDescription: type.description,
    purpose: type.purpose,
    effects: type.effects,
    focus,
    soloCautions,
    selfTraining,
    recovery,
    coachComment: comment || null,
    level: {
      value: input.level,
      label: input.level ? LEVEL_LABELS[input.level] : '수준 미확인',
    },
    nextLessonDate: input.nextLessonDate,
  }
}

/** 체크리스트 완료율(선택 항목 제외한 필수 항목 기준, 필수가 없으면 전체) */
export function checklistProgress(
  items: SelfTrainingItem[],
  checked: Record<string, boolean | undefined>,
): { done: number; total: number; percent: number; requiredDone: boolean } {
  const required = items.filter((row) => !row.optional)
  const basis = required.length > 0 ? required : items
  const done = basis.filter((row) => checked[row.id]).length
  const total = basis.length
  return {
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    requiredDone: total > 0 && done === total,
  }
}

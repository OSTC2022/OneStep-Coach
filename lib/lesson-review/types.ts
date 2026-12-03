/**
 * 레슨 종료 후 복습·자율 훈련 안내 — 공용 타입
 * (순수 타입 모듈: DB/네트워크 의존 없음)
 */

export const TRAINING_TYPE_KEYS = [
  'easy_run',
  'threshold_run',
  'interval_run',
  'tempo_run',
  'lsd',
  'buildup_run',
  'recovery_run',
  'running_drills',
  'strength_training',
  'other',
] as const
export type TrainingTypeKey = (typeof TRAINING_TYPE_KEYS)[number]

export const INTENSITY_KEYS = ['low', 'medium', 'high'] as const
export type LessonIntensity = (typeof INTENSITY_KEYS)[number]

export const INTENSITY_LABELS: Record<LessonIntensity, string> = {
  low: '낮음',
  medium: '보통',
  high: '높음',
}

export const FOCUS_KEYS = [
  'form',
  'arm_swing',
  'landing',
  'cadence',
  'breathing',
  'pace_control',
  'pelvic_stability',
  'ground_reaction',
  'cardio_endurance',
  'muscular_endurance',
] as const
export type FocusKey = (typeof FOCUS_KEYS)[number]

export type MemberLevel = 1 | 2 | 3 | 4 | 5

export const LEVEL_LABELS: Record<MemberLevel, string> = {
  1: 'LEVEL 1 · 입문',
  2: 'LEVEL 2 · 초급',
  3: 'LEVEL 3 · 중급',
  4: 'LEVEL 4 · 상급',
  5: 'LEVEL 5 · 선수',
}

export type ConditionKey = 'good' | 'normal' | 'tired' | 'pain'

export const CONDITION_LABELS: Record<ConditionKey, string> = {
  good: '좋음',
  normal: '보통',
  tired: '피곤함',
  pain: '통증 있음',
}

export type NotifyStatus =
  | 'pending' // 아직 발송 전 (자동 발송 OFF 등)
  | 'sending' // 발송 진행 중(중복 방지 락)
  | 'sent' // 실제 발송 성공
  | 'mock_sent' // 모의 발송 성공 (실제 발송 아님)
  | 'failed' // 발송 실패 — 재발송 가능
  | 'skipped' // 연락처 없음 등 발송 불가

export const NOTIFY_STATUS_LABELS: Record<NotifyStatus, string> = {
  pending: '발송 대기',
  sending: '발송 중',
  sent: '발송 완료',
  mock_sent: '모의 발송',
  failed: '발송 실패',
  skipped: '발송 불가',
}

/** 자율 훈련 한 줄(체크리스트 항목) */
export type SelfTrainingItem = {
  /** 체크 기록용 안정 ID (리포트 내에서 유일) */
  id: string
  label: string
  detail: string
  /** rest = 휴식 */
  intensity: 'rest' | 'low' | 'medium' | 'high'
  durationMin?: number
  /** 선택 항목(여유가 있을 때만) */
  optional?: boolean
}

export type SelfTrainingMode = 'rest' | 'conservative' | 'normal' | 'custom'

export type SelfTrainingPlan = {
  mode: SelfTrainingMode
  /** 왜 이렇게 구성했는지 (회원에게도 그대로 보여준다) */
  notes: string[]
  items: SelfTrainingItem[]
}

export type RecoveryGuide = {
  title: string
  items: string[]
}

/** 회원에게 보여주는 리포트 스냅샷 (DB jsonb) */
export type LessonReportData = {
  version: 1
  lessonDate: string
  startTime: string | null
  trainingType: { key: TrainingTypeKey; label: string }
  intensity: LessonIntensity
  intensityLabel: string
  /** 오늘 진행한 훈련(지도자가 적은 실제 내용이 있으면 우선) */
  todaySummary: string
  /** 기본 훈련 설명 */
  trainingDescription: string
  purpose: string
  effects: string[]
  focus: Array<{ key: FocusKey; label: string; reviewPoint: string }>
  soloCautions: string[]
  selfTraining: SelfTrainingPlan
  recovery: RecoveryGuide
  coachComment: string | null
  level: { value: MemberLevel | null; label: string }
  nextLessonDate: string | null
}

export type TrainingTypeContent = {
  key: TrainingTypeKey
  label: string
  /** 훈련이 무엇인지 쉬운 설명 */
  description: string
  purpose: string
  effects: string[]
  soloCautions: string[]
  defaultIntensity: LessonIntensity
  sortOrder: number
}

export type FocusPointContent = {
  key: FocusKey
  label: string
  /** 오늘 지도 내용을 복습하는 한 줄 */
  reviewPoint: string
  /** 혼자 연습할 때 주의할 점 */
  soloTip: string
  /** 자율 훈련 후보(드릴) */
  drill: { label: string; detail: string; durationMin: number }
  sortOrder: number
}

export type ContentCatalog = {
  trainingTypes: Record<TrainingTypeKey, TrainingTypeContent>
  focusPoints: Record<FocusKey, FocusPointContent>
}

export function isTrainingTypeKey(value: unknown): value is TrainingTypeKey {
  return typeof value === 'string' && (TRAINING_TYPE_KEYS as readonly string[]).includes(value)
}
export function isFocusKey(value: unknown): value is FocusKey {
  return typeof value === 'string' && (FOCUS_KEYS as readonly string[]).includes(value)
}
export function isIntensity(value: unknown): value is LessonIntensity {
  return typeof value === 'string' && (INTENSITY_KEYS as readonly string[]).includes(value)
}
export function isConditionKey(value: unknown): value is ConditionKey {
  return value === 'good' || value === 'normal' || value === 'tired' || value === 'pain'
}

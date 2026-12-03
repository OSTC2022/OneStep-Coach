/**
 * ONE STEP ADAPTIVE COACHING — 도메인 타입
 * 이 모듈은 DB·외부 API 와 무관한 순수 타입/로직 계층이다. (테스트 전용 Mock 데이터로 동작)
 */

export const RECORD_LEVELS = ['ELITE', 'ADVANCED', 'INTERMEDIATE', 'BEGINNER', 'STARTER'] as const
export type RecordLevel = (typeof RECORD_LEVELS)[number]

export const VOLUME_LEVELS = ['HIGH VOLUME', 'MEDIUM VOLUME', 'LOW VOLUME', 'RETURN TO RUN'] as const
export type VolumeLevel = (typeof VOLUME_LEVELS)[number]

export const GOAL_EVENTS = [
  '5K',
  '10K',
  'HALF MARATHON',
  'FULL MARATHON',
  'FITNESS',
  'WEIGHT MANAGEMENT',
] as const
export type GoalEvent = (typeof GOAL_EVENTS)[number]

export const MARATHON_TARGETS = [
  'SUB 2:30',
  'SUB 2:45',
  'SUB 3:00',
  'SUB 3:15',
  'SUB 3:30',
  'SUB 3:45',
  'SUB 4:00',
  'SUB 4:30',
  'SUB 5:00',
  'FINISHER',
] as const
export type MarathonTarget = (typeof MARATHON_TARGETS)[number]

export const WORKOUT_TYPES = [
  'EASY RUN',
  'RECOVERY RUN',
  'LSD',
  'LONG RUN',
  'TEMPO RUN',
  'THRESHOLD RUN',
  'PROGRESSION RUN',
  'FARTLEK',
  'INTERVAL',
  'REPETITION',
  'HILL TRAINING',
  'MARATHON PACE RUN',
  'SPEED TRAINING',
  'STRENGTH TRAINING',
  'MOBILITY',
  'REST',
] as const
export type WorkoutType = (typeof WORKOUT_TYPES)[number]

export const INTERVAL_KINDS = [
  '200m',
  '400m',
  '600m',
  '800m',
  '1000m',
  '1200m',
  '1600m',
  '2000m',
  '3000m',
  '복합 인터벌',
  '시간 기반 인터벌',
] as const
export type IntervalKind = (typeof INTERVAL_KINDS)[number]

export const TRAINING_PHASES = [
  'Base',
  'Build',
  'Specific',
  'Peak',
  'Taper',
  'Race',
  'Recovery',
] as const
export type TrainingPhase = (typeof TRAINING_PHASES)[number]

export type Gender = 'M' | 'F'

/** 0=월 … 6=일 */
export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6
export const DAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const

export type PaceZoneKey =
  | 'recovery'
  | 'easy'
  | 'long'
  | 'marathon'
  | 'threshold'
  | 'tempo'
  | 'interval'
  | 'repetition'

export const PACE_ZONE_KEYS: PaceZoneKey[] = [
  'recovery',
  'easy',
  'long',
  'marathon',
  'threshold',
  'tempo',
  'interval',
  'repetition',
]

export const PACE_ZONE_LABELS: Record<PaceZoneKey, string> = {
  recovery: 'Recovery Pace',
  easy: 'Easy Pace',
  long: 'Long Run Pace',
  marathon: 'Marathon Pace',
  threshold: 'Threshold Pace',
  tempo: 'Tempo Pace',
  interval: 'Interval Pace',
  repetition: 'Repetition Pace',
}

export type PaceMethod = 'fitness_index' | 'onestep'

export type RaceRecord = {
  distanceM: number
  timeSec: number
  /** YYYY-MM-DD */
  date?: string
  label?: string
}

export type ConditionSnapshot = {
  sleepHours?: number
  /** 0~10 */
  fatigue?: number
  /** 0~10 */
  soreness?: number
  pain?: boolean
  painArea?: string
  /** 0~1 최근 훈련 수행률 */
  recentCompletion?: number
  injuryHistory?: string
  coachNotes?: string
}

export type MemberProfile = {
  id: string
  name: string
  group?: string
  age?: number
  gender?: Gender
  heightCm?: number
  weightKg?: number
  runningYears?: number
  sessionsPerWeek?: number
  availableDays?: DayIndex[]
  minutesPerDay?: number
  records: {
    t1kSec?: number
    t3kSec?: number
    pb5kSec?: number
    pb10kSec?: number
    pbHalfSec?: number
    pbFullSec?: number
  }
  recentRace?: RaceRecord
  avgWeeklyKm4w?: number
  longestRunKm?: number
  avgHr?: number
  maxHr?: number
  vo2max?: number
  goal: {
    event?: GoalEvent
    raceName?: string
    /** YYYY-MM-DD */
    raceDate?: string
    goalTimeSec?: number
    /** 코치가 직접 지정한 마라톤 목표 */
    marathonTargetOverride?: MarathonTarget
  }
  condition: ConditionSnapshot
  /** 코치가 직접 변경·고정한 분류 */
  override?: {
    recordLevel?: RecordLevel
    volumeLevel?: VolumeLevel
    locked?: boolean
  }
}

export type RepRecoveryMode = 'jog' | 'walk' | 'rest'

export type WorkoutTemplate = {
  id: string
  name: string
  purpose: string
  type: WorkoutType
  intervalKind?: IntervalKind
  warmup: string
  main: {
    /** 반복 거리(m) */
    repDistanceM?: number
    /** 시간 기반 반복(초) */
    repTimeSec?: number
    reps?: number
    sets?: number
    /** 연속주 거리(km) */
    distanceKm?: number
    /** 연속주 시간(분) */
    durationMin?: number
    /** 세트 간 회복(초) */
    setRecoverySec?: number
    repRecoveryMode: RepRecoveryMode
    /** 기준(INTERMEDIATE) 반복 간 회복(초) */
    repRecoverySec?: number
  }
  zone?: PaceZoneKey
  /** 목표 심박수 범위: 최대 심박수 대비 % */
  hrPctRange?: [number, number]
  rpe: number
  maxVolumeKm?: number
  minVolumeKm?: number
  cooldown: string
  coachComment: string
  applicableLevels: RecordLevel[]
  applicableGoals: GoalEvent[]
  applicablePhases: TrainingPhase[]
  active: boolean
}

export type PaceRange = { minSec: number; maxSec: number }

export type PaceTable = {
  method: PaceMethod
  /** 기준이 된 5K 환산 기록(초) */
  fiveKEquivalentSec: number
  /** 공식 VDOT 가 아닌 원스텝 자체 추정 지수 (method=fitness_index 일 때만) */
  fitnessIndex?: number
  zones: Record<PaceZoneKey, PaceRange>
  basis: string
  confidence: 'high' | 'medium' | 'low'
  notes: string[]
}

export type RacePace = {
  distanceM: number
  goalTimeSec: number
  paceSecPerKm: number
}

export type PersonalWorkoutStatus = 'ready' | 'substituted' | 'needs_review' | 'blocked'

export type PersonalWorkout = {
  templateId: string
  name: string
  type: WorkoutType
  status: PersonalWorkoutStatus
  paceRange?: PaceRange
  paceZone?: PaceZoneKey
  repDistanceM?: number
  repTimeSec?: number
  reps?: number
  sets?: number
  totalDistanceKm?: number
  totalMinutes?: number
  recoverySec?: number
  recoveryMode?: RepRecoveryMode
  setRecoverySec?: number
  rpe: number
  hrRange?: [number, number]
  warmup: string
  cooldown: string
  /** 대체 훈련 */
  alternative?: string
  coachComment: string
  /** 계산이 이렇게 된 이유 */
  reasons: string[]
  flags: string[]
}

export type DayPlan = {
  day: DayIndex
  templateId: string | null
  workout?: PersonalWorkout
  note?: string
  moved?: boolean
}

export type WeeklyScheduleStatus = 'draft' | 'approved'

export type MemberWeeklySchedule = {
  memberId: string
  weekStart: string
  status: WeeklyScheduleStatus
  days: DayPlan[]
  warnings: string[]
}

export type TrainingLog = {
  id: string
  memberId: string
  /** YYYY-MM-DD */
  date: string
  planned: WorkoutType
  completed: boolean
  rpe?: number
  distanceKm?: number
  durationMin?: number
  avgPaceSecPerKm?: number
  avgHr?: number
  fatigue?: number
  soreness?: number
  pain?: boolean
  sleepHours?: number
}

export type ClassificationResult = {
  recordLevel: RecordLevel | null
  volumeLevel: VolumeLevel | null
  goalEvent: GoalEvent | null
  marathonTarget: MarathonTarget | null
  locked: boolean
  reasons: string[]
}

export type AdjustmentStatus =
  | 'maintain'
  | 'reduce_volume'
  | 'reduce_intensity'
  | 'recovery'
  | 'rest'
  | 'coach_review'

export type ConditionSignalCode =
  | 'pain'
  | 'repeated_failure'
  | 'volume_spike'
  | 'high_intensity_cluster'
  | 'persistent_fatigue'
  | 'long_absence'
  | 'no_data'

export type ConditionSignal = {
  code: ConditionSignalCode
  severity: 'info' | 'warn' | 'danger'
  message: string
}

export type ConditionAnalysis = {
  status: AdjustmentStatus
  signals: ConditionSignal[]
  /** true 면 고강도 자동 배정 보류 */
  blockHighIntensity: boolean
  reasons: string[]
}

export type MemberHealth = 'green' | 'yellow' | 'red' | 'gray'

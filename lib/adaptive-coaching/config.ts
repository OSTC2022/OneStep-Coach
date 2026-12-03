import type {
  GoalEvent,
  PaceMethod,
  PaceZoneKey,
  RecordLevel,
  TrainingPhase,
  VolumeLevel,
  WorkoutType,
} from './types'

/**
 * 관리자가 "훈련 처방 기준 설정" 화면에서 수정하는 값.
 * 아래 기본값은 UI·기능 테스트용 초기값이며 실제 회원에게 그대로 처방하지 않는다.
 */
export type AdminSettings = {
  paceMethod: PaceMethod
  classification: {
    /** 5K 환산 기록(초) 상한. 미만이면 해당 수준 */
    record: Record<'M' | 'F', Record<Exclude<RecordLevel, 'STARTER'>, number>>
    /** 최근 4주 평균 주간 거리(km) 하한 */
    volume: { high: number; medium: number; low: number }
    /** 이 기간(일)보다 오래된 대회 기록은 "오래됨" */
    staleRecordDays: number
    /** 이 기간(일) 동안 훈련 기록이 없으면 RETURN TO RUN */
    returnToRunAbsenceDays: number
  }
  /** onestep 방식: 5K 환산 페이스 대비 배수 (작을수록 빠름) */
  onestepZones: Record<PaceZoneKey, { min: number; max: number }>
  /** fitness_index 방식: 최대산소섭취 대비 강도 비율 */
  fitnessZones: Record<PaceZoneKey, { min: number; max: number }>
  /** 페이스 보정 범위(초/km). 계산 결과에 ±보정 */
  paceAdjustSecPerKm: number
  /** 훈련 유형 → 사용할 페이스 구간 */
  zoneByType: Partial<Record<WorkoutType, PaceZoneKey>>
  /** 수준별 반복 수 배수와 반복 거리 상한 */
  levelRules: Record<
    RecordLevel,
    { repsScale: number; repDistanceCapM?: number; mode: 'normal' | 'run_walk'; volumeScale: number }
  >
  volumeFactor: Record<VolumeLevel, number>
  phaseFactor: Record<TrainingPhase, number>
  /** 반복 간 회복 비율(반복 시간 대비) — INTERMEDIATE 가 기준 */
  recoveryRatio: Record<RecordLevel, number>
  safety: {
    /** 같은 주 연속 고강도 허용 일수 */
    maxConsecutiveHard: number
    blockHardOnPain: boolean
    /** 피로도 이상이면 고강도 대체 */
    fatigueRecoveryThreshold: number
    fatigueRestThreshold: number
    /** 직전 3주 평균 대비 주간 거리 급증 임계(배) */
    weeklySpikeRatio: number
    /** 주간 고강도 횟수 임계 */
    hardPerWeekLimit: number
    /** 단일 롱런 상한: 최장거리 대비 배수 */
    longRunGrowthRatio: number
  }
  race: {
    supportedWeeks: number[]
    minWeeksByEvent: Record<GoalEvent, number>
    minWeeklyKmByEvent: Record<GoalEvent, number>
    /** 남은 주당 허용 개선율(%) */
    improvementPctPerWeek: number
    maxImprovementPct: number
  }
}

export const DEFAULT_SETTINGS: AdminSettings = {
  paceMethod: 'onestep',
  classification: {
    record: {
      M: { ELITE: 990, ADVANCED: 1170, INTERMEDIATE: 1440, BEGINNER: 1800 },
      F: { ELITE: 1140, ADVANCED: 1350, INTERMEDIATE: 1680, BEGINNER: 2100 },
    },
    volume: { high: 60, medium: 35, low: 15 },
    staleRecordDays: 120,
    returnToRunAbsenceDays: 28,
  },
  onestepZones: {
    recovery: { min: 1.36, max: 1.5 },
    easy: { min: 1.2, max: 1.34 },
    long: { min: 1.22, max: 1.36 },
    marathon: { min: 1.1, max: 1.16 },
    threshold: { min: 1.04, max: 1.08 },
    tempo: { min: 1.06, max: 1.1 },
    interval: { min: 0.95, max: 1.0 },
    repetition: { min: 0.89, max: 0.94 },
  },
  fitnessZones: {
    recovery: { min: 0.58, max: 0.64 },
    easy: { min: 0.62, max: 0.7 },
    long: { min: 0.64, max: 0.72 },
    marathon: { min: 0.78, max: 0.83 },
    threshold: { min: 0.83, max: 0.88 },
    tempo: { min: 0.8, max: 0.86 },
    interval: { min: 0.95, max: 1.0 },
    repetition: { min: 1.03, max: 1.1 },
  },
  paceAdjustSecPerKm: 0,
  zoneByType: {
    'EASY RUN': 'easy',
    'RECOVERY RUN': 'recovery',
    LSD: 'long',
    'LONG RUN': 'long',
    'TEMPO RUN': 'tempo',
    'THRESHOLD RUN': 'threshold',
    'PROGRESSION RUN': 'easy',
    FARTLEK: 'tempo',
    INTERVAL: 'interval',
    REPETITION: 'repetition',
    'HILL TRAINING': 'interval',
    'MARATHON PACE RUN': 'marathon',
    'SPEED TRAINING': 'repetition',
  },
  levelRules: {
    ELITE: { repsScale: 1.6, mode: 'normal', volumeScale: 1.25 },
    ADVANCED: { repsScale: 1.2, mode: 'normal', volumeScale: 1.1 },
    INTERMEDIATE: { repsScale: 1, mode: 'normal', volumeScale: 1 },
    BEGINNER: { repsScale: 0.8, repDistanceCapM: 600, mode: 'normal', volumeScale: 0.8 },
    STARTER: { repsScale: 0.6, mode: 'run_walk', volumeScale: 0.55 },
  },
  volumeFactor: {
    'HIGH VOLUME': 1.1,
    'MEDIUM VOLUME': 1,
    'LOW VOLUME': 0.85,
    'RETURN TO RUN': 0.6,
  },
  phaseFactor: {
    Base: 0.9,
    Build: 1,
    Specific: 1.05,
    Peak: 1,
    Taper: 0.65,
    Race: 0.3,
    Recovery: 0.5,
  },
  recoveryRatio: {
    ELITE: 0.5,
    ADVANCED: 0.6,
    INTERMEDIATE: 0.75,
    BEGINNER: 1,
    STARTER: 1.5,
  },
  safety: {
    maxConsecutiveHard: 1,
    blockHardOnPain: true,
    fatigueRecoveryThreshold: 7,
    fatigueRestThreshold: 9,
    weeklySpikeRatio: 1.3,
    hardPerWeekLimit: 3,
    longRunGrowthRatio: 1.15,
  },
  race: {
    supportedWeeks: [4, 8, 10, 12, 16, 20],
    minWeeksByEvent: {
      '5K': 4,
      '10K': 6,
      'HALF MARATHON': 10,
      'FULL MARATHON': 14,
      FITNESS: 0,
      'WEIGHT MANAGEMENT': 0,
    },
    minWeeklyKmByEvent: {
      '5K': 10,
      '10K': 15,
      'HALF MARATHON': 25,
      'FULL MARATHON': 35,
      FITNESS: 0,
      'WEIGHT MANAGEMENT': 0,
    },
    improvementPctPerWeek: 0.5,
    maxImprovementPct: 8,
  },
}

export function cloneSettings(settings: AdminSettings): AdminSettings {
  return JSON.parse(JSON.stringify(settings)) as AdminSettings
}

import type { WorkoutType } from './types'

/** 고강도(회복이 필요한) 훈련 유형 */
export const HARD_TYPES: ReadonlySet<WorkoutType> = new Set<WorkoutType>([
  'INTERVAL',
  'REPETITION',
  'HILL TRAINING',
  'SPEED TRAINING',
  'THRESHOLD RUN',
  'TEMPO RUN',
  'FARTLEK',
])

/** 반복(인터벌) 형태로 처방되는 유형 */
export const REPEAT_TYPES: ReadonlySet<WorkoutType> = new Set<WorkoutType>([
  'INTERVAL',
  'REPETITION',
  'HILL TRAINING',
  'SPEED TRAINING',
])

/** 달리기가 아닌 보조 유형 */
export const NON_RUN_TYPES: ReadonlySet<WorkoutType> = new Set<WorkoutType>([
  'STRENGTH TRAINING',
  'MOBILITY',
  'REST',
])

export const LONG_TYPES: ReadonlySet<WorkoutType> = new Set<WorkoutType>([
  'LSD',
  'LONG RUN',
  'MARATHON PACE RUN',
])

export const isHardType = (type: WorkoutType) => HARD_TYPES.has(type)
export const isRepeatType = (type: WorkoutType) => REPEAT_TYPES.has(type)
export const isNonRunType = (type: WorkoutType) => NON_RUN_TYPES.has(type)

/** 주간 스케줄 배정 우선순위(큰 값일수록 유지) */
export function workoutPriority(type: WorkoutType): number {
  if (LONG_TYPES.has(type)) return 90
  if (type === 'INTERVAL' || type === 'REPETITION' || type === 'SPEED TRAINING') return 85
  if (type === 'TEMPO RUN' || type === 'THRESHOLD RUN' || type === 'HILL TRAINING') return 80
  if (type === 'FARTLEK' || type === 'PROGRESSION RUN') return 70
  if (type === 'EASY RUN') return 50
  if (type === 'STRENGTH TRAINING') return 40
  if (type === 'RECOVERY RUN') return 35
  if (type === 'MOBILITY') return 20
  return 0
}

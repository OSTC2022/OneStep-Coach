/**
 * 테스트 전용 Mock 데이터 — 실제 회원·개인정보와 무관한 가상 데이터.
 * 로그 날짜는 today 기준 상대 날짜로 만들어 언제 열어도 분석 신호가 유지된다.
 */
import { addDays } from './format'
import type { WeeklyTemplate } from './schedule'
import type {
  DayIndex,
  IntervalKind,
  MemberProfile,
  RecordLevel,
  TrainingLog,
  WorkoutTemplate,
  WorkoutType,
} from './types'
import { RECORD_LEVELS } from './types'

const ALL_LEVELS = [...RECORD_LEVELS] as RecordLevel[]
const RUN_GOALS = ['5K', '10K', 'HALF MARATHON', 'FULL MARATHON', 'FITNESS', 'WEIGHT MANAGEMENT'] as const

function tpl(
  id: string,
  name: string,
  type: WorkoutType,
  extra: Partial<Omit<WorkoutTemplate, 'main'>> & { main?: Partial<WorkoutTemplate['main']> } = {},
): WorkoutTemplate {
  const { main, ...rest } = extra
  return {
    id,
    name,
    purpose: '',
    type,
    warmup: '조깅 10분 + 드릴',
    main: { repRecoveryMode: 'jog', ...main },
    rpe: 5,
    cooldown: '조깅 8분 + 스트레칭',
    coachComment: '컨디션에 맞춰 안정적으로 진행하세요.',
    applicableLevels: ALL_LEVELS,
    applicableGoals: [...RUN_GOALS],
    applicablePhases: ['Base', 'Build', 'Specific', 'Peak', 'Taper'],
    active: true,
    ...rest,
  }
}

function interval(
  id: string,
  kind: IntervalKind,
  repM: number,
  reps: number,
  recSec: number,
  type: WorkoutType = 'INTERVAL',
): WorkoutTemplate {
  return tpl(id, `${repM}m ${type}`, type, {
    intervalKind: kind,
    purpose: `${kind} 반복으로 속도·유산소 능력 향상`,
    zone: type === 'REPETITION' ? 'repetition' : 'interval',
    rpe: type === 'REPETITION' ? 8 : 7,
    hrPctRange: [0.88, 0.97],
    main: { repDistanceM: repM, reps, repRecoverySec: recSec, repRecoveryMode: 'jog' },
    coachComment: '일정한 페이스를 유지하며 마지막 세트까지 안정적으로 진행해 주세요.',
    applicablePhases: ['Base', 'Build', 'Specific', 'Peak'],
  })
}

export function buildMockTemplates(): WorkoutTemplate[] {
  return [
    tpl('t-easy', 'EASY RUN', 'EASY RUN', {
      purpose: '유산소 기반 형성',
      rpe: 4,
      hrPctRange: [0.65, 0.75],
      warmup: '걷기 5분',
      cooldown: '스트레칭 5분',
      main: { durationMin: 40 },
      applicablePhases: ['Base', 'Build', 'Specific', 'Peak', 'Taper', 'Recovery'],
    }),
    tpl('t-recovery', 'RECOVERY RUN', 'RECOVERY RUN', {
      purpose: '피로 회복',
      rpe: 3,
      warmup: '걷기 3분',
      cooldown: '스트레칭 5분',
      main: { durationMin: 30 },
      applicablePhases: ['Base', 'Build', 'Specific', 'Peak', 'Taper', 'Recovery'],
    }),
    tpl('t-lsd', 'LSD', 'LSD', {
      purpose: '장거리 지구력',
      rpe: 4,
      warmup: '걷기 5분',
      cooldown: '스트레칭 10분',
      main: { durationMin: 90 },
      maxVolumeKm: 30,
      applicablePhases: ['Base', 'Build', 'Specific', 'Peak'],
    }),
    tpl('t-long', 'LONG RUN', 'LONG RUN', {
      purpose: '롱런 지구력',
      rpe: 5,
      main: { distanceKm: 16 },
      maxVolumeKm: 35,
      applicablePhases: ['Base', 'Build', 'Specific', 'Peak'],
    }),
    tpl('t-tempo', 'TEMPO RUN', 'TEMPO RUN', {
      purpose: '젖산 역치 향상',
      rpe: 7,
      hrPctRange: [0.85, 0.92],
      main: { distanceKm: 6 },
      applicablePhases: ['Base', 'Build', 'Specific', 'Peak'],
    }),
    tpl('t-threshold', 'THRESHOLD RUN', 'THRESHOLD RUN', {
      purpose: '역치 페이스 유지력',
      rpe: 7,
      main: { distanceKm: 5 },
      applicablePhases: ['Build', 'Specific', 'Peak'],
    }),
    tpl('t-progression', 'PROGRESSION RUN', 'PROGRESSION RUN', {
      purpose: '후반 페이스 상승 연습',
      rpe: 6,
      main: { distanceKm: 8 },
    }),
    tpl('t-fartlek', 'FARTLEK', 'FARTLEK', {
      purpose: '속도 변화 적응',
      rpe: 6,
      main: { durationMin: 40 },
      applicablePhases: ['Base', 'Build', 'Specific'],
    }),
    interval('t-int-200', '200m', 200, 12, 60),
    interval('t-int-400', '400m', 400, 10, 75),
    interval('t-int-600', '600m', 600, 8, 90),
    interval('t-int-800', '800m', 800, 6, 100),
    interval('t-int-1000', '1000m', 1000, 5, 120),
    interval('t-int-1200', '1200m', 1200, 4, 130),
    interval('t-int-1600', '1600m', 1600, 3, 150),
    interval('t-int-2000', '2000m', 2000, 3, 180),
    interval('t-int-3000', '3000m', 3000, 2, 240),
    tpl('t-int-mixed', '복합 인터벌 (400/800/1200 평균 800m)', 'INTERVAL', {
      intervalKind: '복합 인터벌',
      purpose: '다양한 거리 반복으로 페이스 감각 향상',
      zone: 'interval',
      rpe: 7,
      main: { repDistanceM: 800, reps: 6, repRecoverySec: 100, repRecoveryMode: 'jog' },
      applicablePhases: ['Build', 'Specific', 'Peak'],
    }),
    tpl('t-int-time', '시간 기반 인터벌 (3분 × 6)', 'INTERVAL', {
      intervalKind: '시간 기반 인터벌',
      purpose: '시간 기준 고강도 반복',
      zone: 'interval',
      rpe: 7,
      main: { repTimeSec: 180, reps: 6, repRecoverySec: 90, repRecoveryMode: 'jog' },
      applicablePhases: ['Build', 'Specific', 'Peak'],
    }),
    interval('t-rep-400', '400m', 400, 8, 90, 'REPETITION'),
    tpl('t-hill', 'HILL TRAINING', 'HILL TRAINING', {
      purpose: '하체 근력·러닝 이코노미',
      rpe: 8,
      main: { repDistanceM: 200, reps: 8, repRecoverySec: 90, repRecoveryMode: 'walk' },
      applicablePhases: ['Base', 'Build', 'Specific'],
    }),
    tpl('t-mp', 'MARATHON PACE RUN', 'MARATHON PACE RUN', {
      purpose: '마라톤 페이스 적응',
      rpe: 6,
      main: { distanceKm: 12 },
      applicablePhases: ['Specific', 'Peak'],
    }),
    tpl('t-speed', 'SPEED TRAINING', 'SPEED TRAINING', {
      purpose: '스피드·신경근 자극',
      zone: 'repetition',
      rpe: 8,
      main: { repDistanceM: 200, reps: 10, repRecoverySec: 90, repRecoveryMode: 'walk' },
      applicablePhases: ['Build', 'Specific', 'Peak'],
    }),
    tpl('t-strength', 'STRENGTH TRAINING', 'STRENGTH TRAINING', {
      purpose: '부상 예방·근력',
      rpe: 5,
      main: { durationMin: 40 },
    }),
    tpl('t-mobility', 'MOBILITY', 'MOBILITY', {
      purpose: '가동성·회복',
      rpe: 2,
      main: { durationMin: 20 },
    }),
    tpl('t-rest', 'REST', 'REST', { purpose: '완전 휴식', rpe: 0 }),
  ]
}

/** 지도자가 한 번만 작성하는 공통 주간 프로그램(예시) */
export function buildMockWeeklyTemplate(): WeeklyTemplate {
  const d = (day: DayIndex, templateId: string, altTemplateId?: string) => ({
    day,
    templateId,
    altTemplateId,
  })
  return {
    id: 'wk-default',
    name: '기본 주간 프로그램',
    days: [
      d(0, 't-recovery'),
      d(1, 't-int-1000'),
      d(2, 't-easy'),
      d(3, 't-tempo'),
      d(4, 't-rest'),
      d(5, 't-easy', 't-strength'),
      d(6, 't-lsd'),
    ],
  }
}

function member(partial: Partial<MemberProfile> & { id: string; name: string }): MemberProfile {
  return {
    records: {},
    goal: {},
    condition: {},
    ...partial,
  }
}

export function buildMockMembers(today: string): MemberProfile[] {
  return [
    member({
      id: 'm01',
      name: '테스트 회원 01',
      group: 'A반',
      age: 27,
      gender: 'M',
      runningYears: 9,
      sessionsPerWeek: 6,
      availableDays: [0, 1, 2, 3, 5, 6],
      minutesPerDay: 120,
      records: { pb5kSec: 15 * 60 + 50, pb10kSec: 33 * 60 + 20 },
      recentRace: { distanceM: 10000, timeSec: 33 * 60 + 40, date: addDays(today, -30), label: '10km 대회' },
      avgWeeklyKm4w: 85,
      longestRunKm: 32,
      avgHr: 148,
      maxHr: 192,
      vo2max: 72,
      goal: { event: 'FULL MARATHON', raceName: '테스트 마라톤', raceDate: addDays(today, 16 * 7), goalTimeSec: 2 * 3600 + 28 * 60 },
      condition: { sleepHours: 7.5, fatigue: 3, soreness: 2, recentCompletion: 0.95 },
    }),
    member({
      id: 'm02',
      name: '테스트 회원 02',
      group: 'A반',
      age: 31,
      gender: 'F',
      runningYears: 6,
      sessionsPerWeek: 5,
      availableDays: [0, 1, 3, 5, 6],
      minutesPerDay: 90,
      records: { pb5kSec: 19 * 60 + 40, pb10kSec: 41 * 60 },
      recentRace: { distanceM: 10000, timeSec: 42 * 60, date: addDays(today, -40), label: '10km 대회' },
      avgWeeklyKm4w: 55,
      longestRunKm: 24,
      maxHr: 188,
      goal: { event: 'HALF MARATHON', raceName: '테스트 하프', raceDate: addDays(today, 12 * 7), goalTimeSec: 1 * 3600 + 32 * 60 },
      condition: { sleepHours: 7, fatigue: 4, soreness: 3, recentCompletion: 0.88 },
    }),
    member({
      id: 'm03',
      name: '테스트 회원 03',
      group: 'B반',
      age: 38,
      gender: 'M',
      runningYears: 3,
      sessionsPerWeek: 4,
      availableDays: [1, 3, 5, 6],
      minutesPerDay: 75,
      records: { pb5kSec: 23 * 60, pb10kSec: 49 * 60 },
      recentRace: { distanceM: 5000, timeSec: 22 * 60 + 30, date: addDays(today, -21), label: '5km 대회' },
      avgWeeklyKm4w: 40,
      longestRunKm: 18,
      maxHr: 184,
      goal: { event: 'FULL MARATHON', raceName: '테스트 마라톤', raceDate: addDays(today, 18 * 7), goalTimeSec: 3 * 3600 + 40 * 60 },
      condition: { sleepHours: 6.5, fatigue: 5, soreness: 4, recentCompletion: 0.8 },
    }),
    member({
      id: 'm04',
      name: '테스트 회원 04',
      group: 'B반',
      age: 29,
      gender: 'F',
      runningYears: 1,
      sessionsPerWeek: 3,
      availableDays: [1, 3, 6],
      minutesPerDay: 60,
      records: { pb5kSec: 31 * 60 },
      recentRace: { distanceM: 5000, timeSec: 31 * 60, date: addDays(today, -35), label: '5km 기록' },
      avgWeeklyKm4w: 20,
      longestRunKm: 8,
      goal: { event: '10K', raceName: '테스트 10K', raceDate: addDays(today, 10 * 7), goalTimeSec: 62 * 60 },
      condition: { sleepHours: 7, fatigue: 4, soreness: 3, recentCompletion: 0.85 },
    }),
    member({
      id: 'm05',
      name: '테스트 회원 05',
      group: 'C반',
      age: 45,
      gender: 'M',
      runningYears: 0.5,
      sessionsPerWeek: 3,
      availableDays: [0, 2, 5],
      minutesPerDay: 45,
      records: { pb5kSec: 34 * 60 },
      recentRace: { distanceM: 5000, timeSec: 34 * 60, date: addDays(today, -14), label: '5km 기록' },
      avgWeeklyKm4w: 8,
      longestRunKm: 5,
      weightKg: 82,
      heightCm: 174,
      goal: { event: 'WEIGHT MANAGEMENT' },
      condition: { sleepHours: 6, fatigue: 5, soreness: 4, recentCompletion: 0.7 },
    }),
    member({
      id: 'm06',
      name: '테스트 회원 06 (통증)',
      group: 'B반',
      age: 34,
      gender: 'M',
      runningYears: 4,
      sessionsPerWeek: 4,
      availableDays: [0, 1, 3, 5],
      minutesPerDay: 80,
      records: { pb5kSec: 21 * 60, pb10kSec: 44 * 60 },
      recentRace: { distanceM: 10000, timeSec: 45 * 60, date: addDays(today, -28), label: '10km 대회' },
      avgWeeklyKm4w: 45,
      longestRunKm: 20,
      goal: { event: '10K', goalTimeSec: 43 * 60 },
      condition: {
        sleepHours: 6.5,
        fatigue: 6,
        soreness: 6,
        pain: true,
        painArea: '오른쪽 무릎',
        injuryHistory: '2025년 장경인대 증후군',
        coachNotes: '통증 소실 전까지 고강도 금지',
      },
    }),
    member({
      id: 'm07',
      name: '테스트 회원 07 (피로)',
      group: 'A반',
      age: 36,
      gender: 'F',
      runningYears: 5,
      sessionsPerWeek: 5,
      availableDays: [0, 1, 2, 4, 6],
      minutesPerDay: 90,
      records: { pb5kSec: 20 * 60 + 30 },
      recentRace: { distanceM: 5000, timeSec: 21 * 60, date: addDays(today, -20), label: '5km 대회' },
      avgWeeklyKm4w: 50,
      longestRunKm: 22,
      goal: { event: 'HALF MARATHON', goalTimeSec: 1 * 3600 + 38 * 60 },
      condition: { sleepHours: 4.8, fatigue: 8, soreness: 7, recentCompletion: 0.6 },
    }),
    member({
      id: 'm08',
      name: '테스트 회원 08 (기록 없음)',
      group: 'C반',
      age: 41,
      gender: 'M',
      sessionsPerWeek: 3,
      availableDays: [1, 3, 6],
      goal: { event: 'FITNESS' },
      condition: {},
    }),
    member({
      id: 'm09',
      name: '테스트 회원 09 (오래된 기록)',
      group: 'B반',
      age: 33,
      gender: 'F',
      runningYears: 2,
      sessionsPerWeek: 4,
      availableDays: [0, 2, 4, 6],
      minutesPerDay: 70,
      recentRace: { distanceM: 10000, timeSec: 54 * 60, date: addDays(today, -230), label: '10km 대회(오래됨)' },
      avgWeeklyKm4w: 25,
      longestRunKm: 12,
      goal: { event: '10K', goalTimeSec: 52 * 60 },
      condition: { sleepHours: 7, fatigue: 4, soreness: 3 },
    }),
    member({
      id: 'm10',
      name: '테스트 회원 10 (무리한 목표)',
      group: 'B반',
      age: 40,
      gender: 'M',
      runningYears: 2,
      sessionsPerWeek: 4,
      availableDays: [1, 2, 4, 6],
      minutesPerDay: 80,
      records: { pb10kSec: 50 * 60 },
      recentRace: { distanceM: 10000, timeSec: 50 * 60, date: addDays(today, -25), label: '10km 대회' },
      avgWeeklyKm4w: 28,
      longestRunKm: 16,
      goal: { event: 'FULL MARATHON', raceName: '테스트 마라톤', raceDate: addDays(today, 9 * 7), goalTimeSec: 2 * 3600 + 59 * 60 },
      condition: { sleepHours: 7, fatigue: 4, soreness: 3 },
    }),
    member({
      id: 'm11',
      name: '테스트 회원 11 (훈련량 급증)',
      group: 'A반',
      age: 30,
      gender: 'M',
      runningYears: 4,
      sessionsPerWeek: 5,
      availableDays: [0, 1, 3, 4, 6],
      minutesPerDay: 90,
      records: { pb5kSec: 19 * 60 + 10 },
      recentRace: { distanceM: 5000, timeSec: 19 * 60 + 30, date: addDays(today, -26), label: '5km 대회' },
      avgWeeklyKm4w: 40,
      longestRunKm: 20,
      goal: { event: '10K', goalTimeSec: 40 * 60 },
      condition: { sleepHours: 7, fatigue: 5, soreness: 4, recentCompletion: 0.95 },
    }),
    member({
      id: 'm12',
      name: '테스트 회원 12 (장기 미등록)',
      group: 'C반',
      age: 52,
      gender: 'F',
      runningYears: 3,
      sessionsPerWeek: 3,
      availableDays: [1, 3, 6],
      minutesPerDay: 60,
      records: { pb5kSec: 29 * 60 },
      recentRace: { distanceM: 5000, timeSec: 29 * 60, date: addDays(today, -60), label: '5km 기록' },
      avgWeeklyKm4w: 18,
      longestRunKm: 8,
      goal: { event: '5K', goalTimeSec: 27 * 60 },
      condition: { sleepHours: 7 },
    }),
  ]
}

type LogSeed = {
  /** today 로부터 며칠 전 */
  ago: number
  planned: WorkoutType
  completed?: boolean
  km?: number
  min?: number
  rpe?: number
  hr?: number
  fatigue?: number
  soreness?: number
  pain?: boolean
  sleep?: number
}

function logs(memberId: string, today: string, seeds: LogSeed[]): TrainingLog[] {
  return seeds.map((s, i) => ({
    id: `${memberId}-l${i}`,
    memberId,
    date: addDays(today, -s.ago),
    planned: s.planned,
    completed: s.completed ?? true,
    distanceKm: s.completed === false ? undefined : s.km,
    durationMin: s.completed === false ? undefined : s.min,
    avgPaceSecPerKm: s.km && s.min ? (s.min * 60) / s.km : undefined,
    avgHr: s.hr,
    rpe: s.rpe,
    fatigue: s.fatigue,
    soreness: s.soreness,
    pain: s.pain,
    sleepHours: s.sleep,
  }))
}

export function buildMockLogs(today: string): TrainingLog[] {
  const steady = (id: string, base: { easy: [number, number]; hard: [number, number]; long: [number, number] }) =>
    logs(id, today, [
      { ago: 1, planned: 'EASY RUN', km: base.easy[0], min: base.easy[1], rpe: 4, fatigue: 3, sleep: 7 },
      { ago: 3, planned: 'INTERVAL', km: base.hard[0], min: base.hard[1], rpe: 7, fatigue: 4, sleep: 7 },
      { ago: 5, planned: 'EASY RUN', km: base.easy[0], min: base.easy[1], rpe: 4, fatigue: 3, sleep: 7 },
      { ago: 7, planned: 'LSD', km: base.long[0], min: base.long[1], rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 10, planned: 'TEMPO RUN', km: base.hard[0], min: base.hard[1], rpe: 7, fatigue: 4, sleep: 7 },
      { ago: 12, planned: 'EASY RUN', km: base.easy[0], min: base.easy[1], rpe: 4, fatigue: 3, sleep: 7 },
      { ago: 14, planned: 'LSD', km: base.long[0], min: base.long[1], rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 18, planned: 'EASY RUN', km: base.easy[0], min: base.easy[1], rpe: 4, fatigue: 3, sleep: 7 },
      { ago: 21, planned: 'LSD', km: base.long[0], min: base.long[1], rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 24, planned: 'INTERVAL', km: base.hard[0], min: base.hard[1], rpe: 7, fatigue: 4, sleep: 7 },
    ])

  return [
    ...steady('m01', { easy: [12, 58], hard: [14, 62], long: [30, 135] }).map((l) => ({ ...l, avgHr: 150 })),
    ...steady('m02', { easy: [9, 50], hard: [11, 55], long: [22, 115] }),
    ...steady('m03', { easy: [7, 45], hard: [9, 50], long: [16, 100] }),
    ...steady('m04', { easy: [5, 35], hard: [6, 40], long: [8, 55] }),
    ...logs('m05', today, [
      { ago: 2, planned: 'EASY RUN', km: 3, min: 24, rpe: 5, fatigue: 5, sleep: 6 },
      { ago: 5, planned: 'EASY RUN', km: 3, min: 25, rpe: 5, fatigue: 5, sleep: 6 },
      { ago: 9, planned: 'EASY RUN', completed: false, fatigue: 6, sleep: 6 },
      { ago: 12, planned: 'EASY RUN', km: 2.5, min: 22, rpe: 6, fatigue: 5, sleep: 6 },
    ]),
    ...logs('m06', today, [
      { ago: 1, planned: 'EASY RUN', km: 5, min: 33, rpe: 5, pain: true, fatigue: 6, soreness: 6, sleep: 6 },
      { ago: 3, planned: 'INTERVAL', km: 8, min: 45, rpe: 8, pain: true, fatigue: 6, soreness: 6, sleep: 6 },
      { ago: 6, planned: 'EASY RUN', km: 6, min: 40, rpe: 5, fatigue: 5, sleep: 6.5 },
      { ago: 10, planned: 'LSD', km: 14, min: 90, rpe: 6, fatigue: 5, sleep: 6.5 },
      { ago: 15, planned: 'EASY RUN', km: 5, min: 33, rpe: 4, fatigue: 4, sleep: 7 },
      { ago: 17, planned: 'TEMPO RUN', km: 6, min: 33, rpe: 7, fatigue: 4, sleep: 7 },
      { ago: 20, planned: 'LSD', km: 14, min: 90, rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 22, planned: 'EASY RUN', km: 5, min: 33, rpe: 4, fatigue: 3, sleep: 7 },
      { ago: 25, planned: 'EASY RUN', km: 6, min: 40, rpe: 4, fatigue: 3, sleep: 7 },
    ]),
    ...logs('m07', today, [
      { ago: 1, planned: 'EASY RUN', completed: false, fatigue: 8, soreness: 7, sleep: 4.5 },
      { ago: 2, planned: 'TEMPO RUN', km: 8, min: 46, rpe: 9, fatigue: 8, soreness: 7, sleep: 5 },
      { ago: 4, planned: 'INTERVAL', completed: false, fatigue: 8, soreness: 7, sleep: 5 },
      { ago: 6, planned: 'EASY RUN', km: 7, min: 42, rpe: 8, fatigue: 7, soreness: 7, sleep: 5 },
      { ago: 9, planned: 'LSD', km: 18, min: 105, rpe: 8, fatigue: 8, soreness: 7, sleep: 5 },
    ]),
    ...logs('m09', today, [
      { ago: 4, planned: 'EASY RUN', km: 5, min: 34, rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 8, planned: 'EASY RUN', km: 5, min: 34, rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 15, planned: 'LSD', km: 10, min: 70, rpe: 5, fatigue: 4, sleep: 7 },
    ]),
    ...logs('m10', today, [
      { ago: 1, planned: 'EASY RUN', km: 8, min: 48, rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 3, planned: 'INTERVAL', km: 10, min: 55, rpe: 7, fatigue: 4, sleep: 7 },
      { ago: 6, planned: 'LSD', km: 18, min: 105, rpe: 6, fatigue: 5, sleep: 7 },
      { ago: 9, planned: 'EASY RUN', km: 8, min: 48, rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 14, planned: 'TEMPO RUN', km: 10, min: 54, rpe: 7, fatigue: 4, sleep: 7 },
      { ago: 20, planned: 'LSD', km: 16, min: 95, rpe: 6, fatigue: 4, sleep: 7 },
    ]),
    // 직전 3주 평균 ~ 주 25km → 이번 주 60km (급증) + 고강도 3회
    ...logs('m11', today, [
      { ago: 0, planned: 'INTERVAL', km: 14, min: 62, rpe: 8, fatigue: 5, soreness: 4, sleep: 7 },
      { ago: 2, planned: 'TEMPO RUN', km: 12, min: 55, rpe: 8, fatigue: 5, soreness: 5, sleep: 7 },
      { ago: 4, planned: 'REPETITION', km: 10, min: 48, rpe: 8, fatigue: 5, soreness: 5, sleep: 7 },
      { ago: 5, planned: 'LSD', km: 24, min: 130, rpe: 6, fatigue: 5, soreness: 5, sleep: 7 },
      { ago: 9, planned: 'EASY RUN', km: 8, min: 48, rpe: 4, fatigue: 3, sleep: 7 },
      { ago: 13, planned: 'EASY RUN', km: 8, min: 48, rpe: 4, fatigue: 3, sleep: 7 },
      { ago: 16, planned: 'LSD', km: 14, min: 85, rpe: 5, fatigue: 3, sleep: 7 },
      { ago: 20, planned: 'EASY RUN', km: 8, min: 48, rpe: 4, fatigue: 3, sleep: 7 },
      { ago: 23, planned: 'EASY RUN', km: 8, min: 48, rpe: 4, fatigue: 3, sleep: 7 },
    ]),
    ...logs('m12', today, [
      { ago: 41, planned: 'EASY RUN', km: 5, min: 34, rpe: 5, fatigue: 4, sleep: 7 },
      { ago: 48, planned: 'EASY RUN', km: 5, min: 34, rpe: 5, fatigue: 4, sleep: 7 },
    ]),
  ]
}

export function buildMockData(today: string) {
  return {
    members: buildMockMembers(today),
    logs: buildMockLogs(today),
    templates: buildMockTemplates(),
    weeklyTemplate: buildMockWeeklyTemplate(),
  }
}


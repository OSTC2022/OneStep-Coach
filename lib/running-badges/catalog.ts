export const RUNNING_BADGE_CODES = [
  'FIRST_RUN',
  'MONTHLY_50K',
  'MONTHLY_100K',
  'MONTHLY_200K',
  'MONTHLY_300K',
  'PB_BREAKER',
  'STREAK_WEEK',
  'BATTLE_MVP',
  'GARMIN_SYNC',
  'HALF_FINISHER',
  'FULL_MARATHONER',
  'EARLY_BIRD',
  'NIGHT_RUNNER',
  'STREAK_7DAY',
  'IRON_ATTENDANCE',
  'LIFETIME_500K',
] as const

export type RunningBadgeCode = (typeof RUNNING_BADGE_CODES)[number]

export type RunningBadgeDefinition = {
  code: RunningBadgeCode
  title: string
  subtitle: string
  shortLabel: string
  description: string
  accent: string
}

export const RUNNING_BADGE_CATALOG: RunningBadgeDefinition[] = [
  {
    code: 'FIRST_RUN',
    title: 'FIRST STEP',
    subtitle: '첫 러닝',
    shortLabel: '첫 러닝',
    description: '첫 러닝 기록을 등록하면 획득합니다.',
    accent: '#A3E635',
  },
  {
    code: 'MONTHLY_50K',
    title: '50K CLUB',
    subtitle: '월간 50km',
    shortLabel: '50K',
    description: '한 달 누적 50km를 달성하면 획득합니다.',
    accent: '#93C5FD',
  },
  {
    code: 'MONTHLY_100K',
    title: '100K CLUB',
    subtitle: '월간 100km',
    shortLabel: '100K',
    description: '한 달 누적 100km를 달성하면 획득합니다.',
    accent: '#A3E635',
  },
  {
    code: 'MONTHLY_200K',
    title: '200K CLUB',
    subtitle: '월간 200km',
    shortLabel: '200K',
    description: '한 달 누적 200km를 달성하면 획득합니다.',
    accent: '#F5C542',
  },
  {
    code: 'MONTHLY_300K',
    title: '300K CLUB',
    subtitle: '월간 300km',
    shortLabel: '300K',
    description: '한 달 누적 300km를 달성하면 획득합니다.',
    accent: '#C084FC',
  },
  {
    code: 'PB_BREAKER',
    title: 'PB BREAKER',
    subtitle: '기록 경신',
    shortLabel: 'PB',
    description: '개인 최고 기록을 경신하면 획득합니다.',
    accent: '#FB7185',
  },
  {
    code: 'STREAK_WEEK',
    title: 'STEADY RUNNER',
    subtitle: '주 3회',
    shortLabel: '주3회',
    description: '한 주에 러닝 기록을 3회 이상 남기면 획득합니다.',
    accent: '#38BDF8',
  },
  {
    code: 'BATTLE_MVP',
    title: 'TEAM BATTLE MVP',
    subtitle: '이겨라 TOP 3',
    shortLabel: 'MVP',
    description: '이겨라 팀전에서 기여도 TOP 3에 오르면 획득합니다.',
    accent: '#FBBF24',
  },
  {
    code: 'GARMIN_SYNC',
    title: 'GARMIN CONNECTED',
    subtitle: '가민 연동',
    shortLabel: '가민',
    description: '가민 워치 연동을 완료하면 획득합니다.',
    accent: '#34D399',
  },
  {
    code: 'HALF_FINISHER',
    title: 'HALF FINISHER',
    subtitle: '하프 완주',
    shortLabel: '하프',
    description: '한 번의 러닝으로 21.1km 이상을 달리면 획득합니다.',
    accent: '#F97316',
  },
  {
    code: 'FULL_MARATHONER',
    title: 'FULL MARATHONER',
    subtitle: '풀 완주',
    shortLabel: '풀',
    description: '한 번의 러닝으로 42.195km 이상을 달리면 획득합니다.',
    accent: '#F43F5E',
  },
  {
    code: 'EARLY_BIRD',
    title: 'EARLY BIRD',
    subtitle: '새벽 러닝',
    shortLabel: '얼리',
    description: '오전 05:00~07:00에 시작한 러닝이 있으면 획득합니다.',
    accent: '#FDBA74',
  },
  {
    code: 'NIGHT_RUNNER',
    title: 'NIGHT RUNNER',
    subtitle: '야간 러닝',
    shortLabel: '나이트',
    description: '오후 21:00 이후 또는 오전 05:00 전에 시작한 러닝이 있으면 획득합니다.',
    accent: '#818CF8',
  },
  {
    code: 'STREAK_7DAY',
    title: '7-DAY STREAK',
    subtitle: '7일 연속',
    shortLabel: '7일',
    description: '7일 연속으로 러닝 기록을 남기면 획득합니다.',
    accent: '#FB923C',
  },
  {
    code: 'IRON_ATTENDANCE',
    title: 'IRON ATTENDANCE',
    subtitle: '월간 15회',
    shortLabel: '철출석',
    description: '한 달 동안 센터 출석 또는 러닝을 15회 이상 하면 획득합니다.',
    accent: '#67E8F9',
  },
  {
    code: 'LIFETIME_500K',
    title: '500K LEGEND',
    subtitle: '누적 500km',
    shortLabel: '500K',
    description: '누적 러닝 거리 500km를 달성하면 획득합니다.',
    accent: '#E879F9',
  },
]

export function isRunningBadgeCode(value: string): value is RunningBadgeCode {
  return (RUNNING_BADGE_CODES as readonly string[]).includes(value)
}

export function runningBadgeDefinition(code: RunningBadgeCode): RunningBadgeDefinition {
  return RUNNING_BADGE_CATALOG.find((item) => item.code === code) ?? RUNNING_BADGE_CATALOG[0]
}

export function runningBadgeStoryRecord(item: {
  code: RunningBadgeCode
  earned: boolean
  subtitle: string
  progress: RunningBadgeProgress
}): string {
  if (item.earned && item.progress.current < item.progress.target) {
    return `${item.subtitle} 달성`
  }
  return item.progress.label
}

export type RunningBadgeProgress = {
  current: number
  target: number
  label: string
  ratio: number
}

export type EarnedRunningBadge = {
  code: RunningBadgeCode
  earnedAt: string
  metadata: Record<string, unknown>
  featured: boolean
}

export type RunningBadgeShelfItem = RunningBadgeDefinition & {
  earned: boolean
  earnedAt: string | null
  featured: boolean
  progress: RunningBadgeProgress
}

export type RunningBadgeShelf = {
  tableReady: boolean
  featuredReady: boolean
  canEquip: boolean
  featuredCode: RunningBadgeCode | null
  needsFeaturedChoice: boolean
  memberId: string
  memberName: string
  earnedCount: number
  items: RunningBadgeShelfItem[]
  newlyEarned: RunningBadgeCode[]
  latestRun: {
    distanceKm: number
    pace: string | null
    duration: string | null
    heartRate: number | null
    loggedAt: string
  } | null
}

export type FeaturedRunningBadgeInfo = {
  code: RunningBadgeCode
  earnedAt: string
}

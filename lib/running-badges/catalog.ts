export const RUNNING_BADGE_CODES = [
  'FIRST_RUN',
  'MONTHLY_50K',
  'MONTHLY_100K',
  'MONTHLY_200K',
  'PB_BREAKER',
  'STREAK_WEEK',
  'BATTLE_MVP',
  'GARMIN_SYNC',
] as const

export type RunningBadgeCode = (typeof RUNNING_BADGE_CODES)[number]

export type RunningBadgeDefinition = {
  code: RunningBadgeCode
  title: string
  subtitle: string
  description: string
}

export const RUNNING_BADGE_CATALOG: RunningBadgeDefinition[] = [
  {
    code: 'FIRST_RUN',
    title: 'FIRST STEP',
    subtitle: '첫 러닝',
    description: '첫 러닝 기록을 등록하면 획득합니다.',
  },
  {
    code: 'MONTHLY_50K',
    title: '50K CLUB',
    subtitle: '월간 50km',
    description: '한 달 누적 50km를 달성하면 획득합니다.',
  },
  {
    code: 'MONTHLY_100K',
    title: '100K CLUB',
    subtitle: '월간 100km',
    description: '한 달 누적 100km를 달성하면 획득합니다.',
  },
  {
    code: 'MONTHLY_200K',
    title: '200K CLUB',
    subtitle: '월간 200km',
    description: '한 달 누적 200km를 달성하면 획득합니다.',
  },
  {
    code: 'PB_BREAKER',
    title: 'PB BREAKER',
    subtitle: '기록 경신',
    description: '개인 최고 기록을 경신하면 획득합니다.',
  },
  {
    code: 'STREAK_WEEK',
    title: 'STEADY RUNNER',
    subtitle: '주 3회',
    description: '한 주에 러닝 기록을 3회 이상 남기면 획득합니다.',
  },
  {
    code: 'BATTLE_MVP',
    title: 'TEAM BATTLE MVP',
    subtitle: '이겨라 TOP 3',
    description: '이겨라 팀전에서 기여도 TOP 3에 오르면 획득합니다.',
  },
  {
    code: 'GARMIN_SYNC',
    title: 'GARMIN CONNECTED',
    subtitle: '가민 연동',
    description: '가민 워치 연동을 완료하면 획득합니다.',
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

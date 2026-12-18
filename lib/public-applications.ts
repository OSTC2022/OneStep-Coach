export const APPLICATION_PROGRAMS = [
  {
    id: 'marathon_full',
    title: '2026-27 마라톤 풀코스 대비반 (12주)',
    detail: '화·금 20:00 · 동탄여울공원 / 원스텝 센터 · 신규 25만 원 / 기존 20만 원',
  },
  {
    id: 'trial_lesson',
    title: '1:1 체험 레슨 (약 1시간 · 33,000원)',
    detail: '주법 교정 및 개인 맞춤 상담',
  },
  {
    id: 'adult_running',
    title: '성인 러닝 클래스 상담',
    detail: '성인 러닝 클래스 일정과 수준을 상담합니다.',
  },
  {
    id: 'youth_athlete',
    title: '유소년·학생선수반(육상/야구/축구) 상담',
    detail: '육상·야구·축구 학생선수 상담',
  },
] as const

export type ApplicationProgramType = (typeof APPLICATION_PROGRAMS)[number]['id']

/** 공개 신청 화면에 노출하는 프로그램. 마라톤 풀코스 대비반은 잠시 숨긴다. */
export const PUBLIC_APPLICATION_PROGRAMS = APPLICATION_PROGRAMS.filter(
  (item) => item.id !== 'marathon_full',
)

export const APPLICATION_STATUSES = [
  { id: 'new', label: '신규' },
  { id: 'contacted', label: '연락완료' },
  { id: 'paid', label: '입금확인' },
  { id: 'enrolled', label: '등록완료' },
  { id: 'cancelled', label: '취소' },
] as const

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]['id']

export type PublicApplication = {
  id: string
  program_type: ApplicationProgramType
  name: string
  phone: string
  birth_year_or_age: string | null
  gender: string | null
  running_experience: string | null
  recent_record: string | null
  injury_history: string | null
  preferred_time: string | null
  agreed_privacy: boolean
  agreed_waiver: boolean
  status: ApplicationStatus
  admin_memo: string | null
  created_at: string
}

export function parseApplicationProgram(
  value: string | null | undefined,
): ApplicationProgramType | null {
  if (value === 'marathon' || value === 'marathon_full') return 'marathon_full'
  if (value === 'trial' || value === 'trial_lesson') return 'trial_lesson'
  if (value === 'adult' || value === 'adult_running') return 'adult_running'
  if (value === 'youth' || value === 'youth_athlete') return 'youth_athlete'
  return null
}

export function applicationProgramLabel(program: string): string {
  return APPLICATION_PROGRAMS.find((item) => item.id === program)?.title ?? program
}

export function applicationStatusLabel(status: string): string {
  return APPLICATION_STATUSES.find((item) => item.id === status)?.label ?? status
}

export function isPaidProgram(program: string): boolean {
  return program === 'marathon_full' || program === 'trial_lesson'
}

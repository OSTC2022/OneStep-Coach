import type { AttendanceStatus, UserRole as DbUserRole } from '@/lib/types'

/** DB profile roles */
export type ProfileRole = 'admin' | 'coach' | 'member' | 'guardian' | 'adult_member'

/** App navigation roles (coach shown as instructor in legacy UI) */
export type AppRole = 'admin' | 'instructor' | 'member' | 'guardian' | 'adult_member'

export function profileRoleToAppRole(role: ProfileRole | DbUserRole | string | null): AppRole {
  if (role === 'coach' || role === 'instructor') return 'instructor'
  if (role === 'admin') return 'admin'
  if (role === 'guardian') return 'guardian'
  if (role === 'adult_member') return 'adult_member'
  return 'member'
}

export function appRoleToProfileRole(role: AppRole): ProfileRole {
  if (role === 'instructor') return 'coach'
  return role
}

export function getRoleLabel(role: AppRole): string {
  switch (role) {
    case 'admin':
      return '관리자'
    case 'instructor':
      return '강사'
    case 'guardian':
      return '학부모'
    case 'adult_member':
      return '성인회원'
    default:
      return '회원'
  }
}

/** 성인회원 세부 표기 (종목 기준) */
export function getAdultMemberRoleLabel(sport?: string | null): string {
  const value = (sport ?? '').trim()
  if (value.includes('일반')) return '성인회원(일반)'
  if (value.includes('육상') || value.includes('러닝') || value.includes('성인')) {
    return '성인회원(육상)'
  }
  return '성인회원(육상)'
}

/** 일반 회원 세부 표기 (종목 기준) */
export function getMemberRoleLabel(sport?: string | null): string {
  const value = (sport ?? '').trim()
  if (value.includes('육상선수반') || value.includes('선수반')) {
    return '회원(육상선수반)'
  }
  return '회원'
}

export function getDefaultDashboardPath(role: AppRole): string {
  switch (role) {
    case 'member':
    case 'guardian':
    case 'adult_member':
      return '/dashboard/my'
    default:
      return '/dashboard'
  }
}

export const ADMIN_PATHS = [
  '/dashboard/sessions',
  '/dashboard/instructors',
  '/dashboard/reports',
  '/dashboard/settings',
  '/dashboard/applications',
  '/dashboard/shop-admin',
  '/dashboard/training-planner',
]

export function isAdminPath(pathname: string): boolean {
  return ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

export function canManageMembers(role: AppRole): boolean {
  return role === 'admin'
}

export function canViewMembers(role: AppRole): boolean {
  return role === 'admin' || role === 'instructor'
}

/** 생년월일·학년/포지션·학교/소속팀 등 기본 정보 수정 */
export function canEditMemberBasicInfo(role: AppRole): boolean {
  return role === 'admin' || role === 'instructor'
}

/** 신체정보 수정 버튼 표시 (관리자·강사) */
export function canViewPhysicalEditButton(role: AppRole): boolean {
  return role === 'admin' || role === 'instructor'
}

/** 신체정보 키·몸무게 초기 설정 저장 (관리자만) */
export function canSavePhysicalBaseline(role: AppRole): boolean {
  return role === 'admin'
}

/** 수업권 신규 등록 경로 (강사 허용) */
export function isSessionPackageRegisterPath(pathname: string): boolean {
  return /\/dashboard\/members\/[^/]+\/packages\/new\/?$/.test(pathname)
}

/** 수업권 수정·삭제 등 관리자 전용 경로 */
export function isSessionPackageManagePath(pathname: string): boolean {
  return /\/dashboard\/members\/[^/]+\/packages\/[^/]+\/edit\/?$/.test(pathname)
}

export function canRegisterSessionPackages(role: AppRole): boolean {
  return role === 'admin' || role === 'instructor'
}

/** 회원 등록·수정·수업권 수정 등 쓰기 전용 경로 */
export function isMemberWritePath(pathname: string): boolean {
  if (pathname === '/dashboard/members/new') return true
  if (/\/dashboard\/members\/[^/]+\/edit\/?$/.test(pathname)) return true
  if (isSessionPackageRegisterPath(pathname)) return true
  if (isSessionPackageManagePath(pathname)) return true
  return false
}

/** 수업현황·출석에서 역할별로 설정 가능한 상태 */
export function getAttendanceStatusesForRole(role: AppRole): AttendanceStatus[] {
  if (role === 'admin') return ['present', 'absent', 'makeup', 'cancelled']
  if (role === 'instructor') return ['present', 'absent', 'cancelled']
  return []
}

export function canRoleSetAttendanceStatus(
  role: AppRole,
  status: AttendanceStatus,
): boolean {
  return getAttendanceStatusesForRole(role).includes(status)
}

export const MEMBER_PORTAL_PATHS = ['/dashboard/my', '/my'] as const

export function isMemberPortalPath(pathname: string): boolean {
  if (pathname === '/my' || pathname.startsWith('/my/')) return true
  if (pathname === '/dashboard/my' || pathname.startsWith('/dashboard/my/')) return true
  // 하단 탭이 가리키는 회원 러닝 포털·프로필. 관리 경로는 스태프만.
  if (pathname === '/dashboard/running-portal') return true
  if (pathname === '/dashboard/profile') return true
  return false
}

export function canAccessPath(role: AppRole, pathname: string): boolean {
  if (role === 'admin') return true

  if (role === 'member' || role === 'guardian' || role === 'adult_member') {
    return isMemberPortalPath(pathname)
  }

  if (isAdminPath(pathname)) return false

  if (pathname.startsWith('/dashboard/members')) {
    if (!canViewMembers(role)) return false
    if (isSessionPackageRegisterPath(pathname) && canRegisterSessionPackages(role)) {
      return true
    }
    return !isMemberWritePath(pathname)
  }

  return (
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/lesson-status') ||
    pathname.startsWith('/dashboard/lessons') ||
    pathname.startsWith('/dashboard/calendar') ||
    pathname.startsWith('/dashboard/attendance') ||
    pathname.startsWith('/dashboard/running-portal') ||
    pathname.startsWith('/dashboard/youth-athletics-portal')
  )
}

import type { UserRole } from '@/lib/types'

export type SidebarMenuRole = UserRole

export type SidebarMenuItemDef = {
  id: string
  title: string
  url: string
  roles: SidebarMenuRole[]
}

export const SIDEBAR_MENU_ITEMS: SidebarMenuItemDef[] = [
  {
    id: '/dashboard/my',
    title: '마이페이지',
    url: '/dashboard/my',
    roles: ['member', 'guardian', 'adult_member'],
  },
  {
    id: '/dashboard/my/lessons',
    title: '나의 레슨 기록',
    url: '/dashboard/my/lessons',
    roles: ['member', 'guardian', 'adult_member'],
  },
  {
    id: '/dashboard',
    title: '대시보드',
    url: '/dashboard',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/lesson-status',
    title: '수업현황',
    url: '/dashboard/lesson-status',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/calendar',
    title: '캘린더',
    url: '/dashboard/calendar',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/members',
    title: '회원 관리',
    url: '/dashboard/members',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/members/new',
    title: '회원 추가',
    url: '/dashboard/members/new',
    roles: ['admin'],
  },
  {
    id: '/dashboard/applications',
    title: '신청/상담 관리',
    url: '/dashboard/applications',
    roles: ['admin'],
  },
  {
    id: '/dashboard/shop-admin',
    title: '굿즈/주문 관리',
    url: '/dashboard/shop-admin',
    roles: ['admin'],
  },
  {
    id: '/dashboard/sessions',
    title: '세션/결제',
    url: '/dashboard/sessions',
    roles: ['admin'],
  },
  {
    id: '/dashboard/lessons',
    title: '수업 등록',
    url: '/dashboard/lessons',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/attendance',
    title: '출석 체크',
    url: '/dashboard/attendance',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/instructors',
    title: '강사 관리',
    url: '/dashboard/instructors',
    roles: ['admin'],
  },
  {
    id: '/dashboard/reports',
    title: '리포트',
    url: '/dashboard/reports',
    roles: ['admin'],
  },
  {
    id: '/dashboard/adaptive-coaching',
    title: '적응형 코칭',
    url: '/dashboard/adaptive-coaching',
    roles: ['admin'],
  },
  {
    id: '/dashboard/training-planner',
    title: '맞춤 훈련 생성기',
    url: '/dashboard/training-planner',
    roles: ['admin'],
  },
  {
    id: '/dashboard/lesson-reviews',
    title: '레슨 리포트',
    url: '/dashboard/lesson-reviews',
    roles: ['admin'],
  },
  {
    id: '/dashboard/settings/center-contact',
    title: '센터 연락',
    url: '/dashboard/settings/center-contact',
    roles: ['admin'],
  },
  {
    id: '/dashboard/running-portal',
    title: '내 러닝 포털',
    url: '/dashboard/running-portal',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/youth-athletics-portal',
    title: '육상선수반 포털',
    url: '/dashboard/youth-athletics-portal',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/running-portal/manage',
    title: '러닝 포털 관리',
    url: '/dashboard/running-portal/manage',
    roles: ['admin', 'instructor'],
  },
  {
    id: '/dashboard/settings/adult-running-portal',
    title: '성인 러닝 포털',
    url: '/dashboard/settings/adult-running-portal',
    roles: ['admin'],
  },
  {
    id: '/dashboard/settings/running-schedule',
    title: '러닝 스케줄',
    url: '/dashboard/settings/running-schedule',
    roles: ['admin'],
  },
  {
    id: '/dashboard/settings/youth-athletics-schedule',
    title: '육상선수반 스케줄',
    url: '/dashboard/settings/youth-athletics-schedule',
    roles: ['admin'],
  },
  {
    id: '/dashboard/settings/marathon-schedule',
    title: '마라톤 일정',
    url: '/dashboard/settings/marathon-schedule',
    roles: ['admin'],
  },
  {
    id: '/dashboard/settings',
    title: '설정',
    url: '/dashboard/settings',
    roles: ['admin'],
  },
]

const STORAGE_PREFIX = 'one-step-coach:sidebar-menu-order'
const HIDDEN_STORAGE_PREFIX = 'one-step-coach:sidebar-menu-hidden'

function storageKey(role: SidebarMenuRole) {
  return `${STORAGE_PREFIX}:${role}`
}

function hiddenStorageKey(role: SidebarMenuRole) {
  return `${HIDDEN_STORAGE_PREFIX}:${role}`
}

export function getDefaultSidebarMenuOrder(role: SidebarMenuRole): string[] {
  return SIDEBAR_MENU_ITEMS.filter((item) => item.roles.includes(role)).map(
    (item) => item.id,
  )
}

/** 기본으로 숨길 메뉴 (저장값 없을 때·초기화 시 적용) */
export function getDefaultSidebarMenuHidden(role: SidebarMenuRole): string[] {
  if (role === 'admin' || role === 'instructor') {
    return ['/dashboard/attendance']
  }
  return []
}

const RUNNING_SCHEDULE_MENU_ID = '/dashboard/settings/running-schedule'
const MARATHON_SCHEDULE_MENU_ID = '/dashboard/settings/marathon-schedule'
const SETTINGS_MENU_ID = '/dashboard/settings'
const MY_RUNNING_PORTAL_MENU_ID = '/dashboard/running-portal'
const YOUTH_ATHLETICS_PORTAL_MENU_ID = '/dashboard/youth-athletics-portal'
const RUNNING_PORTAL_MANAGE_MENU_ID = '/dashboard/running-portal/manage'
const ADULT_RUNNING_PORTAL_MENU_ID = '/dashboard/settings/adult-running-portal'

export { RUNNING_PORTAL_MANAGE_MENU_ID }

function pinMyRunningPortalAboveAdultRunningPortal(order: string[]): string[] {
  const myPortalIndex = order.indexOf(MY_RUNNING_PORTAL_MENU_ID)
  const adultPortalIndex = order.indexOf(ADULT_RUNNING_PORTAL_MENU_ID)
  if (myPortalIndex < 0 || adultPortalIndex < 0) return order
  if (myPortalIndex === adultPortalIndex - 1) return order

  const next = order.filter((id) => id !== MY_RUNNING_PORTAL_MENU_ID)
  const nextAdultPortalIndex = next.indexOf(ADULT_RUNNING_PORTAL_MENU_ID)
  if (nextAdultPortalIndex < 0) return order
  next.splice(nextAdultPortalIndex, 0, MY_RUNNING_PORTAL_MENU_ID)
  return next
}

/** 「내 러닝 포털」 바로 아래에 「육상선수반 포털」 고정 */
function pinYouthAthleticsPortalBelowMyPortal(order: string[]): string[] {
  const youthIndex = order.indexOf(YOUTH_ATHLETICS_PORTAL_MENU_ID)
  const myPortalIndex = order.indexOf(MY_RUNNING_PORTAL_MENU_ID)
  if (youthIndex < 0 || myPortalIndex < 0) return order
  if (youthIndex === myPortalIndex + 1) return order

  const next = order.filter((id) => id !== YOUTH_ATHLETICS_PORTAL_MENU_ID)
  const nextMyPortalIndex = next.indexOf(MY_RUNNING_PORTAL_MENU_ID)
  if (nextMyPortalIndex < 0) return order
  next.splice(nextMyPortalIndex + 1, 0, YOUTH_ATHLETICS_PORTAL_MENU_ID)
  return next
}

/** 「육상선수반 포털」(없으면 내 러닝 포털) 바로 아래에 「러닝 포털 관리」 고정 */
function pinRunningPortalManageBelowMyPortal(order: string[]): string[] {
  const manageIndex = order.indexOf(RUNNING_PORTAL_MANAGE_MENU_ID)
  const anchorIndex = (() => {
    const youthIndex = order.indexOf(YOUTH_ATHLETICS_PORTAL_MENU_ID)
    if (youthIndex >= 0) return youthIndex
    return order.indexOf(MY_RUNNING_PORTAL_MENU_ID)
  })()
  if (manageIndex < 0 || anchorIndex < 0) return order
  if (manageIndex === anchorIndex + 1) return order

  const next = order.filter((id) => id !== RUNNING_PORTAL_MANAGE_MENU_ID)
  const nextAnchorIndex = (() => {
    const youthIndex = next.indexOf(YOUTH_ATHLETICS_PORTAL_MENU_ID)
    if (youthIndex >= 0) return youthIndex
    return next.indexOf(MY_RUNNING_PORTAL_MENU_ID)
  })()
  if (nextAnchorIndex < 0) return order
  next.splice(nextAnchorIndex + 1, 0, RUNNING_PORTAL_MANAGE_MENU_ID)
  return next
}

function pinRunningScheduleAboveSettings(order: string[]): string[] {
  const scheduleIndex = order.indexOf(RUNNING_SCHEDULE_MENU_ID)
  const settingsIndex = order.indexOf(SETTINGS_MENU_ID)
  if (scheduleIndex < 0 || settingsIndex < 0) return order
  if (scheduleIndex === settingsIndex - 1) return order

  const next = order.filter((id) => id !== RUNNING_SCHEDULE_MENU_ID)
  const nextSettingsIndex = next.indexOf(SETTINGS_MENU_ID)
  if (nextSettingsIndex < 0) return order
  next.splice(nextSettingsIndex, 0, RUNNING_SCHEDULE_MENU_ID)
  return next
}

function pinMarathonScheduleBelowRunningSchedule(order: string[]): string[] {
  const marathonIndex = order.indexOf(MARATHON_SCHEDULE_MENU_ID)
  const scheduleIndex = order.indexOf(RUNNING_SCHEDULE_MENU_ID)
  if (marathonIndex < 0 || scheduleIndex < 0) return order
  if (marathonIndex === scheduleIndex + 1) return order

  const next = order.filter((id) => id !== MARATHON_SCHEDULE_MENU_ID)
  const nextScheduleIndex = next.indexOf(RUNNING_SCHEDULE_MENU_ID)
  if (nextScheduleIndex < 0) return order
  next.splice(nextScheduleIndex + 1, 0, MARATHON_SCHEDULE_MENU_ID)
  return next
}

function insertMissingMenuItemsAtDefaultPositions(
  savedOrder: string[],
  defaultOrder: string[],
): string[] {
  const savedSet = new Set(savedOrder)
  const result = [...savedOrder]

  for (const id of defaultOrder) {
    if (savedSet.has(id)) continue

    const defaultIndex = defaultOrder.indexOf(id)
    let insertAt = result.length

    for (let index = defaultIndex - 1; index >= 0; index -= 1) {
      const anchorId = defaultOrder[index]
      const anchorIndex = result.indexOf(anchorId)
      if (anchorIndex >= 0) {
        insertAt = anchorIndex + 1
        break
      }
    }

    result.splice(insertAt, 0, id)
    savedSet.add(id)
  }

  return result
}

export function normalizeSidebarMenuOrder(
  role: SidebarMenuRole,
  order: string[] | null | undefined,
): string[] {
  const defaultOrder = getDefaultSidebarMenuOrder(role)
  const allowedSet = new Set(defaultOrder)
  const seen = new Set<string>()
  const saved: string[] = []

  for (const id of order ?? []) {
    if (!allowedSet.has(id) || seen.has(id)) continue
    seen.add(id)
    saved.push(id)
  }

  const next =
    saved.length === 0
      ? defaultOrder
      : insertMissingMenuItemsAtDefaultPositions(saved, defaultOrder)

  return pinRunningScheduleAboveSettings(
    pinMarathonScheduleBelowRunningSchedule(
      pinRunningPortalManageBelowMyPortal(
        pinYouthAthleticsPortalBelowMyPortal(
          pinMyRunningPortalAboveAdultRunningPortal(next),
        ),
      ),
    ),
  )
}

export function readSidebarMenuOrder(role: SidebarMenuRole): string[] {
  if (typeof window === 'undefined') {
    return getDefaultSidebarMenuOrder(role)
  }

  try {
    const raw = window.localStorage.getItem(storageKey(role))
    if (!raw) return getDefaultSidebarMenuOrder(role)
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return getDefaultSidebarMenuOrder(role)
    return normalizeSidebarMenuOrder(role, parsed.map(String))
  } catch {
    return getDefaultSidebarMenuOrder(role)
  }
}

export function writeSidebarMenuOrder(role: SidebarMenuRole, order: string[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      storageKey(role),
      JSON.stringify(normalizeSidebarMenuOrder(role, order)),
    )
  } catch {
    // ignore quota / private mode
  }
}

export function normalizeSidebarMenuHidden(
  role: SidebarMenuRole,
  hidden: string[] | null | undefined,
): string[] {
  const allowed = new Set(getDefaultSidebarMenuOrder(role))
  const seen = new Set<string>()
  const next: string[] = []

  for (const id of hidden ?? []) {
    if (!allowed.has(id) || seen.has(id)) continue
    seen.add(id)
    next.push(id)
  }

  return next
}

export function readSidebarMenuHidden(role: SidebarMenuRole): string[] {
  if (typeof window === 'undefined') {
    return getDefaultSidebarMenuHidden(role)
  }

  try {
    const raw = window.localStorage.getItem(hiddenStorageKey(role))
    if (!raw) return getDefaultSidebarMenuHidden(role)
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return getDefaultSidebarMenuHidden(role)
    return normalizeSidebarMenuHidden(role, parsed.map(String))
  } catch {
    return getDefaultSidebarMenuHidden(role)
  }
}

export function writeSidebarMenuHidden(role: SidebarMenuRole, hidden: string[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      hiddenStorageKey(role),
      JSON.stringify(normalizeSidebarMenuHidden(role, hidden)),
    )
  } catch {
    // ignore quota / private mode
  }
}

export function orderSidebarMenuItems(
  role: SidebarMenuRole,
  order: string[],
  hidden?: string[] | null,
): SidebarMenuItemDef[] {
  const hiddenSet = new Set(normalizeSidebarMenuHidden(role, hidden))
  const byId = new Map(
    SIDEBAR_MENU_ITEMS.filter((item) => item.roles.includes(role)).map(
      (item) => [item.id, item],
    ),
  )

  return normalizeSidebarMenuOrder(role, order)
    .filter((id) => !hiddenSet.has(id))
    .map((id) => byId.get(id))
    .filter((item): item is SidebarMenuItemDef => Boolean(item))
}

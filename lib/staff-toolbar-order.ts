import {
  RUNNING_PORTAL_MANAGE_MENU_ID,
  SIDEBAR_MENU_ITEMS,
} from '@/lib/dashboard-menu-order'
import { canManageAdultRunningPortal } from '@/lib/running-league/portal-manage-access'
import type { User } from '@/lib/types'

export const STAFF_TOOLBAR_ACTION_IDS = [
  'calendar',
  'lesson-status',
  'running-schedule',
  'booking',
  'today-share',
  'memo',
] as const

export type StaffToolbarActionId = (typeof STAFF_TOOLBAR_ACTION_IDS)[number]
export type StaffToolbarItemId = string

export type StaffToolbarCatalogItem = {
  id: StaffToolbarItemId
  label: string
  href?: string
  kind: 'action' | 'page'
}

const ACTION_LABELS: Record<StaffToolbarActionId, string> = {
  calendar: '캘린더',
  'lesson-status': '수업현황',
  'running-schedule': '러닝 스케줄',
  booking: '예약 링크',
  'today-share': '오늘 수업 공유',
  memo: '메모장',
}

const ACTION_HREFS: Partial<Record<StaffToolbarActionId, string>> = {
  calendar: '/dashboard/calendar',
  'lesson-status': '/dashboard/lesson-status',
}

const STORAGE_PREFIX = 'onestep-staff-toolbar-order'

function staffToolbarRole(user: User): 'admin' | 'instructor' | null {
  if (user.role === 'admin') return 'admin'
  if (user.role === 'instructor' || user.role === 'coach') return 'instructor'
  return null
}

export function getStaffToolbarCatalog(user: User): StaffToolbarCatalogItem[] {
  const role = staffToolbarRole(user)
  if (!role) return []

  const actions: StaffToolbarCatalogItem[] = STAFF_TOOLBAR_ACTION_IDS.filter((id) => {
    if (id === 'booking' || id === 'today-share') return role === 'admin'
    return true
  }).map((id) => ({
    id,
    label: ACTION_LABELS[id],
    href: ACTION_HREFS[id],
    kind: 'action' as const,
  }))

  const coveredHrefs = new Set(
    actions.map((item) => item.href).filter((href): href is string => Boolean(href)),
  )

  const pages = SIDEBAR_MENU_ITEMS.filter((item) => {
    if (!item.roles.includes(role)) return false
    if (coveredHrefs.has(item.url)) return false
    if (item.id === RUNNING_PORTAL_MANAGE_MENU_ID && !canManageAdultRunningPortal(user)) {
      return false
    }
    return true
  }).map((item) => ({
    id: item.id,
    label:
      item.url === '/dashboard/settings/running-schedule' ? '러닝 스케줄 설정' : item.title,
    href: item.url,
    kind: 'page' as const,
  }))

  return [...actions, ...pages]
}

export function getDefaultStaffToolbarOrder(user: User): StaffToolbarItemId[] {
  const role = staffToolbarRole(user)
  if (!role) return []
  return STAFF_TOOLBAR_ACTION_IDS.filter((id) => {
    if (id === 'booking' || id === 'today-share') return role === 'admin'
    return true
  })
}

export function staffToolbarOrderStorageKey(userId: string) {
  return `${STORAGE_PREFIX}:${userId}`
}

export function normalizeStaffToolbarOrder(
  value: unknown,
  availableIds: readonly StaffToolbarItemId[],
  fallbackIds: readonly StaffToolbarItemId[] = availableIds,
): StaffToolbarItemId[] {
  const allowed = new Set(availableIds)
  const seen = new Set<StaffToolbarItemId>()
  const next: StaffToolbarItemId[] = []

  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item !== 'string') continue
      if (!allowed.has(item) || seen.has(item)) continue
      seen.add(item)
      next.push(item)
    }
  }

  if (next.length > 0) return next

  return fallbackIds.filter((id) => allowed.has(id))
}

export function readStaffToolbarOrder(
  userId: string,
  availableIds: readonly StaffToolbarItemId[],
  fallbackIds: readonly StaffToolbarItemId[] = availableIds,
): StaffToolbarItemId[] {
  if (typeof window === 'undefined') {
    return normalizeStaffToolbarOrder(null, availableIds, fallbackIds)
  }
  try {
    const raw = window.localStorage.getItem(staffToolbarOrderStorageKey(userId))
    return normalizeStaffToolbarOrder(
      raw ? JSON.parse(raw) : null,
      availableIds,
      fallbackIds,
    )
  } catch {
    return normalizeStaffToolbarOrder(null, availableIds, fallbackIds)
  }
}

export function writeStaffToolbarOrder(userId: string, order: StaffToolbarItemId[]) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(
    staffToolbarOrderStorageKey(userId),
    JSON.stringify(order),
  )
}

export function moveStaffToolbarItem(
  order: StaffToolbarItemId[],
  id: StaffToolbarItemId,
  delta: number,
): StaffToolbarItemId[] {
  const index = order.indexOf(id)
  const nextIndex = index + delta
  if (index < 0 || nextIndex < 0 || nextIndex >= order.length) return order
  const next = [...order]
  const [item] = next.splice(index, 1)
  next.splice(nextIndex, 0, item)
  return next
}

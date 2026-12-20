export const STAFF_TOOLBAR_ITEM_IDS = [
  'calendar',
  'lesson-status',
  'running-schedule',
  'booking',
  'today-share',
  'memo',
] as const

export type StaffToolbarItemId = (typeof STAFF_TOOLBAR_ITEM_IDS)[number]

export const STAFF_TOOLBAR_DEFAULT_ORDER: StaffToolbarItemId[] = [
  ...STAFF_TOOLBAR_ITEM_IDS,
]

const STORAGE_PREFIX = 'onestep-staff-toolbar-order'

export function staffToolbarOrderStorageKey(userId: string) {
  return `${STORAGE_PREFIX}:${userId}`
}

export function normalizeStaffToolbarOrder(
  value: unknown,
  availableIds: readonly StaffToolbarItemId[],
): StaffToolbarItemId[] {
  const allowed = new Set(availableIds)
  const seen = new Set<StaffToolbarItemId>()
  const next: StaffToolbarItemId[] = []

  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item !== 'string') continue
      if (!allowed.has(item as StaffToolbarItemId)) continue
      const id = item as StaffToolbarItemId
      if (seen.has(id)) continue
      seen.add(id)
      next.push(id)
    }
  }

  for (const id of STAFF_TOOLBAR_DEFAULT_ORDER) {
    if (!allowed.has(id) || seen.has(id)) continue
    next.push(id)
  }

  return next
}

export function readStaffToolbarOrder(
  userId: string,
  availableIds: readonly StaffToolbarItemId[],
): StaffToolbarItemId[] {
  if (typeof window === 'undefined') {
    return normalizeStaffToolbarOrder(null, availableIds)
  }
  try {
    const raw = window.localStorage.getItem(staffToolbarOrderStorageKey(userId))
    return normalizeStaffToolbarOrder(raw ? JSON.parse(raw) : null, availableIds)
  } catch {
    return normalizeStaffToolbarOrder(null, availableIds)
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

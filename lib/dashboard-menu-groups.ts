export type SidebarMenuGroupId = 'ops' | 'running' | 'settings'

export type SidebarMenuGroupDef = {
  id: SidebarMenuGroupId
  title: string
  itemIds: string[]
}

export const STAFF_SIDEBAR_MENU_GROUPS: SidebarMenuGroupDef[] = [
  {
    id: 'ops',
    title: '센터 운영',
    itemIds: [
      '/dashboard',
      '/dashboard/lesson-status',
      '/dashboard/calendar',
      '/dashboard/members',
      '/dashboard/members/new',
      '/dashboard/applications',
      '/dashboard/shop-admin',
      '/dashboard/sessions',
      '/dashboard/lessons',
      '/dashboard/attendance',
      '/dashboard/instructors',
      '/dashboard/reports',
      '/dashboard/lesson-reviews',
      '/dashboard/settings/center-contact',
    ],
  },
  {
    id: 'running',
    title: '러닝 · 콘텐츠',
    itemIds: [
      '/dashboard/running-portal',
      '/dashboard/running-portal/manage',
      '/dashboard/settings/adult-running-portal',
      '/dashboard/youth-athletics-portal',
      '/dashboard/adaptive-coaching',
      '/dashboard/training-planner',
      '/dashboard/settings/marathon-schedule',
      '/dashboard/settings/running-schedule',
      '/dashboard/settings/youth-athletics-schedule',
      '/dashboard/speed-league',
    ],
  },
  {
    id: 'settings',
    title: '설정',
    itemIds: ['/dashboard/settings'],
  },
]

export function resolveSidebarMenuGroupId(itemId: string): SidebarMenuGroupId {
  for (const group of STAFF_SIDEBAR_MENU_GROUPS) {
    if (group.itemIds.includes(itemId)) return group.id
  }
  if (
    itemId.includes('running') ||
    itemId.includes('marathon') ||
    itemId.includes('youth-athletics') ||
    itemId.includes('adaptive-coaching') ||
    itemId.includes('training-planner') ||
    itemId.includes('speed-league')
  ) {
    return 'running'
  }
  if (itemId === '/dashboard/settings' || itemId.startsWith('/dashboard/settings/backup')) {
    return 'settings'
  }
  return 'ops'
}

export function groupSidebarMenuItems<T extends { id: string }>(
  items: T[],
): Array<SidebarMenuGroupDef & { items: T[] }> {
  const buckets = new Map<SidebarMenuGroupId, T[]>()
  for (const group of STAFF_SIDEBAR_MENU_GROUPS) buckets.set(group.id, [])

  for (const item of items) {
    const groupId = resolveSidebarMenuGroupId(item.id)
    const bucket = buckets.get(groupId) ?? []
    bucket.push(item)
    buckets.set(groupId, bucket)
  }

  return STAFF_SIDEBAR_MENU_GROUPS.map((group) => {
    const bucket = buckets.get(group.id) ?? []
    const rank = new Map(group.itemIds.map((id, index) => [id, index]))
    const sorted = [...bucket].sort((left, right) => {
      const leftRank = rank.get(left.id) ?? group.itemIds.length
      const rightRank = rank.get(right.id) ?? group.itemIds.length
      return leftRank - rightRank
    })
    return { ...group, items: sorted }
  }).filter((group) => group.items.length > 0)
}

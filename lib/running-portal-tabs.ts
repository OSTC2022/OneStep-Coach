export const RUNNING_PORTAL_TABS = [
  { id: 'ranking', label: '랭킹 · 기록' },
  { id: 'battle', label: '이겨라 팀전' },
  { id: 'gear', label: '뱃지 · 러닝화' },
  { id: 'races', label: '대회 일정' },
] as const

export type RunningPortalTabId = (typeof RUNNING_PORTAL_TABS)[number]['id']

export function parseRunningPortalTab(
  value: string | null | undefined,
): RunningPortalTabId {
  if (value === 'battle' || value === 'gear' || value === 'races' || value === 'ranking') {
    return value
  }
  return 'ranking'
}

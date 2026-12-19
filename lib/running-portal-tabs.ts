export const RUNNING_PORTAL_TABS = [
  { id: 'ranking', label: '랭킹 · 기록' },
  { id: 'gear', label: '뱃지 · 러닝화' },
  { id: 'vdot', label: 'VDOT' },
  { id: 'battle', label: '이겨라 팀전' },
] as const

export type RunningPortalTabId = (typeof RUNNING_PORTAL_TABS)[number]['id']

export function parseRunningPortalTab(
  value: string | null | undefined,
): RunningPortalTabId {
  if (value === 'battle' || value === 'gear' || value === 'ranking' || value === 'vdot') {
    return value
  }
  return 'ranking'
}

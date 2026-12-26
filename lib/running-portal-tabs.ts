export const RUNNING_PORTAL_TABS = [
  { id: 'ranking', label: '랭킹 · 기록' },
  { id: 'gear', label: '뱃지 · 러닝화' },
  { id: 'training-lab', label: '트레이닝 랩' },
  { id: 'battle', label: '이겨라 팀전' },
] as const

export type RunningPortalTabId = (typeof RUNNING_PORTAL_TABS)[number]['id']

/**
 * 트레이닝 랩 탭 URL 값 — 새 값은 `training-lab`.
 * 옛 VDOT 탭 북마크(?tab=vdot)와 별칭도 같은 「트레이닝 랩」으로 연결한다.
 */
const TRAINING_LAB_TAB_PARAMS = [
  'training-lab',
  'traininglab',
  'training_lab',
  'lab',
  'pace',
  'vdot',
] as const

function normalizeTabParam(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

/** URL 의 tab 값이 트레이닝 랩(또는 옛 VDOT) 탭인지 */
export function isTrainingLabTabParam(value: string | null | undefined): boolean {
  return (TRAINING_LAB_TAB_PARAMS as readonly string[]).includes(normalizeTabParam(value))
}

export function parseRunningPortalTab(
  value: string | null | undefined,
): RunningPortalTabId {
  const normalized = normalizeTabParam(value)
  if (normalized === 'battle' || normalized === 'gear' || normalized === 'ranking') {
    return normalized
  }
  if (isTrainingLabTabParam(normalized)) {
    return 'training-lab'
  }
  return 'ranking'
}

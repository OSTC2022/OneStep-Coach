/**
 * 월간 캘린더 좌우 스와이프(드래그) 달 넘기기 방향 판정.
 * - 수평 이동이 SWIPE_MIN_DX_PX 이상이어야 함
 * - 수직 이동이 수평의 1/SWIPE_DIRECTION_RATIO 보다 크면 세로 스크롤로 간주해 무시
 * @returns 왼쪽으로 밀면 1(다음 달), 오른쪽으로 밀면 -1(이전 달), 아니면 null
 */
export const CALENDAR_SWIPE_MIN_DX_PX = 50
export const CALENDAR_SWIPE_DIRECTION_RATIO = 1.4
export const CALENDAR_SWIPE_CANCEL_DY_PX = 16

export function resolveCalendarSwipeDirection(
  dx: number,
  dy: number,
): -1 | 1 | null {
  if (Math.abs(dx) < CALENDAR_SWIPE_MIN_DX_PX) return null
  if (Math.abs(dx) <= Math.abs(dy) * CALENDAR_SWIPE_DIRECTION_RATIO) return null
  return dx < 0 ? 1 : -1
}

/** 이동 중 세로 스크롤이 뚜렷하게 우세해지면 이번 제스처를 스와이프로 보지 않는다 */
export function shouldCancelCalendarSwipe(dx: number, dy: number): boolean {
  return (
    Math.abs(dy) > CALENDAR_SWIPE_CANCEL_DY_PX &&
    Math.abs(dy) > Math.abs(dx) * CALENDAR_SWIPE_DIRECTION_RATIO
  )
}

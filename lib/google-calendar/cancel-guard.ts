/**
 * Google 캘린더 '취소(cancelled)' 역동기화 보호 가드.
 *
 * 배경(2026-12-27 사고):
 *  - 반복 마스터(이교직)의 회차 하나를 '이 수업만' 다른 강사(장지용)로 변경하면
 *    앱은 마스터 아래 exception 행을 만들고, 그 행은 별도 Google 이벤트(수업2)로 push된다.
 *  - 기존 마스터 시리즈의 같은 날짜 회차를 Google에서 지우면(중복 정리·동기화 등)
 *    Google 웹훅 역동기화가 그 취소를 '마스터의 그 날짜 행 전부'에 적용해
 *    방금 강사를 바꾼 exception 행까지 cancelled로 덮었다. 이어서 캘린더 정리 로직이
 *    그 cancelled exception을 하드 삭제해 수업이 통째로 사라졌다.
 *  - 규칙: 취소된 Google 이벤트가 '자기 이벤트'인 행(google_event_id가 없거나 이 이벤트 id와 같음)만
 *    취소/삭제 대상이다. 다른 Google 이벤트에 연결된 레슨은 독립된 수업이므로 건드리지 않는다.
 */

export type GoogleCancelRowLike = {
  id: string
  google_event_id?: string | null
  google_calendar_id?: string | null
  event_type?: string | null
  session_deducted?: boolean | null
  event_status?: string | null
  attendance_status?: string | null
}

/** 이 행이 취소된 Google 이벤트와 '다른' Google 이벤트에 연결돼 있는가 */
export function isRowOwnedByOtherGoogleEvent(
  row: Pick<GoogleCancelRowLike, 'google_event_id'>,
  cancelledEventId: string | null | undefined,
): boolean {
  const own = row.google_event_id?.trim()
  const cancelled = cancelledEventId?.trim()
  if (!own) return false
  if (!cancelled) return true
  return own !== cancelled
}

/** 시리즈 회차 취소를 적용해도 되는 행만 남긴다 (다른 Google 이벤트로 나간 레슨 보호) */
export function filterOccurrenceRowsForGoogleCancel<T extends GoogleCancelRowLike>(
  rows: T[] | null | undefined,
  cancelledEventId: string | null | undefined,
): T[] {
  return (rows ?? []).filter((row) => !isRowOwnedByOtherGoogleEvent(row, cancelledEventId))
}

/**
 * 캘린더 화면 백그라운드 정리(purgeCancelledRecurrenceExceptions)에서 삭제해도 되는 cancelled exception인가.
 *  - Google 이벤트(회차 or recurring id)와 엮인 행은 절대 지우지 않는다.
 *  - 세션이 차감됐거나 출석 보호 기록이 있는 행도 지우지 않는다.
 */
export function canPurgeCancelledException(
  row: Pick<
    GoogleCancelRowLike,
    'google_event_id' | 'event_type' | 'session_deducted'
  > & { google_recurring_event_id?: string | null },
): boolean {
  if (row.event_type && row.event_type !== 'exception') return false
  if (row.google_recurring_event_id) return false
  if (row.google_event_id) return false
  if (row.session_deducted) return false
  return true
}

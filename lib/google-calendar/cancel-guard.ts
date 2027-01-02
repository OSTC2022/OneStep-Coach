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

export type CancelSlotSiblingRow = {
  id: string
  lesson_date?: string | null
  start_time?: string | null
  member_id?: string | null
  member_name?: string | null
  title?: string | null
  event_type?: string | null
  event_status?: string | null
  attendance_status?: string | null
  google_event_id?: string | null
  google_calendar_id?: string | null
  session_deducted?: boolean | null
  sync_origin?: string | null
}

export type CancelSlotIdentity = {
  lessonDate: string
  startTime?: string | null
  memberId?: string | null
  memberName?: string | null
}

export function normalizeSlotTime(value?: string | null): string {
  return (value ?? '').trim().slice(0, 5)
}

function normalizeSlotText(value?: string | null): string {
  return (value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
}

/** 취소 역동기화에서 '살아있는 수업'으로 취급하는 행인가 */
export function isActiveSlotRow(row: {
  event_type?: string | null
  event_status?: string | null
  attendance_status?: string | null
}): boolean {
  if (row.event_type === 'recurring_master') return false
  if (row.event_status === 'cancelled') return false
  if (row.attendance_status === 'cancelled') return false
  return true
}

function slotRowMatchesMember(row: CancelSlotSiblingRow, slot: CancelSlotIdentity): boolean {
  const rowMemberId = row.member_id ? String(row.member_id) : ''
  const slotMemberId = slot.memberId ? String(slot.memberId) : ''
  if (rowMemberId && slotMemberId) {
    if (rowMemberId === slotMemberId) return true
  }

  const slotName = normalizeSlotText(slot.memberName)
  if (slotName) {
    const rowName = normalizeSlotText(row.member_name)
    const rowTitle = normalizeSlotText(row.title)
    if (rowName && (slotName === rowName || slotName.startsWith(rowName))) return true
    if (rowTitle && (slotName === rowTitle || slotName.startsWith(rowTitle))) return true
  }

  if (rowMemberId && slotMemberId) return false
  if (slotMemberId && rowMemberId) return false
  return false
}

/**
 * 같은 (날짜, 시작시각, 회원) 슬롯에 '취소된 Google 이벤트 자신의 행'이 아닌 다른 활성 수업
 * (예: 강사 변경으로 다른 캘린더에 따로 등록된 exception — 다른 onestepLessonId)이 있는지 찾는다.
 *
 * 배경(2027-01-02):
 *  - 반복 회차를 '이 수업만' 장지용으로 바꾸면 앱은 새 exception(다른 lessonId)을 만들어 수업2로 push한다.
 *  - 그 뒤 Google 「수업」에서 옛 반복 회차 인스턴스가 삭제(또는 그 취소 이벤트가 웹훅으로 재전달)되면,
 *    취소 역동기화가 같은 슬롯의 활성 exception/해당 일자 수업을 취소·삭제하고 마스터에 EXDATE를 박아
 *    수업 자체를 지워 버렸다.
 *  - 규칙: 같은 슬롯에 취소 이벤트와 다른 활성 수업이 살아 있으면 이 취소 이벤트는 적용하지 않는다.
 */
export function findActiveSlotSiblingRows<T extends CancelSlotSiblingRow>(
  rows: T[] | null | undefined,
  slot: CancelSlotIdentity,
  guard?: {
    cancelledEventId?: string | null
    cancelledLessonId?: string | null
  },
): T[] {
  const date = normalizeSlotText(slot.lessonDate)
  const time = normalizeSlotTime(slot.startTime)
  if (!date || !time) return []
  if (!slot.memberId && !normalizeSlotText(slot.memberName)) return []

  const cancelledEventId = guard?.cancelledEventId?.trim() || null
  const cancelledLessonId = guard?.cancelledLessonId?.trim() || null

  return (rows ?? []).filter((row) => {
    if (!row?.id) return false
    if (!isActiveSlotRow(row)) return false
    if (row.lesson_date && normalizeSlotText(row.lesson_date) !== date) return false
    if (normalizeSlotTime(row.start_time) !== time) return false
    if (cancelledEventId && row.google_event_id?.trim() === cancelledEventId) return false
    if (cancelledLessonId && String(row.id) === cancelledLessonId) return false
    return slotRowMatchesMember(row, slot)
  })
}

/**
 * 취소된 Google 이벤트가 OS의 '오래된 onestepLessonId' 기준 삭제 이벤트(에코)인지 판별한다.
 *  - 이벤트가 가리키는 lessonId 행이 아직 활성인데, 그 행이 이미 '다른 Google 이벤트'에 연결돼 있으면
 *    이 취소 이벤트는 그 수업을 지울 자격이 없다.
 *  - 반복 마스터의 확장 인스턴스는 마스터의 onestepLessonId를 물려받으므로 이 규칙으로 막지 않는다
 *    (그 경우는 findActiveSlotSiblingRows 의 슬롯 보호가 담당).
 */
export function isCancelledEventStaleByLessonId(input: {
  eventLessonId?: string | null
  eventId?: string | null
  matchedOwnRow?: boolean
  linkedLesson?: {
    id?: string | null
    google_event_id?: string | null
    event_type?: string | null
    event_status?: string | null
    attendance_status?: string | null
  } | null
}): boolean {
  if (input.matchedOwnRow) return false
  const eventLessonId = input.eventLessonId?.trim()
  const linked = input.linkedLesson
  if (!eventLessonId || !linked?.id) return false
  if (String(linked.id) !== eventLessonId) return false
  if (linked.event_type === 'recurring_master') return false
  if (linked.event_status === 'cancelled' || linked.attendance_status === 'cancelled') return false
  const ownEventId = linked.google_event_id?.trim()
  const cancelledEventId = input.eventId?.trim()
  if (!ownEventId) return false
  if (cancelledEventId && ownEventId === cancelledEventId) return false
  return true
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

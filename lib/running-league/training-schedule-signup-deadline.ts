import { getKstDateKey } from '@/lib/member-backup/kst-date'

/** 당일 참여 신청 마감 시각 (KST, 시) — 오후 4시 */
export const TRAINING_SCHEDULE_SIGNUP_DEADLINE_HOUR = 16

/** 훈련 요일: 0=월 … 5=토, 6=일 */
export function isTrainingScheduleWeekend(weekday: number): boolean {
  return weekday === 5 || weekday === 6
}

/** 당일 오후 4:00 (KST). weekday는 호환용으로 받으며 사용하지 않는다. */
export function getTrainingScheduleSignupDeadlineHour(_weekday?: number): number {
  return TRAINING_SCHEDULE_SIGNUP_DEADLINE_HOUR
}

function getKstHourMinute(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)

  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '0'

  return {
    hour: Number(value('hour')),
    minute: Number(value('minute')),
  }
}

/**
 * 해당 훈련일 참여 신청 마감 여부.
 * - 훈련일(schedule_date) 기준 당일 오후 4시(16:00 KST) 이후 마감
 * - schedule_date 없으면 "오늘"이 그 요일이면 오늘 시각으로 판정
 */
export function isTrainingScheduleSignupClosed(input: {
  weekday: number
  scheduleDate?: string | null
  now?: Date
}): boolean {
  const now = input.now ?? new Date()
  const today = getKstDateKey(now)
  const scheduleDate = (input.scheduleDate ?? '').slice(0, 10)
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(scheduleDate) ? scheduleDate : today

  if (targetDate < today) return true
  if (targetDate > today) return false

  const { hour, minute } = getKstHourMinute(now)
  const deadlineHour = getTrainingScheduleSignupDeadlineHour(input.weekday)
  return hour * 60 + minute >= deadlineHour * 60
}

export function trainingScheduleSignupClosedMessage(_weekday?: number): string {
  return '참여 신청이 마감되었습니다. (당일 오후 4시 이후에는 신청할 수 없습니다.)'
}

/** 훈련 일정 화면 상단 안내 */
export function trainingScheduleSignupDeadlineNotice(): string {
  return '당일 오후 4시가 지나면 수업 참여 신청을 할 수 없습니다. 미리 신청해 주세요.'
}

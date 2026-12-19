import { getKstDateKey } from '@/lib/member-backup/kst-date'

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

function resolveKstDateKey(reference: Date | string = new Date()): string {
  if (typeof reference === 'string') {
    const key = reference.trim().slice(0, 10)
    if (DATE_KEY_RE.test(key)) return key
  }
  return getKstDateKey(reference instanceof Date ? reference : new Date())
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** 한국 날짜 기준으로 월을 이동한 YYYY-MM-DD. 말일을 넘기면 그달 말일로 맞춘다. */
export function shiftKstDateKeyMonths(dateKey: string, deltaMonths: number): string {
  const key = resolveKstDateKey(dateKey)
  const year = Number(key.slice(0, 4))
  const month = Number(key.slice(5, 7))
  const day = Number(key.slice(8, 10))
  const shifted = new Date(Date.UTC(year, month - 1 + deltaMonths, 1))
  const nextYear = shifted.getUTCFullYear()
  const nextMonth = shifted.getUTCMonth() + 1
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth))
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`
}

/** 한국 시간 기준 해당 월 1일 ~ 말일. 현재 월의 상한은 오늘(KST). */
export function currentMonthDateRange(reference: Date | string = new Date()): { start: string; end: string } {
  const key = resolveKstDateKey(reference)
  const monthKey = key.slice(0, 7)
  const year = Number(monthKey.slice(0, 4))
  const month = Number(monthKey.slice(5, 7))
  const monthEnd = `${monthKey}-${String(daysInMonth(year, month)).padStart(2, '0')}`
  const today = getKstDateKey()
  return {
    start: `${monthKey}-01`,
    end: monthEnd > today ? today : monthEnd,
  }
}

export function formatCurrentMonthRankingLabel(reference: Date | string = new Date()): string {
  const key = resolveKstDateKey(reference)
  return `${key.slice(0, 4)}년 ${Number(key.slice(5, 7))}월`
}

export function formatKstDayLabel(dateKey: string): string {
  const key = resolveKstDateKey(dateKey)
  return `${key.slice(0, 4)}년 ${Number(key.slice(5, 7))}월 ${Number(key.slice(8, 10))}일`
}

export function formatNextMonthRankingResetLabel(reference: Date | string = new Date()): string {
  const next = shiftKstDateKeyMonths(`${resolveKstDateKey(reference).slice(0, 7)}-01`, 1)
  return `${Number(next.slice(5, 7))}월 1일`
}

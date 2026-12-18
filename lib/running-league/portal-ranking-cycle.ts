import { getKstDateKey, toKstDateKey } from '@/lib/date'
import { formatKstDayLabel } from '@/lib/running-league/month-range'

import type { RankingPeriod } from '@/lib/running-league/ranking-period'

function formatCycleShortLabel(dateKey: string, includeYear: boolean): string {
  const key = dateKey.slice(0, 10)
  const year = key.slice(0, 4)
  const month = Number(key.slice(5, 7))
  const day = Number(key.slice(8, 10))
  return includeYear ? `${year}.${month}.${day}` : `${month}.${day}`
}

/** DB에 저장된 기간 시작일 — 없으면 한국 시간 기준 당월 1일 */
export function resolvePortalRankingCycleStartDate(
  stored: string | null | undefined,
): string {
  const key = toKstDateKey(stored)
  if (key) return key
  return `${getKstDateKey().slice(0, 7)}-01`
}

export function portalRankingDateRange(cycleStartDate: string | null | undefined): {
  start: string
  end: string
} {
  const start = resolvePortalRankingCycleStartDate(cycleStartDate)
  const end = getKstDateKey()
  return { start, end }
}

export function formatRankingCycleLabel(start: string, end: string): string {
  const startKey = start.slice(0, 10)
  const endKey = end.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startKey) || !/^\d{4}-\d{2}-\d{2}$/.test(endKey)) {
    return `${start} ~ ${end}`
  }
  if (startKey === endKey) {
    return formatKstDayLabel(startKey)
  }
  return `${formatCycleShortLabel(startKey, true)} ~ ${formatCycleShortLabel(endKey, false)}`
}

export function rankingPeriodFromCycleStart(cycleStartDate: string): RankingPeriod {
  const end = getKstDateKey()
  try {
    const start = cycleStartDate.slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw new Error('invalid cycle start')
    const monthKey = start.slice(0, 7)
    return {
      start,
      end,
      label: formatRankingCycleLabel(start, end),
      monthKey,
      mode: 'cycle',
      asOfDate: end,
    }
  } catch {
    const monthKey = end.slice(0, 7)
    return {
      start: `${monthKey}-01`,
      end,
      label: formatRankingCycleLabel(`${monthKey}-01`, end),
      monthKey,
      mode: 'cycle',
      asOfDate: end,
    }
  }
}

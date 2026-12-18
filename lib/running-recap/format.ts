import { roundMileageKm } from '@/lib/running-league/mileage-leaderboard'

export function formatRecapKm(km: number): string {
  return roundMileageKm(km).toFixed(1)
}

export function formatRecapDelta(deltaKm: number): string {
  const rounded = roundMileageKm(deltaKm)
  if (rounded > 0) return `+${rounded.toFixed(1)}km ▲`
  if (rounded < 0) return `${rounded.toFixed(1)}km ▼`
  return '0.0km'
}

export function formatRecapMonthLabel(monthKey: string): string {
  const year = monthKey.slice(0, 4)
  const month = Number(monthKey.slice(5, 7))
  if (!year || !month) return monthKey
  return `${year}년 ${month}월`
}

export function isMonthKey(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}$/.test(value))
}

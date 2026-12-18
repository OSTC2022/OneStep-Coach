export type TeamBattleSide = 'coach' | 'member'

export function achievementPercent(distanceKm: number, targetKm: number): number {
  const target = Number(targetKm)
  const distance = Math.max(0, Number(distanceKm) || 0)
  if (!Number.isFinite(target) || target <= 0) return 0
  return Math.round((distance / target) * 1000) / 10
}

export function leadingTeam(
  coachPercent: number,
  memberPercent: number,
): TeamBattleSide | 'draw' {
  if (coachPercent > memberPercent) return 'coach'
  if (memberPercent > coachPercent) return 'member'
  return 'draw'
}

export function daysUntilEnd(endDate: string, today: string): number {
  const end = Date.parse(`${endDate}T00:00:00+09:00`)
  const now = Date.parse(`${today}T00:00:00+09:00`)
  if (!Number.isFinite(end) || !Number.isFinite(now)) return 0
  return Math.round((end - now) / 86_400_000)
}

export function formatDday(endDate: string, today: string, status: string): string {
  if (status === 'ended') return '종료'
  const days = daysUntilEnd(endDate, today)
  if (days > 0) return `D-${days}`
  if (days === 0) return 'D-day'
  return '기간 종료'
}

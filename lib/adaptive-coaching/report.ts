import { addDays, diffDays, mondayOf } from './format'
import type { TrainingLog } from './types'

export type ReportKind = 'daily' | 'weekly' | 'monthly'

export type RunReport = {
  kind: ReportKind
  memberId: string
  from: string
  to: string
  totalDistanceKm: number
  totalMinutes: number
  /** 거리 가중 평균 페이스(초/km). 거리 데이터가 없으면 null */
  avgPaceSecPerKm: number | null
  /** 시간 가중 평균 심박수. 심박 데이터가 없으면 null */
  avgHr: number | null
  sessions: number
  plannedSessions: number
  completionRate: number | null
  avgRpe: number | null
}

export function reportRange(kind: ReportKind, anchor: string): { from: string; to: string } {
  if (kind === 'daily') return { from: anchor, to: anchor }
  if (kind === 'weekly') {
    const from = mondayOf(anchor)
    return { from, to: addDays(from, 6) }
  }
  const from = `${anchor.slice(0, 7)}-01`
  const d = new Date(`${from}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + 1)
  d.setUTCDate(0)
  return { from, to: d.toISOString().slice(0, 10) }
}

/** 입력되지 않은 값은 0 으로 만들지 않고 null 로 둔다 */
export function buildRunReport(
  logs: TrainingLog[],
  memberId: string,
  kind: ReportKind,
  anchor: string,
): RunReport {
  const { from, to } = reportRange(kind, anchor)
  const inRange = logs.filter(
    (l) => l.memberId === memberId && diffDays(l.date, from) >= 0 && diffDays(to, l.date) >= 0,
  )
  const done = inRange.filter((l) => l.completed)
  const totalDistanceKm = done.reduce((s, l) => s + (l.distanceKm ?? 0), 0)
  const totalMinutes = done.reduce((s, l) => s + (l.durationMin ?? 0), 0)

  const withPace = done.filter((l) => l.distanceKm && l.durationMin)
  const paceDist = withPace.reduce((s, l) => s + l.distanceKm!, 0)
  const paceSec = withPace.reduce((s, l) => s + l.durationMin! * 60, 0)

  const withHr = done.filter((l) => l.avgHr && l.durationMin)
  const hrWeight = withHr.reduce((s, l) => s + l.durationMin!, 0)
  const rpes = done.map((l) => l.rpe).filter((v): v is number => v != null)

  return {
    kind,
    memberId,
    from,
    to,
    totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
    totalMinutes: Math.round(totalMinutes),
    avgPaceSecPerKm: paceDist > 0 ? paceSec / paceDist : null,
    avgHr: hrWeight > 0 ? Math.round(withHr.reduce((s, l) => s + l.avgHr! * l.durationMin!, 0) / hrWeight) : null,
    sessions: done.length,
    plannedSessions: inRange.length,
    completionRate: inRange.length > 0 ? done.length / inRange.length : null,
    avgRpe: rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null,
  }
}

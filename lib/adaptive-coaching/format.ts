export function formatPace(secPerKm: number | undefined | null): string {
  if (secPerKm == null || !Number.isFinite(secPerKm) || secPerKm <= 0) return '—'
  const total = Math.round(secPerKm)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatPaceRange(range: { minSec: number; maxSec: number } | undefined): string {
  if (!range) return '—'
  return `${formatPace(range.minSec)}~${formatPace(range.maxSec)}/km`
}

export function formatDuration(totalSec: number | undefined | null): string {
  if (totalSec == null || !Number.isFinite(totalSec) || totalSec <= 0) return '—'
  const t = Math.round(totalSec)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const s = t % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

/** "mm:ss" / "h:mm:ss" → 초. 비어 있거나 잘못되면 undefined */
export function parseDuration(value: string | undefined | null): number | undefined {
  if (!value) return undefined
  const parts = value.trim().split(':').map((p) => Number(p))
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !Number.isFinite(p) || p < 0)) {
    return undefined
  }
  const [a, b, c] = parts.length === 3 ? parts : [0, parts[0], parts[1]]
  const sec = a * 3600 + b * 60 + c
  return sec > 0 ? sec : undefined
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function diffDays(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00Z`).getTime()
  const db = new Date(`${b}T00:00:00Z`).getTime()
  return Math.round((da - db) / 86400000)
}

/** 해당 날짜가 속한 주의 월요일 (YYYY-MM-DD) */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`)
  const dow = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

export function round(value: number, step = 1): number {
  // 0.1 단위 곱셈에서 생기는 부동소수 오차(12.100000000000001)를 제거
  return Number((Math.round(value / step) * step).toFixed(6))
}

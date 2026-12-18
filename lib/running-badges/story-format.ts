export function formatStoryDistance(km: number | null | undefined): string {
  const value = Number(km)
  if (!Number.isFinite(value) || value <= 0) return '0.00'
  return value.toFixed(2)
}

export function formatStoryPace(pace: string | null | undefined): string | null {
  const raw = pace?.trim()
  if (!raw) return null
  const matched = raw.match(/(\d+)\s*[:'′]\s*(\d{1,2})/)
  if (!matched) return raw
  return `${Number(matched[1])}'${matched[2].padStart(2, '0')}"`
}

export function formatStoryDuration(duration: string | null | undefined): string | null {
  const raw = duration?.trim()
  return raw || null
}

export function formatStoryHeartRate(heartRate: number | null | undefined): string | null {
  const value = Number(heartRate)
  if (!Number.isFinite(value) || value <= 0) return null
  return String(Math.round(value))
}

export function formatStoryDate(dateKey: string | null | undefined): string {
  const key = dateKey?.slice(0, 10) ?? ''
  const match = key.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return key
  return `${match[1]}.${match[2]}.${match[3]}`
}

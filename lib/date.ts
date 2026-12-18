/** 한국 시간(Asia/Seoul) 기준 yyyy-MM-dd */
export function getKstDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

/** 날짜 전용 값·타임스탬프를 KST 달력 날짜(YYYY-MM-DD)로 맞춘다 */
export function toKstDateKey(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) {
    const key = trimmed.slice(0, 10)
    return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null
  }
  return getKstDateKey(parsed)
}

/** 두 YYYY-MM-DD 날짜 키의 달력일 차이 (end - start) */
export function diffKstDateKeys(startKey: string, endKey: string): number {
  const start = startKey.slice(0, 10)
  const end = endKey.slice(0, 10)
  const startUtc = Date.UTC(
    Number(start.slice(0, 4)),
    Number(start.slice(5, 7)) - 1,
    Number(start.slice(8, 10)),
  )
  const endUtc = Date.UTC(
    Number(end.slice(0, 4)),
    Number(end.slice(5, 7)) - 1,
    Number(end.slice(8, 10)),
  )
  return Math.round((endUtc - startUtc) / 86_400_000)
}

/** YYYY-MM-DD 날짜 키를 달력 기준으로 이동 */
export function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.slice(0, 10).split('-').map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  const yyyy = shifted.getUTCFullYear()
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(shifted.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/** 날짜 전용 값(자정 UTC/오프셋 포함)이면 시각을 붙이지 않는다 */
export function isDateOnlyTimestamp(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed.includes('T')) return true
  return /T00:00:00(?:\.0+)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(trimmed)
}

/** 결제일 표시 — 날짜 전용 값은 YYYY-MM-DD, 실제 시각이 있으면 그대로 날짜 키 */
export function formatDateOnlyLabel(value: string | null | undefined): string {
  if (!value) return '-'
  return value.trim().slice(0, 10) || '-'
}

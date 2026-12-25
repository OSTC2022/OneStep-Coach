import type {
  MonthlyRecapAccentId,
  MonthlyRecapTextThemeId,
  MonthlyRecapVersionId,
} from './types'

/** lib/running-league/mileage-leaderboard.ts 의 roundMileageKm 과 같은 규칙(소수 1자리 반올림) — 이 파일은 node 단위 테스트에서 바로 import 한다 */
function roundMileageKm(km: number): number {
  if (!Number.isFinite(km)) return 0
  return Math.round(km * 10) / 10
}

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

/* ── 추가 버전(영문 미니멀 · 투명 오버레이)용 헬퍼 ───────────────────────── */

const RECAP_MONTH_EN_UPPER = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
] as const

const RECAP_MONTH_EN_SHORT = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const

/** "2026-12" → { upper: "DECEMBER 2026", short: "DEC 2026" } */
export function formatRecapMonthEn(monthKey: string): { upper: string; short: string } {
  const year = monthKey.slice(0, 4)
  const month = Number(monthKey.slice(5, 7))
  if (!year || !Number.isInteger(month) || month < 1 || month > 12) {
    return { upper: monthKey, short: monthKey }
  }
  return {
    upper: `${RECAP_MONTH_EN_UPPER[month - 1]} ${year}`,
    short: `${RECAP_MONTH_EN_SHORT[month - 1]} ${year}`,
  }
}

/** "2026-01" → "2025-12" (이전 달 monthKey) */
export function previousRecapMonthKey(monthKey: string): string {
  const year = Number(monthKey.slice(0, 4))
  const month = Number(monthKey.slice(5, 7))
  if (!year || !month) return monthKey
  const prevYear = month === 1 ? year - 1 : year
  const prevMonth = month === 1 ? 12 : month - 1
  return `${prevYear}-${String(prevMonth).padStart(2, '0')}`
}

/** 지난 달 대비 영문 표기: "+12.3 km" · "-4.0 km" · "0.0 km" */
export function formatRecapDeltaEn(deltaKm: number): string {
  const rounded = roundMileageKm(deltaKm)
  if (rounded > 0) return `+${rounded.toFixed(1)} km`
  if (rounded < 0) return `${rounded.toFixed(1)} km`
  return '0.0 km'
}

/**
 * duration 문자열을 초로 변환.
 *  · "43:37" → 2617 · "1:27:03" → 5223 · "43분 37초" · "1시간 27분" · "45분" 모두 처리. 읽을 수 없으면 0.
 */
export function parseRecapDurationSeconds(value: string | null | undefined): number {
  const text = String(value ?? '').trim()
  if (!text) return 0
  const clock = text.match(/^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/)
  if (clock) {
    const hasHours = clock[3] != null
    const hours = hasHours ? Number(clock[1]) : 0
    const minutes = hasHours ? Number(clock[2]) : Number(clock[1])
    const seconds = hasHours ? Number(clock[3]) : Number(clock[2])
    if (minutes >= 60 || seconds >= 60) return 0
    return hours * 3600 + minutes * 60 + seconds
  }
  const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*시간/)
  const minuteMatch = text.match(/(\d+(?:\.\d+)?)\s*분/)
  const secondMatch = text.match(/(\d+(?:\.\d+)?)\s*초/)
  if (!hourMatch && !minuteMatch && !secondMatch) return 0
  return Math.round(
    Number(hourMatch?.[1] ?? 0) * 3600 +
      Number(minuteMatch?.[1] ?? 0) * 60 +
      Number(secondMatch?.[1] ?? 0),
  )
}

/** 월간 누적 시간 → "22h 05m" (1시간 미만 "42m" · 0 또는 없음 "—") */
export function formatRecapTotalTime(totalSeconds: number): string {
  const total = Math.round(Number(totalSeconds) || 0)
  if (total <= 0) return '—'
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  return `${Math.max(1, Math.round(total / 60))}m`
}

/** 평균 페이스(초/km) → "5'00\"/km" (없으면 "—") */
export function formatRecapAvgPace(secPerKm: number | null | undefined): string {
  const value = Number(secPerKm)
  if (!Number.isFinite(value) || value <= 0) return '—'
  const rounded = Math.round(value)
  const minutes = Math.floor(rounded / 60)
  const seconds = rounded % 60
  return `${minutes}'${String(seconds).padStart(2, '0')}"/km`
}

/* ── 버전 · 옵션 정의 (모달 UI 와 렌더러가 함께 쓴다) ─────────────────────── */

export type RecapVersionDef = {
  id: MonthlyRecapVersionId
  name: string
  sub: string
  /** 배경 α=0 완전 투명 PNG 인지 */
  transparent: boolean
  allowTheme: boolean
  allowAccent: boolean
  /** 다운로드 파일명 접미사: onestep-recap-2026-12{suffix}.png */
  fileSuffix: string
}

export const RECAP_DEFAULT_VERSION: MonthlyRecapVersionId = 'classic'
export const RECAP_DEFAULT_THEME: MonthlyRecapTextThemeId = 'white'
export const RECAP_DEFAULT_ACCENT: MonthlyRecapAccentId = 'lime'

export const RECAP_VERSIONS: readonly RecapVersionDef[] = [
  {
    id: 'classic',
    name: '클래식 리캡',
    sub: '기본 다크 + 라임 한글 월간 리캡',
    transparent: false,
    allowTheme: false,
    allowAccent: false,
    fileSuffix: '',
  },
  {
    id: 'minimalEn',
    name: '미니멀 영문 다크',
    sub: '큰 제목·박스 없이 정돈된 영문 통계',
    transparent: false,
    allowTheme: false,
    allowAccent: true,
    fileSuffix: '-minimal',
  },
  {
    id: 'overlayVertical',
    name: '투명 오버레이 (세로형)',
    sub: '내 사진 한쪽에 툭 얹는 투명 PNG',
    transparent: true,
    allowTheme: true,
    allowAccent: true,
    fileSuffix: '-overlay',
  },
  {
    id: 'overlayBar',
    name: '투명 오버레이 (하단 1줄)',
    sub: '사진 아래 조용히 얹는 슬림 1줄 요약',
    transparent: true,
    allowTheme: true,
    allowAccent: true,
    fileSuffix: '-overlay-bar',
  },
]

export function recapVersionById(id: MonthlyRecapVersionId): RecapVersionDef {
  return RECAP_VERSIONS.find((v) => v.id === id) ?? RECAP_VERSIONS[0]
}

export const RECAP_TEXT_THEMES: readonly {
  id: MonthlyRecapTextThemeId
  name: string
  hint: string
}[] = [
  { id: 'white', name: '화이트', hint: '어두운 사진 위' },
  { id: 'black', name: '블랙', hint: '밝은 사진 위' },
]

export const RECAP_ACCENTS: readonly {
  id: MonthlyRecapAccentId
  name: string
  color: string
}[] = [
  { id: 'lime', name: '라임', color: '#A3E635' },
  { id: 'blue', name: '블루', color: '#2563EB' },
  { id: 'orange', name: '오렌지', color: '#F97316' },
]

export function recapAccentColor(id: MonthlyRecapAccentId): string {
  return RECAP_ACCENTS.find((a) => a.id === id)?.color ?? RECAP_ACCENTS[0].color
}

/** 버전별 다운로드 파일명: onestep-recap-2026-12.png / -minimal.png / -overlay.png / -overlay-bar.png */
export function recapVersionFileName(monthKey: string, version: MonthlyRecapVersionId): string {
  return `onestep-recap-${monthKey}${recapVersionById(version).fileSuffix}.png`
}

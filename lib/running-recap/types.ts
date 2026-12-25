/** 월간 리캡 카드 버전 — 1번 클래식(기존 그대로) + 추가 버전 3종 */
export type MonthlyRecapVersionId = 'classic' | 'minimalEn' | 'overlayVertical' | 'overlayBar'

/** 투명 오버레이 버전의 글자 색 (미리보기 체크무늬 배경도 이 값을 따라간다 · PNG 는 항상 투명) */
export type MonthlyRecapTextThemeId = 'white' | 'black'

/** 포인트 컬러 */
export type MonthlyRecapAccentId = 'lime' | 'blue' | 'orange'

export type MonthlyRecapRenderOptions = {
  version: MonthlyRecapVersionId
  theme: MonthlyRecapTextThemeId
  accent: MonthlyRecapAccentId
}

export type MonthlyRunningRecap = {
  memberId: string
  memberName: string
  monthKey: string
  monthLabel: string
  totalKm: number
  previousKm: number
  deltaKm: number
  runCount: number
  longestKm: number
  /** 이번 달 기록의 누적 시간(초) — MINIMAL/OVERLAY 버전의 TIME */
  totalSeconds: number
  /** 누적 시간 ÷ 시간이 기록된 거리 (초/km) — 없으면 null */
  avgPaceSecPerKm: number | null
  rank: number | null
  rankedCount: number
  topPercent: number | null
  badgeTitle: string | null
  badgeSubtitle: string | null
  shoeName: string | null
  tableReady: boolean
}

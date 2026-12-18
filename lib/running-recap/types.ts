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
  rank: number | null
  rankedCount: number
  topPercent: number | null
  badgeTitle: string | null
  badgeSubtitle: string | null
  shoeName: string | null
  tableReady: boolean
}

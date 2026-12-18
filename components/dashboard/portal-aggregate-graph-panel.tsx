'use client'

import { useMemo, type ReactNode } from 'react'
import { MemberRankingCharts, type GraphChartTab } from '@/components/dashboard/member-ranking-charts'
import { buildLeagueAggregateRankComparisonChart } from '@/lib/running-league/league-rank-comparison'
import { buildLeagueMileageComparisonChart } from '@/lib/running-league/league-mileage-comparison'
import { buildLeagueAttendanceComparisonChart } from '@/lib/running-league/league-attendance-comparison'
import { buildLeaguePbRecordComparisonChart } from '@/lib/running-league/league-pb-record-comparison'
import { filterPortalPbTrendRecords } from '@/lib/running-league/ranking-hub'
import type { PbLeaderboardDistance } from '@/lib/running-league/pb-leaderboard'
import { filterParticipantsByGender, type RankingGenderFilter } from '@/lib/running-league/ranking-gender'
import type { MemberRunningLeagueRankingBundle } from '@/lib/actions/running-league'
import type { RankingView } from '@/lib/running-league/ranking-view'
import {
  filterMileageLogsForPeriod,
  type RankingPeriod,
} from '@/lib/running-league/ranking-period'
import { MEMBER_PORTAL_CARD_CLASS } from '@/lib/running-league/member-portal-layout'
import { cn } from '@/lib/utils'

interface PortalAggregateGraphPanelProps {
  rankingView: RankingView
  genderFilter: RankingGenderFilter
  pbDistance: PbLeaderboardDistance
  rankingBundle: MemberRunningLeagueRankingBundle | null
  rankingPeriod: Pick<RankingPeriod, 'start' | 'end'>
  graphChartTab: GraphChartTab
  onGraphChartTabChange: (tab: GraphChartTab) => void
  beatRivalMemberId?: string | null
  mobileFilterSlot?: ReactNode
  className?: string
}

export function PortalAggregateGraphPanel({
  rankingView,
  genderFilter,
  pbDistance,
  rankingBundle,
  rankingPeriod,
  graphChartTab,
  onGraphChartTabChange,
  beatRivalMemberId = null,
  mobileFilterSlot = null,
  className,
}: PortalAggregateGraphPanelProps) {
  const filteredParticipants = useMemo(() => {
    if (!rankingBundle) return []
    return filterParticipantsByGender(rankingBundle.participants, genderFilter)
  }, [genderFilter, rankingBundle])

  const portalPbRecords = useMemo(
    () => (rankingBundle ? filterPortalPbTrendRecords(rankingBundle.pbRecords) : []),
    [rankingBundle],
  )

  const pbRankComparisonChart = useMemo(() => {
    if (!rankingBundle) return null
    return buildLeagueAggregateRankComparisonChart({
      distance: pbDistance,
      participants: filteredParticipants,
      records: portalPbRecords,
    })
  }, [filteredParticipants, pbDistance, portalPbRecords, rankingBundle])

  const periodMileageLogs = useMemo(() => {
    if (!rankingBundle) return []
    return filterMileageLogsForPeriod(rankingBundle.mileageLogs, rankingPeriod)
  }, [rankingBundle, rankingPeriod])

  const mileageComparisonChart = useMemo(() => {
    if (!rankingBundle) return null
    return buildLeagueMileageComparisonChart({
      participants: filteredParticipants,
      logs: periodMileageLogs,
    })
  }, [filteredParticipants, periodMileageLogs, rankingBundle])

  const beatRivalMileageComparisonChart = useMemo(() => {
    if (!rankingBundle || !beatRivalMemberId) return null
    return buildLeagueMileageComparisonChart({
      participants: filteredParticipants,
      logs: periodMileageLogs,
      beatRivalMemberId,
    })
  }, [beatRivalMemberId, filteredParticipants, periodMileageLogs, rankingBundle])

  const attendanceComparisonChart = useMemo(() => {
    if (!rankingBundle) return null
    return buildLeagueAttendanceComparisonChart({
      participants: filteredParticipants,
      logs: rankingBundle.mileageLogs,
      period: rankingPeriod,
    })
  }, [filteredParticipants, rankingBundle, rankingPeriod])

  const pbRecordComparisonChart = useMemo(() => {
    if (!rankingBundle) return null
    return buildLeaguePbRecordComparisonChart({
      distance: pbDistance,
      participants: filteredParticipants,
      records: portalPbRecords,
    })
  }, [filteredParticipants, pbDistance, portalPbRecords, rankingBundle])

  return (
    <div className={cn(MEMBER_PORTAL_CARD_CLASS, className)}>
      {mobileFilterSlot}
      <div className="space-y-2 p-2.5">
        <p className="text-center text-[11px] text-zinc-500">
          전체 회원 그래프 · 랭킹에서 내 이름을 누르면 개인 그래프로 전환됩니다
        </p>
        <MemberRankingCharts
          key={`aggregate-${rankingView}-${pbDistance}-${genderFilter}`}
          points={[]}
          mileagePoints={[]}
          mileageRankPoints={[]}
          comparisonChart={pbRankComparisonChart}
          mileageComparisonChart={mileageComparisonChart}
          beatRivalMileageComparisonChart={beatRivalMileageComparisonChart}
          attendanceComparisonChart={attendanceComparisonChart}
          pbRecordComparisonChart={pbRecordComparisonChart}
          mode={rankingView}
          aggregateMode
          compact
          activeTab={graphChartTab}
          onActiveTabChange={onGraphChartTabChange}
          beatRivalMemberId={beatRivalMemberId}
        />
      </div>
    </div>
  )
}

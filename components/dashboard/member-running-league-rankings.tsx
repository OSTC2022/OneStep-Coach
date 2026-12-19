'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Crown, Search } from 'lucide-react'
import { MemberMileageLogDialog } from '@/components/dashboard/member-mileage-log-dialog'
import { GarminHeaderButton } from '@/components/dashboard/garmin-connect-button'
import { StravaHeaderButton } from '@/components/dashboard/strava-connect-button'
import { TeamBattlePanel } from '@/components/dashboard/team-battle-panel'
import { FeaturedRunningBadgeMark, FeaturedRunningBadgeProvider } from '@/components/dashboard/featured-running-badge'
import { MemberLeagueMomentumStrip } from '@/components/dashboard/member-league-momentum-strip'
import { MemberRunningLeagueRankingsSkeleton } from '@/components/dashboard/member-running-league-rankings-skeleton'
import { MemberRunningPbDialog } from '@/components/dashboard/member-running-pb-panel'
import { PbHallOfFameWidget } from '@/components/dashboard/pb-hall-of-fame-widget'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  formatMileageKmDisplay,
  type MileageDistanceLeaderboard,
  type MileageDistanceRankRow,
} from '@/lib/running-league/mileage-leaderboard'
import { formatRankingMemberName } from '@/lib/running-league/mask-member-name'
import {
  getMileageGapLabelForRow,
  getPbGapLabelForRow,
} from '@/lib/running-league/competition-snapshot'
import {
  buildLeagueMomentumSnapshot,
  type LeagueMomentumMember,
} from '@/lib/running-league/league-momentum'
import { buildMemberLeagueStatusSnapshot, type MemberLeagueStatusSnapshot } from '@/lib/running-league/league-status-summary'
import { formatScoreDisplay, type RunningLeagueRankRow } from '@/lib/running-league/scoring'
import { MemberRankingDetailPanel } from '@/components/dashboard/member-ranking-detail-panel'
import { PortalAggregateGraphPanel } from '@/components/dashboard/portal-aggregate-graph-panel'
import {
  graphChartTabForRankingView,
  graphRankingViewForChartTab,
  type GraphChartTab,
} from '@/components/dashboard/member-ranking-charts'
import {
  RANKING_ROW_CARD_CLASS,
  RankingMemberNameBlock,
  RankingRowCardBody,
} from '@/components/dashboard/ranking-member-name-block'
import { RankingSelfQuickActions } from '@/components/dashboard/ranking-self-quick-actions'
import { StaffMemberDayAttendanceDialog } from '@/components/dashboard/staff-member-day-attendance-dialog'
import {
  StaffMemberRecordsDialog,
  type StaffRecordsTab,
} from '@/components/dashboard/staff-member-records-dialog'
import { StaffRegisterPbDialog } from '@/components/dashboard/staff-register-pb-dialog'
import { getKstDateKey } from '@/lib/member-backup/kst-date'
import { RankMedalDisplay } from '@/components/dashboard/rank-medal'
import { MemberLeagueStatusCard } from '@/components/dashboard/member-league-status-card'
import { formatPbDistanceLabel, getPbDistanceAccentClass, getPbDistanceFilterDescription, PB_DISTANCE_LEGEND, PB_RANKING_DISTANCES } from '@/lib/running-league/pb-distance-labels'
import type { PbLeaderboardDistance } from '@/lib/running-league/pb-leaderboard'
import { resolveBeatRivalMileageGap, formatBeatRivalGapWithName } from '@/lib/running-league/beat-rival-gap'
import { buildFilteredPortalRankings } from '@/lib/running-league/ranking-hub'
import {
  filterMileageLogsForPeriod,
  resolveEffectiveRankingPeriod,
  rankingPeriodFromMonthKey,
} from '@/lib/running-league/ranking-period'
import {
  RankingPeriodCaptionMobile,
  RankingPeriodHeader,
} from '@/components/dashboard/ranking-period-header'
import {
  resolveMemberMileageRankChangeDelta,
  resolveMemberPbRankChangeDelta,
  type RankChangeDelta,
} from '@/lib/running-league/rank-change-display'
import {
  RANKING_GENDER_FILTERS,
  countUnclassifiedParticipants,
  filterParticipantsByGender,
  getGenderFilterDescription,
  GENDER_FILTER_UNAVAILABLE_MESSAGE,
  GENDER_UNCLASSIFIED_HINT,
  formatRankingFullViewButtonLabel,
  getGenderFilterScopeLabel,
  isGenderFilterUnavailable,
  type RankingGenderFilter,
} from '@/lib/running-league/ranking-gender'
import {
  getRankingViewDescription,
  RANKING_VIEW_OPTIONS,
  type RankingView,
} from '@/lib/running-league/ranking-view'
import {
  RANKING_EMPTY_ATTENDANCE,
  RANKING_EMPTY_MILEAGE,
  RANKING_EMPTY_PB,
  RANKING_LOAD_ERROR_MESSAGE,
} from '@/lib/running-league/ranking-empty-states'
import type { MemberRunningLeagueRankingBundle } from '@/lib/actions/running-league'
import type { MemberRunningLeagueHome } from '@/lib/running-league/member-ranking-types'
import type {
  PbDistanceLeaderboard,
  PbDistanceRankRow,
} from '@/lib/running-league/pb-leaderboard'
import type {
  RunningLeagueDistanceEvent,
  RunningLeagueMileageLog,
  RunningLeagueParticipant,
  RunningLeagueRecord,
} from '@/lib/types'
import { cn } from '@/lib/utils'
import {
  resolveContainerAlignClass,
  resolvePortalTextPresentation,
  type AdultRunningPortalHeaderStyle,
  type PortalTextStyleConfig,
} from '@/lib/running-league/adult-running-portal-styles'
import {
  DEFAULT_ADULT_RUNNING_PORTAL_LEAGUE_LABEL,
  DEFAULT_ADULT_RUNNING_PORTAL_TITLE,
} from '@/lib/running-league/adult-running-portal-defaults'
import {
  MEMBER_PORTAL_CARD_CLASS,
  MEMBER_PORTAL_SHELL_CLASS,
} from '@/lib/running-league/member-portal-layout'
import { RANKING_TOP_DISPLAY_COUNT } from '@/lib/running-league/ranking-portal-guards'
import {
  buildRankingStatusByMemberId,
  type RankingStatusDisplay,
} from '@/lib/running-league/ranking-status-message'
import {
  ATTENDANCE_KING_DAY_RULE_LABEL,
  buildAttendanceKingLeaderboard,
  type AttendanceKingRow,
} from '@/lib/running-league/attendance-king'
import { MemberPortalHeroShell, PortalBrandTitleLockup } from '@/components/dashboard/member-portal-hero-shell'
import { PortalHeaderEvent } from '@/components/dashboard/portal-header-event'
import { MemberPortalHeaderRoulette } from '@/components/dashboard/portal-header-roulette'

function filterRankedBySearch<R extends { memberId: string; memberName: string }>(
  ranked: R[],
  query: string,
  highlightMemberId?: string | null,
): R[] {
  const q = query.trim().toLowerCase()
  if (!q) return ranked
  return ranked.filter((row) => {
    const isMe = highlightMemberId != null && row.memberId === highlightMemberId
    const label = formatRankingMemberName(row.memberName, { isMe }).toLowerCase()
    return label.includes(q) || row.memberName.toLowerCase().includes(q)
  })
}
const EMPTY_PB_LEADERBOARD: PbDistanceLeaderboard = { ranked: [], unranked: [] }
const FULL_VIEW_PAGE_SIZE = 25
const TOP_DISPLAY_COUNT = RANKING_TOP_DISPLAY_COUNT
const PORTAL_PB_DISTANCES = PB_RANKING_DISTANCES.filter((distance) => distance !== '5km')
const PORTAL_DEFAULT_PB_DISTANCE: PbLeaderboardDistance = '10km'

function usesPbLeaderboard(view: RankingView) {
  return view === 'pb'
}

function usesMileageLeaderboard(view: RankingView) {
  return view === 'mileage' || view === 'beat_rival'
}

function usesAttendanceLeaderboard(view: RankingView) {
  return view === 'attendance'
}

function RankChangeBadge({ delta }: { delta: RankChangeDelta | null }) {
  if (!delta) {
    return <span className="w-7 shrink-0" aria-hidden />
  }
  if (delta.kind === 'frozen') {
    return (
      <span className="w-7 shrink-0 text-center text-[11px] font-semibold text-white">-</span>
    )
  }
  if (delta.kind === 'up') {
    return (
      <span className="w-7 shrink-0 text-center text-[11px] font-bold tabular-nums text-sky-400">
        ↑{delta.steps}
      </span>
    )
  }
  return (
    <span className="w-7 shrink-0 text-center text-[11px] font-bold tabular-nums text-red-400">
      ↓{delta.steps}
    </span>
  )
}

function resolveRankChangeDeltaForView(input: {
  memberId: string
  rankingView: RankingView
  pbDistance: PbLeaderboardDistance
  participants: ReadonlyArray<RunningLeagueParticipant>
  pbRecords: ReadonlyArray<RunningLeagueRecord>
  mileageLogs: ReadonlyArray<RunningLeagueMileageLog>
}): RankChangeDelta | null {
  if (input.rankingView === 'attendance') return null
  if (input.rankingView === 'pb') {
    return resolveMemberPbRankChangeDelta(
      input.memberId,
      input.pbDistance,
      input.participants,
      input.pbRecords,
    )
  }
  return resolveMemberMileageRankChangeDelta(
    input.memberId,
    input.participants,
    input.mileageLogs,
  )
}

function RankingViewTabs({
  value,
  onChange,
  className,
  compact = false,
}: {
  value: RankingView
  onChange: (value: RankingView) => void
  className?: string
  compact?: boolean
}) {
  return (
    <div className={cn('min-w-0', compact ? 'space-y-0' : 'space-y-2', className)}>
      <div className={cn(compact ? 'grid grid-cols-4 gap-1.5' : 'flex flex-wrap gap-2')}>
        {RANKING_VIEW_OPTIONS.map((item) => (
          <RankingFilterChip
            key={item.value}
            active={value === item.value}
            onClick={() => onChange(item.value)}
            compact={compact}
            className={compact ? 'w-full justify-center' : undefined}
          >
            {item.label}
          </RankingFilterChip>
        ))}
      </div>
      {!compact ? (
        <p className="text-xs text-zinc-500">{getRankingViewDescription(value)}</p>
      ) : null}
    </div>
  )
}

function GenderFilterTabs({
  value,
  onChange,
  className,
  compact = false,
}: {
  value: RankingGenderFilter
  onChange: (value: RankingGenderFilter) => void
  className?: string
  compact?: boolean
}) {
  return (
    <div className={cn('min-w-0', compact ? 'space-y-0' : 'space-y-2', className)}>
      <div className={cn(compact ? 'flex gap-1' : 'flex flex-wrap gap-2')}>
        {RANKING_GENDER_FILTERS.map((item) => (
          <RankingFilterChip
            key={item.value}
            active={value === item.value}
            onClick={() => onChange(item.value)}
            compact={compact}
            className={compact ? 'flex-1 justify-center px-2' : undefined}
          >
            {item.label}
          </RankingFilterChip>
        ))}
      </div>
      {!compact ? (
        <p className="text-xs text-zinc-500">{getGenderFilterDescription(value)}</p>
      ) : null}
    </div>
  )
}

function PbDistanceTabs({
  value,
  onChange,
  className,
  compact = false,
}: {
  value: PbLeaderboardDistance
  onChange: (value: PbLeaderboardDistance) => void
  className?: string
  compact?: boolean
}) {
  return (
    <div className={cn('min-w-0', compact ? 'space-y-0' : 'space-y-2', className)}>
      <div
        className={cn(
          compact
            ? 'flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
            : 'flex flex-wrap gap-2',
        )}
      >
        {PB_RANKING_DISTANCES.map((distance) => (
          <RankingFilterChip
            key={distance}
            active={value === distance}
            onClick={() => onChange(distance)}
            compact={compact}
            className={cn(
              compact ? 'shrink-0 text-xs' : 'text-xs sm:text-sm',
              getPbDistanceAccentClass(distance),
            )}
          >
            {formatPbDistanceLabel(distance)}
          </RankingFilterChip>
        ))}
      </div>
      {!compact ? (
        <>
          <p className="text-xs text-zinc-500">{getPbDistanceFilterDescription(value)}</p>
          <p className="text-[11px] text-zinc-600">{PB_DISTANCE_LEGEND}</p>
        </>
      ) : null}
    </div>
  )
}

function RankingFiltersPanel({
  rankingView,
  onRankingViewChange,
  genderFilter,
  onGenderFilterChange,
  pbDistance,
  onPbDistanceChange,
  genderFilterBlocked,
  unclassifiedCount,
  rankingPeriodLabel,
  compact = false,
}: {
  rankingView: RankingView
  onRankingViewChange: (value: RankingView) => void
  genderFilter: RankingGenderFilter
  onGenderFilterChange: (value: RankingGenderFilter) => void
  pbDistance: PbLeaderboardDistance
  onPbDistanceChange: (value: PbLeaderboardDistance) => void
  genderFilterBlocked: boolean
  unclassifiedCount: number
  rankingPeriodLabel?: string
  compact?: boolean
}) {
  return (
    <div className={cn(compact ? 'space-y-1.5' : 'space-y-4')}>
      <RankingViewTabs
        value={rankingView}
        onChange={onRankingViewChange}
        compact={compact}
      />
      <div className={cn(compact ? 'space-y-1.5' : 'space-y-4')}>
        <GenderFilterTabs
          value={genderFilter}
          onChange={onGenderFilterChange}
          compact={compact}
        />
        {rankingView === 'pb' ? (
          <PbDistanceTabs
            value={pbDistance}
            onChange={onPbDistanceChange}
            compact={compact}
          />
        ) : compact && rankingPeriodLabel && rankingView !== 'pb' ? (
          <p className="text-[10px] text-zinc-500">
            {rankingPeriodLabel} · 관리자 초기화 전까지 누적
          </p>
        ) : null}
      </div>
      {rankingView === 'mileage' || rankingView === 'beat_rival' ? (
        !compact ? <RankingPeriodBanner periodLabel={rankingPeriodLabel} /> : null
      ) : null}
      <GenderFilterNotice
        genderFilter={genderFilter}
        genderFilterBlocked={genderFilterBlocked}
        unclassifiedCount={unclassifiedCount}
        compact={compact}
      />
    </div>
  )
}

function InlineRankingFilterStrip({
  rankingView,
  onRankingViewChange,
  genderFilter,
  onGenderFilterChange,
  pbDistance,
  onPbDistanceChange,
  genderFilterBlocked,
  onGraphChartTabChange,
  pbDistances = PORTAL_PB_DISTANCES,
  className,
  bordered = true,
  showRecordActions = false,
  onAddMileage,
  onAddPb,
}: {
  rankingView: RankingView
  onRankingViewChange: (value: RankingView) => void
  genderFilter: RankingGenderFilter
  onGenderFilterChange: (value: RankingGenderFilter) => void
  pbDistance: PbLeaderboardDistance
  onPbDistanceChange: (value: PbLeaderboardDistance) => void
  genderFilterBlocked: boolean
  onGraphChartTabChange?: (tab: GraphChartTab) => void
  pbDistances?: readonly PbLeaderboardDistance[]
  className?: string
  bordered?: boolean
  showRecordActions?: boolean
  onAddMileage?: () => void
  onAddPb?: () => void
}) {
  const viewLabels: Record<RankingView, string> = {
    mileage: '마일리지',
    pb: 'PB',
    beat_rival: '이겨라',
    attendance: '출석왕',
  }

  return (
    <div className={cn(bordered && 'border-b border-lime-500/10', className)}>
      <div className="flex min-w-0 items-center gap-2 px-2.5 py-1.5 sm:px-3">
        <div
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pr-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="toolbar"
          aria-label="랭킹 필터"
        >
        <div className="grid w-[16.5rem] shrink-0 grid-cols-4 gap-0.5 rounded-md border border-lime-500/20 bg-black/40 p-0.5">
          {RANKING_VIEW_OPTIONS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                onGraphChartTabChange?.(graphChartTabForRankingView(item.value))
                if (item.value === rankingView) {
                  if (item.value === 'pb' && pbDistance !== PORTAL_DEFAULT_PB_DISTANCE) {
                    onPbDistanceChange(PORTAL_DEFAULT_PB_DISTANCE)
                  }
                  return
                }
                onRankingViewChange(item.value)
                if (item.value === 'pb') {
                  onPbDistanceChange(PORTAL_DEFAULT_PB_DISTANCE)
                }
              }}
              className={cn(
                'min-w-0 rounded px-1 py-1.5 text-center text-[10px] font-medium leading-none transition-colors',
                rankingView === item.value
                  ? 'bg-lime-500/25 text-lime-100'
                  : 'text-zinc-500 hover:text-zinc-300',
              )}
            >
              {viewLabels[item.value]}
            </button>
          ))}
        </div>

        <span className="shrink-0 text-[10px] text-zinc-700" aria-hidden>
          |
        </span>

        {RANKING_GENDER_FILTERS.map((item) => (
          <RankingFilterChip
            key={item.value}
            active={genderFilter === item.value}
            onClick={() => onGenderFilterChange(item.value)}
            inline
          >
            {item.label}
          </RankingFilterChip>
        ))}

        {rankingView === 'pb' ? (
          <>
            <span className="shrink-0 text-[10px] text-zinc-700" aria-hidden>
              |
            </span>
            {pbDistances.map((distance) => (
              <RankingFilterChip
                key={distance}
                active={pbDistance === distance}
                onClick={() => onPbDistanceChange(distance)}
                inline
                className={getPbDistanceAccentClass(distance)}
              >
                {formatPbDistanceLabel(distance)}
              </RankingFilterChip>
            ))}
          </>
        ) : null}
        </div>

        {showRecordActions && onAddMileage && onAddPb ? (
          <>
            <span className="hidden shrink-0 text-[10px] text-zinc-700 sm:inline" aria-hidden>
              |
            </span>
            <PortalGraphCompactActions
              onAddMileage={onAddMileage}
              onAddPb={onAddPb}
            />
          </>
        ) : null}
      </div>
    </div>
  )
}

function PortalGraphCompactActions({
  onAddMileage,
  onAddPb,
}: {
  onAddMileage: () => void
  onAddPb: () => void
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        size="sm"
        className="h-7 gap-0.5 bg-lime-500 px-2 text-[10px] font-semibold text-black shadow-[0_0_10px_rgba(163,230,53,0.18)] hover:bg-lime-400 sm:h-8 sm:px-2.5 sm:text-[11px]"
        onClick={onAddMileage}
        aria-label="러닝 기록 추가"
      >
        <span className="whitespace-nowrap">기록 추가</span>
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-7 shrink-0 border-lime-500/30 bg-black/40 px-1.5 text-[9px] font-medium text-lime-200 hover:bg-lime-500/10 sm:h-8 sm:px-2 sm:text-[10px]"
        onClick={onAddPb}
        aria-label="PB 등록"
      >
        <span className="whitespace-nowrap">PB 등록</span>
      </Button>
    </div>
  )
}

function MobileGraphFilterStrip({
  rankingView,
  onRankingViewChange,
  genderFilter,
  onGenderFilterChange,
  pbDistance,
  onPbDistanceChange,
  genderFilterBlocked,
  onGraphChartTabChange,
  showRecordActions = false,
  onAddMileage,
  onAddPb,
}: {
  rankingView: RankingView
  onRankingViewChange: (value: RankingView) => void
  genderFilter: RankingGenderFilter
  onGenderFilterChange: (value: RankingGenderFilter) => void
  pbDistance: PbLeaderboardDistance
  onPbDistanceChange: (value: PbLeaderboardDistance) => void
  genderFilterBlocked: boolean
  onGraphChartTabChange: (tab: GraphChartTab) => void
  showRecordActions?: boolean
  onAddMileage?: () => void
  onAddPb?: () => void
}) {
  return (
    <InlineRankingFilterStrip
      rankingView={rankingView}
      onRankingViewChange={onRankingViewChange}
      genderFilter={genderFilter}
      onGenderFilterChange={onGenderFilterChange}
      pbDistance={pbDistance}
      onPbDistanceChange={onPbDistanceChange}
      genderFilterBlocked={genderFilterBlocked}
      onGraphChartTabChange={onGraphChartTabChange}
      showRecordActions={showRecordActions}
      onAddMileage={onAddMileage}
      onAddPb={onAddPb}
    />
  )
}

function GenderFilterNotice({
  genderFilter,
  genderFilterBlocked,
  unclassifiedCount,
  compact = false,
}: {
  genderFilter: RankingGenderFilter
  genderFilterBlocked: boolean
  unclassifiedCount: number
  compact?: boolean
}) {
  if (genderFilterBlocked) {
    if (compact) {
      return <p className="text-[10px] leading-snug text-amber-200">{GENDER_FILTER_UNAVAILABLE_MESSAGE}</p>
    }
    return (
      <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-100">
        {GENDER_FILTER_UNAVAILABLE_MESSAGE}
      </div>
    )
  }

  if (genderFilter !== 'all' && unclassifiedCount > 0) {
    if (compact) {
      return (
        <p className="text-[10px] text-zinc-500">성별 미등록 {unclassifiedCount}명</p>
      )
    }
    return (
      <div className="rounded-lg border border-zinc-700/80 bg-black/20 px-3 py-2.5 text-xs leading-relaxed text-zinc-400">
        {GENDER_UNCLASSIFIED_HINT}
        <span className="mt-1 block tabular-nums text-zinc-500">미등록 {unclassifiedCount}명</span>
      </div>
    )
  }

  return null
}

const rankingCardClass =
  'min-w-0 gap-0 overflow-hidden rounded-xl border border-lime-400/35 bg-zinc-950/90 py-0 shadow-[0_0_24px_rgba(163,230,53,0.04)]'
const rankingCardHeaderClass = 'border-b border-lime-500/20 bg-black/40 px-4 py-3.5 sm:px-5'
const rankingCardContentClass = 'min-w-0 px-4 py-4 sm:px-5 sm:py-4'

function RankingFilterChip({
  active,
  onClick,
  children,
  className,
  compact = false,
  inline = false,
  disabled = false,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  className?: string
  compact?: boolean
  inline?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'shrink-0 rounded-full border transition-colors',
        inline
          ? 'min-h-7 px-2 py-0.5 text-[10px] leading-none'
          : compact
            ? 'min-h-8 px-2.5 py-1 text-xs'
            : 'min-h-9 px-3.5 py-1.5 text-sm',
        active
          ? 'border-lime-400/55 bg-lime-500/15 font-medium text-lime-100 shadow-[0_0_14px_rgba(163,230,53,0.1)]'
          : 'border-lime-500/20 bg-black/50 text-zinc-400 hover:border-lime-500/35 hover:text-zinc-200',
        disabled && 'pointer-events-none opacity-40',
        className,
      )}
    >
      {children}
    </button>
  )
}

function topRankRowAccent(rank: number) {
  if (rank === 1) {
    return 'border-amber-200/70 bg-gradient-to-r from-amber-200/30 via-amber-400/14 to-zinc-950 text-amber-50 shadow-[inset_0_1px_0_rgba(255,244,200,0.55)]'
  }
  if (rank === 2) return 'border-zinc-300/25 bg-zinc-400/[0.07]'
  if (rank === 3) return 'border-orange-300/25 bg-orange-500/[0.07]'
  return ''
}

function PortalFirstPlaceFrame({ children }: { children: ReactNode }) {
  return (
    <div className="relative z-[1] isolate overflow-hidden rounded-xl border border-amber-200/55 bg-[linear-gradient(180deg,rgba(255,220,120,0.28),rgba(48,32,8,0.72)_46%,rgba(9,9,11,0.98))] p-1.5 shadow-[inset_0_1px_0_rgba(255,236,180,0.35)]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-7 bg-[radial-gradient(ellipse_at_top,rgba(255,236,170,0.4),transparent_72%)]"
      />
      <div className="relative mb-1 flex items-center justify-center pt-0.5">
        <Crown className="h-4 w-4 text-amber-300" aria-label="1위" />
      </div>
      {children}
    </div>
  )
}

interface MemberRunningLeagueRankingsProps {
  pb5kLeaderboard: PbDistanceLeaderboard
  pb10kLeaderboard: PbDistanceLeaderboard
  pbHalfLeaderboard?: PbDistanceLeaderboard
  pbFullLeaderboard?: PbDistanceLeaderboard
  mileageLeaderboard: MileageDistanceLeaderboard
  scoreLeaderboard?: RunningLeagueRankRow[]
  rankingBundle?: MemberRunningLeagueRankingBundle | null
  participant?: RunningLeagueParticipant | null
  pbRecords?: RunningLeagueRecord[]
  mileageLogs?: RunningLeagueMileageLog[]
  tableReady?: boolean
  readOnly?: boolean
  loading?: boolean
  rankingsError?: string | null
  highlightMemberId?: string | null
  runningLeagueDetailHref?: string
  className?: string
  brandHeaderAction?: ReactNode
  brandHeaderBelow?: ReactNode
  showBrandHeader?: boolean
  showPortalShell?: boolean
  beatRivalMemberId?: string | null
  portalLeagueLabel?: string
  portalTitle?: string
  portalRankingReferenceDate?: string | null
  portalRankingCycleStartDate?: string | null
  portalRankingCaption?: string | null
  portalHeaderStyle?: AdultRunningPortalHeaderStyle
  portalRankingCaptionStyle?: PortalTextStyleConfig
  /** 관리자·강사 — 회원 그래프 날짜 클릭으로 출석 수정 */
  canStaffManageAttendance?: boolean
  /** 관리자 — 이겨라 팀전 회차·코치편 설정 */
  canManageTeamBattle?: boolean
  /** 이겨라 팀전 탭으로 분리했을 때 랭킹 카드 안의 패널을 숨김 */
  hideTeamBattle?: boolean
}

type MemberRankSummary =
  | { kind: 'ranked'; rank: number; inTopDisplay: boolean }
  | { kind: 'unranked' }
  | null

type RankedRow = PbDistanceRankRow | MileageDistanceRankRow | RunningLeagueRankRow

function RankingPeriodBanner({ periodLabel }: { periodLabel?: string }) {
  return (
    <div className="rounded-lg border border-lime-500/15 bg-lime-500/5 px-3 py-2 text-xs leading-relaxed text-zinc-400">
      <span className="font-medium text-lime-200/90">{periodLabel ?? '현재 기간'}</span>
      {' · '}
      마일리지·출석은 월말에 자동 초기화되지 않습니다. 관리자가 초기화할 때 새 기간이 시작됩니다.
    </div>
  )
}

function SelfGapHint({ label }: { label: string | null }) {
  if (!label || label === '1위') return null
  return <p className="mt-0.5 truncate text-[11px] text-lime-300/80">{label}</p>
}

function getLeaderboardTotal(
  leaderboard: PbDistanceLeaderboard | MileageDistanceLeaderboard,
): number {
  return leaderboard.ranked.length + leaderboard.unranked.length
}

function getMyRankSummary<T extends { memberId: string; rank: number }>(
  leaderboard: { ranked: T[]; unranked: Array<{ memberId: string }> },
  memberId?: string | null,
): MemberRankSummary {
  if (!memberId) return null
  const myRow = leaderboard.ranked.find((row) => row.memberId === memberId)
  if (myRow) {
    return { kind: 'ranked', rank: myRow.rank, inTopDisplay: myRow.rank <= TOP_DISPLAY_COUNT }
  }
  if (leaderboard.unranked.some((row) => row.memberId === memberId)) {
    return { kind: 'unranked' }
  }
  return null
}

function buildDisplayRows<T extends RankedRow>(
  ranked: T[],
  highlightMemberId?: string | null,
  showAllRanks = false,
): T[] {
  if (showAllRanks) return ranked

  const topRows = ranked.slice(0, TOP_DISPLAY_COUNT)
  if (!highlightMemberId) return topRows

  const myRow = ranked.find((row) => row.memberId === highlightMemberId)
  if (!myRow) return topRows
  if (topRows.some((row) => row.memberId === highlightMemberId)) return topRows

  return [...topRows, myRow]
}

function MyRankSeparator() {
  return (
    <div
      className="flex items-center gap-2 py-1 text-[10px] font-medium uppercase tracking-wider text-lime-400/70"
      aria-hidden
    >
      <span className="h-px flex-1 bg-lime-500/20" />
      <span>내 순위</span>
      <span className="h-px flex-1 bg-lime-500/20" />
    </div>
  )
}

function RankingsLoadErrorState({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-5 text-center">
      <p className="text-sm font-medium text-amber-100">{RANKING_LOAD_ERROR_MESSAGE}</p>
      {onRetry ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-3 border-amber-500/30 text-amber-100 hover:bg-amber-500/10"
          onClick={onRetry}
        >
          다시 시도
        </Button>
      ) : null}
    </div>
  )
}

function RankingEmptyState({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <div className="rounded-lg border border-dashed border-lime-500/20 bg-black/20 px-4 py-5 text-center">
      <p className="text-sm font-medium text-zinc-200">{title}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{description}</p>
    </div>
  )
}

function RankingCardAction({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="mt-4 min-h-10 w-full border-lime-500/30 bg-lime-500/5 text-sm text-lime-100 hover:bg-lime-500/10 hover:text-lime-50"
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </Button>
  )
}

function MemberPortalBrandHeader({
  action,
  roulette,
  runningLeagueHome,
  rankingReferenceDate,
  rankingCycleStartDate,
  beatRivalMemberId,
  leagueLabel = DEFAULT_ADULT_RUNNING_PORTAL_LEAGUE_LABEL,
  portalTitle = DEFAULT_ADULT_RUNNING_PORTAL_TITLE,
  headerStyle,
}: {
  action?: ReactNode
  roulette?: ReactNode
  runningLeagueHome?: MemberRunningLeagueHome | null
  rankingReferenceDate?: string | null
  rankingCycleStartDate?: string | null
  beatRivalMemberId?: string | null
  leagueLabel?: string
  portalTitle?: string
  headerStyle?: AdultRunningPortalHeaderStyle
}) {
  const leagueLabelPresentation = resolvePortalTextPresentation(headerStyle?.leagueLabel, {
    className:
      'text-[10px] font-semibold uppercase tracking-[0.34em] text-[#AAFF00] sm:text-[11px]',
  })
  const portalTitlePresentation = resolvePortalTextPresentation(headerStyle?.portalTitle, {
    className:
      'text-[1.65rem] font-black leading-none tracking-tight text-white sm:text-[2.1rem]',
  })
  const resolvedRoulette =
    roulette ??
    (runningLeagueHome ? (
      <MemberPortalHeaderRoulette
        runningLeagueHome={runningLeagueHome}
        rankingReferenceDate={rankingReferenceDate}
        rankingCycleStartDate={rankingCycleStartDate}
        beatRivalMemberId={beatRivalMemberId}
      />
    ) : null)

  return (
    <MemberPortalHeroShell idPrefix="adult-running-portal">
      <div
        className={cn(
          'flex items-start justify-between gap-3 overflow-visible',
          resolveContainerAlignClass(headerStyle?.containerAlign),
        )}
      >
        <div className="min-w-0 flex-1 space-y-2">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <p
                className={leagueLabelPresentation.className}
                style={leagueLabelPresentation.style}
              >
                {leagueLabel}
              </p>
              <span className="h-1 w-1 rounded-full bg-[#AAFF00]/80" />
              <p className="text-[10px] font-semibold tracking-[0.18em] text-[#AAFF00]/80 sm:text-[11px]">
                RUNNING LEAGUE
              </p>
            </div>
            <div className="mt-2">
              <PortalBrandTitleLockup
                title={portalTitle}
                className={cn(
                  portalTitlePresentation.className,
                  'mt-0',
                )}
                style={portalTitlePresentation.style}
              />
            </div>
          </div>
          {action}
        </div>

        <div className="flex shrink-0 items-start gap-2 self-start pt-0.5">
          <PortalHeaderEvent />
          {resolvedRoulette}
        </div>
      </div>
    </MemberPortalHeroShell>
  )
}

export { MemberPortalBrandHeader }

function RankingMemberQuickActionsSlot({
  selectedMemberId,
  highlightMemberId,
  statusByMemberId,
  memberNameById,
  selfActionsDisabled = false,
  canStaffManageAttendance = false,
  onAddMileage,
  onAddPb,
  onStaffManageRecords,
  onStaffAttendance,
}: {
  selectedMemberId?: string | null
  highlightMemberId?: string | null
  statusByMemberId: Map<string, RankingStatusDisplay>
  memberNameById: Map<string, string>
  selfActionsDisabled?: boolean
  canStaffManageAttendance?: boolean
  onAddMileage?: () => void
  onAddPb?: () => void
  onStaffManageRecords?: (
    memberId: string,
    memberName: string,
    options?: { tab?: StaffRecordsTab; create?: boolean },
  ) => void
  onStaffAttendance?: (memberId: string, memberName: string) => void
}) {
  if (!selectedMemberId) return null

  const isSelf =
    highlightMemberId != null && selectedMemberId === highlightMemberId
  const canShowSelf = isSelf && !selfActionsDisabled
  const canShowStaff = canStaffManageAttendance
  if (!canShowSelf && !canShowStaff) return null
  if (!isSelf && !canShowStaff) return null

  const memberName = memberNameById.get(selectedMemberId) ?? '회원'
  const status = statusByMemberId.get(selectedMemberId)
  // 회원 미리보기(readOnly)에서는 하이라이트 회원도 강사·관리자가 대신 등록
  const staffProxyMode = canShowStaff && (!isSelf || selfActionsDisabled)

  return (
    <RankingSelfQuickActions
      title={
        staffProxyMode
          ? `${memberName} 바로가기`
          : isSelf
            ? '내 바로가기'
            : `${memberName} 바로가기`
      }
      disabled={false}
      initialStatusMessage={status?.message ?? ''}
      initialStatusColor={status?.color ?? null}
      statusMemberId={staffProxyMode ? selectedMemberId : null}
      onAttendance={
        staffProxyMode && onStaffAttendance
          ? () => onStaffAttendance(selectedMemberId, memberName)
          : undefined
      }
      onAddMileage={
        staffProxyMode
          ? onStaffManageRecords
            ? () =>
                onStaffManageRecords(selectedMemberId, memberName, {
                  tab: 'mileage',
                  create: true,
                })
            : undefined
          : onAddMileage
      }
      onAddPb={
        staffProxyMode
          ? onStaffManageRecords
            ? () =>
                onStaffManageRecords(selectedMemberId, memberName, {
                  tab: 'pb',
                  create: true,
                })
            : undefined
          : onAddPb
      }
    />
  )
}

function RankingPreview({
  rankingView,
  pbDistance,
  activePbLeaderboard,
  activeMileageLeaderboard,
  attendanceLeaderboard,
  rankedCount,
  highlightMemberId,
  selectedMemberId,
  onMemberSelect,
  onOpenList,
  rankingsError,
  rankingBundle,
  genderFilter,
  leagueStatus,
  onRetry,
  beatRivalMemberId,
  rankingPeriod,
  rankingCaption,
  rankingCaptionStyle,
  selfActionsDisabled = false,
  canStaffManageAttendance = false,
  showGarminConnect = false,
  canManageTeamBattle = false,
  hideTeamBattle = false,
  onAddMileage,
  onAddPb,
  onStaffManageRecords,
  onStaffAttendance,
}: {
  rankingView: RankingView
  pbDistance: PbLeaderboardDistance
  activePbLeaderboard: PbDistanceLeaderboard
  activeMileageLeaderboard: MileageDistanceLeaderboard
  attendanceLeaderboard: AttendanceKingRow[]
  rankedCount: number
  highlightMemberId?: string | null
  selectedMemberId?: string | null
  onMemberSelect?: (memberId: string, memberName: string) => void
  onOpenList?: () => void
  rankingsError?: string | null
  rankingBundle?: MemberRunningLeagueRankingBundle | null
  genderFilter: RankingGenderFilter
  leagueStatus?: MemberLeagueStatusSnapshot | null
  onRetry?: () => void
  beatRivalMemberId?: string | null
  rankingPeriod: ReturnType<typeof rankingPeriodFromMonthKey>
  rankingCaption?: string | null
  rankingCaptionStyle?: PortalTextStyleConfig
  selfActionsDisabled?: boolean
  canStaffManageAttendance?: boolean
  showGarminConnect?: boolean
  canManageTeamBattle?: boolean
  hideTeamBattle?: boolean
  onAddMileage?: () => void
  onAddPb?: () => void
  onStaffManageRecords?: (
    memberId: string,
    memberName: string,
    options?: { tab?: StaffRecordsTab; create?: boolean },
  ) => void
  onStaffAttendance?: (memberId: string, memberName: string) => void
}) {
  const [beatTab, setBeatTab] = useState<'team' | 'personal'>(
    hideTeamBattle ? 'personal' : 'team',
  )
  const activeBeatTab = hideTeamBattle ? 'personal' : beatTab
  const allRows = usesAttendanceLeaderboard(rankingView)
    ? attendanceLeaderboard
    : usesPbLeaderboard(rankingView)
      ? activePbLeaderboard.ranked
      : activeMileageLeaderboard.ranked

  const firstRow = allRows[0] ?? null
  const restRows = allRows.slice(1)

  const myIndex = useMemo(() => {
    if (!highlightMemberId) return -1
    return allRows.findIndex((row) => row.memberId === highlightMemberId)
  }, [allRows, highlightMemberId])

  const canScrollRanks = restRows.length > 4
  const listRef = useRef<HTMLDivElement>(null)
  const restScrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = restScrollRef.current
    if (!node) return
    const frame = window.requestAnimationFrame(() => {
      if (!highlightMemberId || myIndex <= 0) {
        node.scrollTop = 0
        return
      }
      const row = node.querySelector<HTMLElement>(
        `[data-rank-member="${highlightMemberId}"]`,
      )
      if (!row) return
      const nextTop = row.offsetTop - (node.clientHeight - row.offsetHeight) / 2
      node.scrollTop = Math.max(0, nextTop)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [genderFilter, highlightMemberId, myIndex, pbDistance, rankingView])

  useEffect(() => {
    const node = listRef.current
    const scroller = restScrollRef.current
    if (!node || !scroller) return

    function wheelDelta(event: WheelEvent, viewport: number) {
      if (event.deltaMode === 1) return event.deltaY * 16
      if (event.deltaMode === 2) return event.deltaY * viewport
      return event.deltaY
    }

    function onWheel(event: WheelEvent) {
      if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) return
      if (event.target instanceof Node && scroller.contains(event.target)) return

      const delta = wheelDelta(event, scroller.clientHeight)
      if (Math.abs(delta) < 0.5) return
      const atTop = scroller.scrollTop <= 0
      const atBottom =
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1
      if ((delta < 0 && atTop) || (delta > 0 && atBottom)) return

      event.preventDefault()
      scroller.scrollTop += delta
    }

    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [canScrollRanks])

  const showBeatRivalLabel = rankingView === 'beat_rival'

  const beatRivalHeader = useMemo(() => {
    if (!beatRivalMemberId || !rankingBundle) return null
    const participant = rankingBundle.participants.find(
      (row) => row.member_id === beatRivalMemberId,
    )
    const rivalName = participant?.member?.name?.trim() ?? null
    if (!rivalName) return null

    const periodLogs = filterMileageLogsForPeriod(
      rankingBundle.mileageLogs,
      rankingPeriod,
    )
    const gap =
      highlightMemberId != null
        ? resolveBeatRivalMileageGap({
            myMemberId: highlightMemberId,
            beatRivalMemberId,
            mileageLeaderboard: activeMileageLeaderboard,
            monthlyLogs: periodLogs,
          })
        : null

    return { rivalName, gap, gapLabel: gap ? formatBeatRivalGapWithName(gap, rivalName) : null }
  }, [
    activeMileageLeaderboard,
    beatRivalMemberId,
    highlightMemberId,
    rankingBundle,
    rankingPeriod,
  ])

  const filteredParticipants = rankingBundle
    ? filterParticipantsByGender(rankingBundle.participants, genderFilter)
    : []

  const statusByMemberId = useMemo(
    () =>
      rankingBundle
        ? buildRankingStatusByMemberId(rankingBundle.participants)
        : new Map<string, RankingStatusDisplay>(),
    [rankingBundle],
  )

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of allRows) {
      map.set(row.memberId, row.memberName)
    }
    if (rankingBundle) {
      for (const participant of rankingBundle.participants) {
        const name = participant.member?.name?.trim()
        if (name) map.set(participant.member_id, name)
      }
    }
    return map
  }, [allRows, rankingBundle])

  function resolveRankChangeDelta(memberId: string): RankChangeDelta | null {
    if (!rankingBundle) return null
    return resolveRankChangeDeltaForView({
      memberId,
      rankingView,
      pbDistance,
      participants: filteredParticipants,
      pbRecords: rankingBundle.pbRecords,
      mileageLogs: rankingBundle.mileageLogs,
    })
  }

  function renderPreviewRow(
    row:
      | AttendanceKingRow
      | PbDistanceRankRow
      | MileageDistanceRankRow,
  ) {
    const isMe = highlightMemberId != null && row.memberId === highlightMemberId
    if (usesAttendanceLeaderboard(rankingView)) {
      return (
        <AttendanceRankingRow
          key={row.memberId}
          row={row as AttendanceKingRow}
          isMe={isMe}
          onMemberSelect={onMemberSelect}
          allowSelectAny={canStaffManageAttendance}
          isSelected={selectedMemberId === row.memberId}
          rankingStatus={statusByMemberId.get(row.memberId) ?? null}
        />
      )
    }
    return usesPbLeaderboard(rankingView) ? (
      <PbRankingRow
        key={(row as PbDistanceRankRow).participantId}
        row={row as PbDistanceRankRow}
        isMe={isMe}
        distanceLabel={formatPbDistanceLabel(pbDistance)}
        showDistanceLabel={false}
        rankChangeDelta={resolveRankChangeDelta(row.memberId)}
        onMemberSelect={onMemberSelect}
        allowSelectAny={canStaffManageAttendance}
        isSelected={selectedMemberId === row.memberId}
        beatRivalMemberId={beatRivalMemberId}
        showBeatRivalLabel={showBeatRivalLabel}
        rankingStatus={statusByMemberId.get(row.memberId) ?? null}
      />
    ) : (
      <MileageRankingRow
        key={(row as MileageDistanceRankRow).participantId}
        row={row as MileageDistanceRankRow}
        isMe={isMe}
        rankChangeDelta={resolveRankChangeDelta(row.memberId)}
        onMemberSelect={onMemberSelect}
        allowSelectAny={canStaffManageAttendance}
        isSelected={selectedMemberId === row.memberId}
        beatRivalMemberId={beatRivalMemberId}
        showBeatRivalLabel={showBeatRivalLabel}
        beatRivalGapLabel={
          isMe && showBeatRivalLabel ? beatRivalHeader?.gapLabel ?? null : null
        }
        beatRivalGapAccent={beatRivalHeader?.gap?.accentClass}
        rankingStatus={statusByMemberId.get(row.memberId) ?? null}
      />
    )
  }

  return (
    <div className={MEMBER_PORTAL_CARD_CLASS}>
      <div className="flex items-center justify-between gap-2 border-b border-lime-500/15 px-3 py-2">
        <RankingPeriodHeader
          period={rankingPeriod}
          caption={rankingCaption}
          captionStyle={rankingCaptionStyle}
          showPeriodLabel={
            !usesPbLeaderboard(rankingView) &&
            rankingView !== 'beat_rival' &&
            rankingView !== 'attendance'
          }
          distanceLabel={
            usesPbLeaderboard(rankingView) ? formatPbDistanceLabel(pbDistance) : null
          }
          distanceAccentClass={getPbDistanceAccentClass(pbDistance)}
          gapLabel={
            rankingView === 'attendance' ? ATTENDANCE_KING_DAY_RULE_LABEL : null
          }
          gapAccentClass={rankingView === 'attendance' ? 'text-sky-300' : undefined}
          beatRivalName={showBeatRivalLabel ? beatRivalHeader?.rivalName : null}
          beatRivalGap={showBeatRivalLabel ? beatRivalHeader?.gap : null}
          beatRivalGapLabel={showBeatRivalLabel ? beatRivalHeader?.gapLabel : null}
        />
        <div className="flex shrink-0 items-center gap-1.5">
          {showGarminConnect ? (
            <Suspense fallback={null}>
              <div className="flex shrink-0 items-center gap-1">
                <GarminHeaderButton className="h-7 px-2 text-[11px]" />
                <StravaHeaderButton className="h-7 px-2 text-[11px]" />
              </div>
            </Suspense>
          ) : null}
          {onOpenList && !rankingsError ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 shrink-0 border-lime-500/30 bg-lime-500/5 px-2.5 text-[11px] text-lime-100 hover:bg-lime-500/10"
              onClick={onOpenList}
            >
              전체 랭킹
            </Button>
          ) : null}
        </div>
      </div>
      <RankingPeriodCaptionMobile
        caption={rankingCaption}
        captionStyle={rankingCaptionStyle}
      />
      {rankingView === 'beat_rival' && !hideTeamBattle ? (
        <div className="grid grid-cols-2 gap-1 border-b border-lime-500/10 px-2.5 py-1.5">
          <button
            type="button"
            className={cn(
              'rounded-md px-2 py-1 text-[11px] font-medium',
              activeBeatTab === 'team' ? 'bg-lime-500/20 text-lime-100' : 'text-zinc-400',
            )}
            onClick={() => setBeatTab('team')}
          >
            이겨라 팀전
          </button>
          <button
            type="button"
            className={cn(
              'rounded-md px-2 py-1 text-[11px] font-medium',
              activeBeatTab === 'personal' ? 'bg-lime-500/20 text-lime-100' : 'text-zinc-400',
            )}
            onClick={() => setBeatTab('personal')}
          >
            개인 이겨라
          </button>
        </div>
      ) : null}
      {rankingView === 'beat_rival' && activeBeatTab === 'team' ? (
        <TeamBattlePanel
          highlightMemberId={highlightMemberId}
          canManage={canManageTeamBattle}
        />
      ) : (
      <div className="space-y-2.5 p-2.5">
        {rankingsError ? (
          <RankingsLoadErrorState onRetry={onRetry} />
        ) : allRows.length > 0 ? (
          <>
            <div
              ref={listRef}
              className="relative space-y-2.5"
              role="list"
              aria-label="랭킹 미리보기"
            >
              {firstRow ? (
                <div className="space-y-1.5" data-rank-member={firstRow.memberId}>
                  <PortalFirstPlaceFrame>{renderPreviewRow(firstRow)}</PortalFirstPlaceFrame>
                  {selectedMemberId === firstRow.memberId ? (
                    <RankingMemberQuickActionsSlot
                      selectedMemberId={selectedMemberId}
                      highlightMemberId={highlightMemberId}
                      statusByMemberId={statusByMemberId}
                      memberNameById={memberNameById}
                      selfActionsDisabled={selfActionsDisabled}
                      canStaffManageAttendance={canStaffManageAttendance}
                      onAddMileage={onAddMileage}
                      onAddPb={onAddPb}
                      onStaffManageRecords={onStaffManageRecords}
                      onStaffAttendance={onStaffAttendance}
                    />
                  ) : null}
                </div>
              ) : null}

              <div
                ref={restScrollRef}
                className={cn(
                  'space-y-2.5',
                  canScrollRanks &&
                    'relative max-h-[22rem] overflow-y-auto overscroll-y-auto touch-pan-y [scroll-behavior:auto] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
                )}
              >
                {restRows.map((row) => (
                  <div key={row.memberId} data-rank-member={row.memberId} className="space-y-1.5">
                    {renderPreviewRow(row)}
                    {selectedMemberId === row.memberId ? (
                      <RankingMemberQuickActionsSlot
                        selectedMemberId={selectedMemberId}
                        highlightMemberId={highlightMemberId}
                        statusByMemberId={statusByMemberId}
                        memberNameById={memberNameById}
                        selfActionsDisabled={selfActionsDisabled}
                        canStaffManageAttendance={canStaffManageAttendance}
                        onAddMileage={onAddMileage}
                        onAddPb={onAddPb}
                        onStaffManageRecords={onStaffManageRecords}
                        onStaffAttendance={onStaffAttendance}
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
            {canScrollRanks ? (
              <p className="text-center text-[10px] text-zinc-500">
                1위 고정 · 휠로 이어서 스크롤 / {allRows.length}명
              </p>
            ) : null}
            {leagueStatus?.isSoloRanked ? (
              <p className="text-center text-[11px] font-medium text-lime-200/90">현재 리그 1위입니다</p>
            ) : showBeatRivalLabel && beatRivalHeader?.gapLabel ? (
              <p
                className={cn(
                  'text-center text-[11px] font-semibold tabular-nums',
                  beatRivalHeader.gap?.accentClass,
                )}
              >
                {beatRivalHeader.gapLabel}
              </p>
            ) : leagueStatus && highlightMemberId ? (
              <p className="text-center text-[10px] text-zinc-400">
                {leagueStatus.rankHeadline}
                {leagueStatus.rankSubline ? ` · ${leagueStatus.rankSubline}` : ''}
              </p>
            ) : null}
          </>
        ) : (
          <RankingEmptyState
            title={
              usesAttendanceLeaderboard(rankingView)
                ? RANKING_EMPTY_ATTENDANCE.title
                : usesMileageLeaderboard(rankingView)
                  ? RANKING_EMPTY_MILEAGE.title
                  : RANKING_EMPTY_PB.title
            }
            description={
              usesAttendanceLeaderboard(rankingView)
                ? RANKING_EMPTY_ATTENDANCE.description
                : usesMileageLeaderboard(rankingView)
                  ? RANKING_EMPTY_MILEAGE.description
                  : RANKING_EMPTY_PB.description
            }
          />
        )}
      </div>
      )}
    </div>
  )
}

function MyRankFooter({
  label,
  summary,
  total,
  showSelfRow,
  gapHint,
}: {
  label: string
  summary: MemberRankSummary
  total: number
  showSelfRow: boolean
  gapHint?: string | null
}) {
  if (!summary || total <= 0) return null
  if (summary.kind === 'ranked' && (summary.inTopDisplay || showSelfRow)) return null

  const value =
    summary.kind === 'ranked' ? `${summary.rank}위 / ${total}명` : `기록 없음 / ${total}명`

  return (
    <div className="rounded-lg border border-lime-500/30 bg-lime-500/10 px-3 py-2.5 text-sm">
      <span className="font-medium text-lime-200">
        {label}{' '}
        <span className="tabular-nums text-lime-100">{value}</span>
      </span>
      <SelfGapHint label={gapHint ?? null} />
    </div>
  )
}

function resolveMemberCurrentRank(
  memberId: string,
  rankingView: RankingView,
  pbLeaderboard: PbDistanceLeaderboard,
  mileageLeaderboard: MileageDistanceLeaderboard,
  attendanceLeaderboard: AttendanceKingRow[] = [],
): number | null {
  if (usesAttendanceLeaderboard(rankingView)) {
    return attendanceLeaderboard.find((row) => row.memberId === memberId)?.rank ?? null
  }
  if (usesMileageLeaderboard(rankingView)) {
    return mileageLeaderboard.ranked.find((row) => row.memberId === memberId)?.rank ?? null
  }
  return pbLeaderboard.ranked.find((row) => row.memberId === memberId)?.rank ?? null
}

function rankingRowClass(isSelected: boolean, clickable = true) {
  if (isSelected) {
    return 'border-lime-400/55 bg-lime-500/14 ring-2 ring-lime-400/40 shadow-[0_0_16px_rgba(163,230,53,0.12)]'
  }
  if (!clickable) {
    return 'border-white/5 bg-black/20'
  }
  return 'border-white/5 bg-black/20 hover:bg-black/30 hover:ring-1 hover:ring-lime-500/15'
}

function rankingMemberNameClass(isSelected: boolean) {
  if (isSelected) return 'text-lime-50'
  return 'text-foreground'
}

function rankingValueClass(isSelected: boolean) {
  return isSelected ? 'text-lime-300' : 'text-lime-400/90'
}

function PbRankingRow({
  row,
  isMe,
  distanceLabel,
  rankChangeDelta = null,
  onMemberSelect,
  isSelected,
  allowSelectAny = false,
  scrollAnchor = false,
  showDistanceLabel = true,
  beatRivalMemberId,
  showBeatRivalLabel = false,
  rankingStatus = null,
}: {
  row: PbDistanceRankRow
  isMe: boolean
  distanceLabel: string
  rankChangeDelta?: RankChangeDelta | null
  onMemberSelect?: (memberId: string, memberName: string) => void
  isSelected?: boolean
  allowSelectAny?: boolean
  scrollAnchor?: boolean
  showDistanceLabel?: boolean
  beatRivalMemberId?: string | null
  showBeatRivalLabel?: boolean
  rankingStatus?: RankingStatusDisplay | null
}) {
  const isRowSelected = Boolean(isSelected)
  const canSelect = Boolean(onMemberSelect) && (isMe || allowSelectAny)

  return (
    <button
      type="button"
      id={scrollAnchor ? `rank-row-${row.memberId}` : undefined}
      aria-disabled={!canSelect}
      onClick={() => {
        if (!canSelect) return
        onMemberSelect?.(row.memberId, row.memberName)
      }}
      aria-pressed={canSelect ? isSelected : undefined}
      aria-current={isSelected ? 'true' : undefined}
      data-selected-member={isSelected ? 'true' : undefined}
      className={cn(
        RANKING_ROW_CARD_CLASS,
        rankingRowClass(isRowSelected, canSelect),
        !canSelect && 'cursor-default',
        !isRowSelected && topRankRowAccent(row.rank),
      )}
    >
      <RankingRowCardBody
        leading={
          <>
            <RankChangeBadge delta={rankChangeDelta} />
            <RankMedalDisplay rank={row.rank} />
          </>
        }
        name={
          <RankingMemberNameBlock
            memberName={row.memberName}
            beatRivalMemberId={beatRivalMemberId}
            rowMemberId={row.memberId}
            showBeatRivalLabel={showBeatRivalLabel}
            className={rankingMemberNameClass(isRowSelected)}
          />
        }
        trailing={
          <>
            {showDistanceLabel ? (
              <span className="shrink-0 text-xs text-zinc-500">{distanceLabel}</span>
            ) : null}
            <span
              className={cn(
                'text-right font-semibold tabular-nums',
                rankingValueClass(isRowSelected),
              )}
            >
              {row.timeText}
            </span>
            {isSelected ? (
              <ChevronRight className="h-4 w-4 shrink-0 text-lime-400" aria-hidden />
            ) : null}
          </>
        }
        statusMessage={rankingStatus?.message}
      />
    </button>
  )
}

function MileageRankingRow({
  row,
  isMe,
  rankChangeDelta = null,
  onMemberSelect,
  isSelected,
  allowSelectAny = false,
  scrollAnchor = false,
  beatRivalMemberId,
  showBeatRivalLabel = false,
  beatRivalGapLabel = null,
  beatRivalGapAccent,
  rankingStatus = null,
}: {
  row: MileageDistanceRankRow
  isMe: boolean
  rankChangeDelta?: RankChangeDelta | null
  onMemberSelect?: (memberId: string, memberName: string) => void
  isSelected?: boolean
  allowSelectAny?: boolean
  scrollAnchor?: boolean
  beatRivalMemberId?: string | null
  showBeatRivalLabel?: boolean
  beatRivalGapLabel?: string | null
  beatRivalGapAccent?: string
  rankingStatus?: RankingStatusDisplay | null
}) {
  const isRowSelected = Boolean(isSelected)
  const canSelect = Boolean(onMemberSelect) && (isMe || allowSelectAny)

  return (
    <button
      type="button"
      id={scrollAnchor ? `rank-row-${row.memberId}` : undefined}
      aria-disabled={!canSelect}
      onClick={() => {
        if (!canSelect) return
        onMemberSelect?.(row.memberId, row.memberName)
      }}
      aria-pressed={canSelect ? isSelected : undefined}
      aria-current={isSelected ? 'true' : undefined}
      data-selected-member={isSelected ? 'true' : undefined}
      className={cn(
        RANKING_ROW_CARD_CLASS,
        rankingRowClass(isRowSelected, canSelect),
        !canSelect && 'cursor-default',
        !isRowSelected && topRankRowAccent(row.rank),
      )}
    >
      <RankingRowCardBody
        leading={
          <>
            <RankChangeBadge delta={rankChangeDelta} />
            <RankMedalDisplay rank={row.rank} />
          </>
        }
        name={
          <RankingMemberNameBlock
            memberName={row.memberName}
            beatRivalMemberId={beatRivalMemberId}
            rowMemberId={row.memberId}
            showBeatRivalLabel={showBeatRivalLabel}
            className={rankingMemberNameClass(isRowSelected)}
          />
        }
        trailing={
          <>
            <span
              className={cn(
                'text-right font-semibold tabular-nums',
                rankingValueClass(isRowSelected),
              )}
            >
              {formatMileageKmDisplay(row.mileageKm)}
            </span>
            {isSelected ? (
              <ChevronRight className="h-4 w-4 shrink-0 text-lime-400" aria-hidden />
            ) : null}
          </>
        }
        statusMessage={rankingStatus?.message}
        belowName={
          beatRivalGapLabel ? (
            <p
              className={cn(
                'truncate text-[10px] font-semibold tabular-nums sm:text-[11px]',
                beatRivalGapAccent,
              )}
            >
              {beatRivalGapLabel}
            </p>
          ) : null
        }
      />
    </button>
  )
}

function AttendanceRankingRow({
  row,
  isMe,
  onMemberSelect,
  isSelected,
  allowSelectAny = false,
  scrollAnchor = false,
  rankingStatus = null,
}: {
  row: AttendanceKingRow
  isMe: boolean
  onMemberSelect?: (memberId: string, memberName: string) => void
  isSelected?: boolean
  allowSelectAny?: boolean
  scrollAnchor?: boolean
  rankingStatus?: RankingStatusDisplay | null
}) {
  const isRowSelected = Boolean(isSelected)
  const canSelect = Boolean(onMemberSelect) && (isMe || allowSelectAny)

  return (
    <button
      type="button"
      id={scrollAnchor ? `rank-row-${row.memberId}` : undefined}
      aria-disabled={!canSelect}
      onClick={() => {
        if (!canSelect) return
        onMemberSelect?.(row.memberId, row.memberName)
      }}
      aria-pressed={canSelect ? isSelected : undefined}
      aria-current={isSelected ? 'true' : undefined}
      data-selected-member={isSelected ? 'true' : undefined}
      className={cn(
        RANKING_ROW_CARD_CLASS,
        rankingRowClass(isRowSelected, canSelect),
        !canSelect && 'cursor-default',
        !isRowSelected && topRankRowAccent(row.rank),
      )}
    >
      <RankingRowCardBody
        leading={
          <>
            <RankChangeBadge delta={null} />
            <RankMedalDisplay rank={row.rank} />
          </>
        }
        name={
          <RankingMemberNameBlock
            memberName={row.memberName}
            beatRivalMemberId={null}
            rowMemberId={row.memberId}
            showBeatRivalLabel={false}
            className={rankingMemberNameClass(isRowSelected)}
          />
        }
        trailing={
          <>
            <span
              className={cn(
                'text-right font-semibold tabular-nums',
                rankingValueClass(isRowSelected),
              )}
            >
              {row.attendanceCount}회
            </span>
            {isSelected ? (
              <ChevronRight className="h-4 w-4 shrink-0 text-lime-400" aria-hidden />
            ) : null}
          </>
        }
        statusMessage={rankingStatus?.message}
      />
    </button>
  )
}

function PbRankingList({
  leaderboard,
  highlightMemberId,
  onMemberSelect,
  selectedMemberId,
  selectedExtra,
  allowSelectAny = false,
  showAllRanks = false,
  pbDistance,
  rankingBundle = null,
  genderFilter = 'all',
  showDistanceLabel = true,
  beatRivalMemberId,
  showBeatRivalLabel = false,
}: {
  leaderboard: PbDistanceLeaderboard
  highlightMemberId?: string | null
  onMemberSelect?: (memberId: string, memberName: string) => void
  selectedMemberId?: string | null
  selectedExtra?: ReactNode
  allowSelectAny?: boolean
  showAllRanks?: boolean
  pbDistance: PbLeaderboardDistance
  rankingBundle?: MemberRunningLeagueRankingBundle | null
  genderFilter?: RankingGenderFilter
  showDistanceLabel?: boolean
  beatRivalMemberId?: string | null
  showBeatRivalLabel?: boolean
}) {
  const { ranked, unranked } = leaderboard
  const total = getLeaderboardTotal(leaderboard)
  const mySummary = getMyRankSummary(leaderboard, highlightMemberId)
  const displayRows = buildDisplayRows(ranked, highlightMemberId, showAllRanks)
  const showSelfRow =
    !showAllRanks &&
    highlightMemberId != null &&
    displayRows.some(
      (row) => row.memberId === highlightMemberId && row.rank > TOP_DISPLAY_COUNT,
    )
  const hasRankingData = ranked.length > 0
  const showUnrankedSection =
    hasRankingData && unranked.some((row) => row.memberId !== highlightMemberId)
  const distanceLabel = formatPbDistanceLabel(pbDistance)

  const filteredParticipants = useMemo(
    () =>
      rankingBundle
        ? filterParticipantsByGender(rankingBundle.participants, genderFilter)
        : [],
    [genderFilter, rankingBundle],
  )

  const statusByMemberId = useMemo(
    () =>
      rankingBundle
        ? buildRankingStatusByMemberId(rankingBundle.participants)
        : new Map<string, RankingStatusDisplay>(),
    [rankingBundle],
  )

  function resolveRankChangeDelta(memberId: string): RankChangeDelta | null {
    if (!rankingBundle) return null
    return resolveRankChangeDeltaForView({
      memberId,
      rankingView: 'pb',
      pbDistance,
      participants: filteredParticipants,
      pbRecords: rankingBundle.pbRecords,
      mileageLogs: rankingBundle.mileageLogs,
    })
  }

  const myRow = highlightMemberId
    ? ranked.find((row) => row.memberId === highlightMemberId)
    : undefined
  const myGapLabel = myRow ? getPbGapLabelForRow(myRow, ranked) : null

  if (!hasRankingData) {
    return (
      <div className="space-y-3">
        <RankingEmptyState
          title={RANKING_EMPTY_PB.title}
          description={RANKING_EMPTY_PB.description}
        />
        <MyRankFooter
          label="내 순위"
          summary={mySummary}
          total={total}
          showSelfRow={false}
        />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        {displayRows.map((row, index) => {
          const isMe = highlightMemberId != null && row.memberId === highlightMemberId
          const showSeparator =
            showSelfRow && isMe && index === displayRows.length - 1
          return (
            <div key={row.participantId} className="space-y-1.5">
              {showSeparator ? <MyRankSeparator /> : null}
              <PbRankingRow
                row={row}
                isMe={isMe}
                distanceLabel={distanceLabel}
                rankChangeDelta={resolveRankChangeDelta(row.memberId)}
                onMemberSelect={onMemberSelect}
                allowSelectAny={allowSelectAny}
                isSelected={selectedMemberId === row.memberId}
                scrollAnchor={isMe}
                showDistanceLabel={showDistanceLabel}
                beatRivalMemberId={beatRivalMemberId}
                showBeatRivalLabel={showBeatRivalLabel}
                rankingStatus={statusByMemberId.get(row.memberId) ?? null}
              />
              {selectedExtra && selectedMemberId === row.memberId ? selectedExtra : null}
            </div>
          )
        })}
      </div>

      {showUnrankedSection ? (
        <div className="space-y-2.5 border-t border-lime-500/10 pt-3">
          <p className="text-xs font-medium text-zinc-500">기록 없음</p>
          {unranked
            .filter((row) => row.memberId !== highlightMemberId)
            .map((row) => (
              <div
                key={row.participantId}
                className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-zinc-700/80 bg-black/10 px-3 py-3.5 text-sm text-zinc-500 sm:py-4"
              >
                <p className="flex min-w-0 items-center gap-1 font-medium">
                  <span className="truncate">
                    {formatRankingMemberName(row.memberName, {
                      isMe: highlightMemberId != null && row.memberId === highlightMemberId,
                    })}
                  </span>
                  <FeaturedRunningBadgeMark memberId={row.memberId} className="flex-shrink-0" />
                </p>
                <span className="shrink-0 text-xs">기록 없음</span>
              </div>
            ))}
        </div>
      ) : null}

      <MyRankFooter
        label="내 순위"
        summary={mySummary}
        total={total}
        showSelfRow={showSelfRow}
        gapHint={myGapLabel}
      />
    </div>
  )
}

function MileageRankingList({
  leaderboard,
  highlightMemberId,
  onMemberSelect,
  selectedMemberId,
  allowSelectAny = false,
  showAllRanks = false,
  beatRivalMemberId,
  showBeatRivalLabel = false,
  rankingBundle = null,
  genderFilter = 'all',
  rankingView = 'mileage',
  selectedExtra,
}: {
  leaderboard: MileageDistanceLeaderboard
  highlightMemberId?: string | null
  onMemberSelect?: (memberId: string, memberName: string) => void
  selectedMemberId?: string | null
  allowSelectAny?: boolean
  selectedExtra?: ReactNode
  showAllRanks?: boolean
  beatRivalMemberId?: string | null
  showBeatRivalLabel?: boolean
  rankingBundle?: MemberRunningLeagueRankingBundle | null
  genderFilter?: RankingGenderFilter
  rankingView?: RankingView
}) {
  const { ranked, unranked } = leaderboard
  const total = getLeaderboardTotal(leaderboard)
  const mySummary = getMyRankSummary(leaderboard, highlightMemberId)
  const displayRows = buildDisplayRows(ranked, highlightMemberId, showAllRanks)
  const showSelfRow =
    !showAllRanks &&
    highlightMemberId != null &&
    displayRows.some(
      (row) => row.memberId === highlightMemberId && row.rank > TOP_DISPLAY_COUNT,
    )
  const hasRankingData = ranked.length > 0
  const showUnrankedSection =
    hasRankingData && unranked.some((row) => row.memberId !== highlightMemberId)

  const filteredParticipants = useMemo(
    () =>
      rankingBundle
        ? filterParticipantsByGender(rankingBundle.participants, genderFilter)
        : [],
    [genderFilter, rankingBundle],
  )

  const statusByMemberId = useMemo(
    () =>
      rankingBundle
        ? buildRankingStatusByMemberId(rankingBundle.participants)
        : new Map<string, RankingStatusDisplay>(),
    [rankingBundle],
  )

  function resolveRankChangeDelta(memberId: string): RankChangeDelta | null {
    if (!rankingBundle) return null
    return resolveRankChangeDeltaForView({
      memberId,
      rankingView,
      pbDistance: '10km',
      participants: filteredParticipants,
      pbRecords: rankingBundle.pbRecords,
      mileageLogs: rankingBundle.mileageLogs,
    })
  }

  const myRow = highlightMemberId
    ? ranked.find((row) => row.memberId === highlightMemberId)
    : undefined

  const beatRivalGap = useMemo(() => {
    if (!showBeatRivalLabel || !highlightMemberId || !beatRivalMemberId) return null
    // leaderboard는 이미 기간 필터됨 — lookback 로그 폴백 금지
    return resolveBeatRivalMileageGap({
      myMemberId: highlightMemberId,
      beatRivalMemberId,
      mileageLeaderboard: leaderboard,
    })
  }, [
    beatRivalMemberId,
    highlightMemberId,
    leaderboard,
    showBeatRivalLabel,
  ])

  const beatRivalName = useMemo(() => {
    if (!beatRivalMemberId || !rankingBundle) return null
    return (
      rankingBundle.participants.find((row) => row.member_id === beatRivalMemberId)?.member
        ?.name ?? null
    )
  }, [beatRivalMemberId, rankingBundle])

  const beatRivalGapLabel =
    beatRivalGap && beatRivalName
      ? formatBeatRivalGapWithName(beatRivalGap, beatRivalName)
      : null

  const myGapLabel = showBeatRivalLabel
    ? beatRivalGapLabel
    : myRow
      ? getMileageGapLabelForRow(myRow, ranked)
      : null

  if (!hasRankingData) {
    return (
      <div className="space-y-3">
        <RankingEmptyState
          title={RANKING_EMPTY_MILEAGE.title}
          description={RANKING_EMPTY_MILEAGE.description}
        />
        <MyRankFooter
          label="내 마일리지 순위"
          summary={mySummary}
          total={total}
          showSelfRow={showSelfRow}
        />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        {displayRows.map((row, index) => {
          const isMe = highlightMemberId != null && row.memberId === highlightMemberId
          const showSeparator =
            showSelfRow && isMe && index === displayRows.length - 1
          return (
            <div key={row.participantId} className="space-y-1.5">
              {showSeparator ? <MyRankSeparator /> : null}
              <MileageRankingRow
                row={row}
                isMe={isMe}
                rankChangeDelta={resolveRankChangeDelta(row.memberId)}
                onMemberSelect={onMemberSelect}
                allowSelectAny={allowSelectAny}
                isSelected={selectedMemberId === row.memberId}
                scrollAnchor={isMe}
                beatRivalMemberId={beatRivalMemberId}
                showBeatRivalLabel={showBeatRivalLabel}
                beatRivalGapLabel={isMe ? beatRivalGapLabel : null}
                beatRivalGapAccent={beatRivalGap?.accentClass}
                rankingStatus={statusByMemberId.get(row.memberId) ?? null}
              />
              {selectedExtra && selectedMemberId === row.memberId ? selectedExtra : null}
            </div>
          )
        })}
      </div>

      {showUnrankedSection ? (
        <div className="space-y-2.5 border-t border-lime-500/10 pt-3">
          <p className="text-xs font-medium text-zinc-500">기록 없음</p>
          {unranked
            .filter((row) => row.memberId !== highlightMemberId)
            .map((row) => (
              <div
                key={row.participantId}
                className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-zinc-700/80 bg-black/10 px-3 py-3.5 text-sm text-zinc-500 sm:py-4"
              >
                <p className="flex min-w-0 items-center gap-1 font-medium">
                  <span className="truncate">
                    {formatRankingMemberName(row.memberName, {
                      isMe: highlightMemberId != null && row.memberId === highlightMemberId,
                    })}
                  </span>
                  <FeaturedRunningBadgeMark memberId={row.memberId} className="flex-shrink-0" />
                </p>
                <span className="shrink-0 text-xs tabular-nums">{formatMileageKmDisplay(0)}</span>
              </div>
            ))}
        </div>
      ) : null}

      <MyRankFooter
        label={showBeatRivalLabel ? '이겨라 격차' : '내 마일리지 순위'}
        summary={mySummary}
        total={total}
        showSelfRow={showSelfRow}
        gapHint={myGapLabel}
      />
    </div>
  )
}

function ScoreRankingRow({
  row,
  isMe,
  onMemberSelect,
  isSelected,
}: {
  row: RunningLeagueRankRow
  isMe: boolean
  onMemberSelect?: (memberId: string, memberName: string) => void
  isSelected?: boolean
}) {
  const isRowSelected = Boolean(isSelected)

  return (
    <button
      type="button"
      onClick={() => onMemberSelect?.(row.memberId, row.memberName)}
      className={cn(
        'flex min-w-0 w-full items-center gap-2 rounded-lg border px-3 py-3.5 text-left text-sm transition-colors sm:py-4',
        rankingRowClass(isRowSelected),
        !isRowSelected && topRankRowAccent(row.rank),
      )}
    >
      <RankMedalDisplay rank={row.rank} />
      <span
        className={cn(
          'min-w-0 flex-1 truncate font-medium',
          rankingMemberNameClass(isRowSelected),
        )}
      >
        {formatRankingMemberName(row.memberName)}
      </span>
      <span
        className={cn('shrink-0 font-semibold tabular-nums', rankingValueClass(isRowSelected))}
      >
        {formatScoreDisplay(row.totalScore)}점
      </span>
    </button>
  )
}

function ScoreRankingList({
  rows,
  highlightMemberId,
  onMemberSelect,
  selectedMemberId,
}: {
  rows: RunningLeagueRankRow[]
  highlightMemberId?: string | null
  onMemberSelect?: (memberId: string, memberName: string) => void
  selectedMemberId?: string | null
}) {
  const total = rows.length
  const myRow = highlightMemberId
    ? rows.find((row) => row.memberId === highlightMemberId)
    : undefined
  const mySummary: MemberRankSummary = !highlightMemberId
    ? null
    : myRow
      ? { kind: 'ranked', rank: myRow.rank, inTopDisplay: myRow.rank <= TOP_DISPLAY_COUNT }
      : null
  const displayRows = buildDisplayRows(rows, highlightMemberId)
  const showSelfRow =
    highlightMemberId != null &&
    displayRows.some(
      (row) => row.memberId === highlightMemberId && row.rank > TOP_DISPLAY_COUNT,
    )

  if (rows.length === 0) {
    return (
      <RankingEmptyState
        title="아직 리그 총점이 집계되지 않았습니다."
        description="출석·목표·기록·마일리지·회복관리가 반영되면 순위가 표시됩니다."
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        {displayRows.map((row) => {
          const isMe = highlightMemberId != null && row.memberId === highlightMemberId
          return (
            <ScoreRankingRow
              key={row.participantId}
              row={row}
              isMe={isMe}
              onMemberSelect={onMemberSelect}
              isSelected={selectedMemberId === row.memberId}
            />
          )
        })}
      </div>

      <MyRankFooter
        label="내 총점 순위"
        summary={mySummary}
        total={total}
        showSelfRow={showSelfRow}
      />
    </div>
  )
}

function RankingListCard({
  children,
  rankedCount,
  genderFilter = 'all',
  onViewAll,
  footerAction,
  aspirationSlot,
}: {
  children: ReactNode
  rankedCount: number
  genderFilter?: RankingGenderFilter
  onViewAll?: () => void
  footerAction?: ReactNode
  aspirationSlot?: ReactNode
}) {
  return (
    <Card className={cn(rankingCardClass, 'border-lime-400/40')}>
      <CardHeader className={rankingCardHeaderClass}>
        <CardTitle className="text-base text-lime-100">성인 러닝 리그 랭킹</CardTitle>
        <p className="text-sm text-zinc-400">기록과 마일리지로 회원들과 경쟁해보세요.</p>
      </CardHeader>
      <CardContent className={cn(rankingCardContentClass, 'space-y-3')}>
        {children}
        {aspirationSlot}
        {rankedCount > 0 && onViewAll ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-10 w-full border-lime-500/30 bg-lime-500/5 text-sm text-lime-100 hover:bg-lime-500/10 hover:text-lime-50"
            onClick={onViewAll}
          >
            {formatRankingFullViewButtonLabel({ genderFilter, rankedCount })}
          </Button>
        ) : null}
        {footerAction}
      </CardContent>
    </Card>
  )
}

function FullRankingDialog({
  open,
  onOpenChange,
  rankingView,
  onRankingViewChange,
  genderFilter,
  onGenderFilterChange,
  pbDistance,
  onPbDistanceChange,
  activePbLeaderboard,
  activeMileageLeaderboard,
  attendanceLeaderboard,
  highlightMemberId,
  selectedMemberId,
  onMemberSelect,
  rankingBundle,
  genderFilterBlocked,
  unclassifiedCount = 0,
  beatRivalMemberId,
  selfActionsDisabled = false,
  canStaffManageAttendance = false,
  onAddMileage,
  onAddPb,
  onStaffManageRecords,
  onStaffAttendance,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  rankingView: RankingView
  onRankingViewChange: (value: RankingView) => void
  genderFilter: RankingGenderFilter
  onGenderFilterChange: (value: RankingGenderFilter) => void
  pbDistance: PbLeaderboardDistance
  onPbDistanceChange: (value: PbLeaderboardDistance) => void
  activePbLeaderboard: PbDistanceLeaderboard
  activeMileageLeaderboard: MileageDistanceLeaderboard
  attendanceLeaderboard: AttendanceKingRow[]
  highlightMemberId?: string | null
  selectedMemberId?: string | null
  onMemberSelect?: (memberId: string, memberName: string) => void
  rankingBundle?: MemberRunningLeagueRankingBundle | null
  genderFilterBlocked?: boolean
  unclassifiedCount?: number
  beatRivalMemberId?: string | null
  selfActionsDisabled?: boolean
  canStaffManageAttendance?: boolean
  onAddMileage?: () => void
  onAddPb?: () => void
  onStaffManageRecords?: (
    memberId: string,
    memberName: string,
    options?: { tab?: StaffRecordsTab; create?: boolean },
  ) => void
  onStaffAttendance?: (memberId: string, memberName: string) => void
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const [page, setPage] = useState(1)
  const scrollPendingRef = useRef(false)

  const fullRanked = usesPbLeaderboard(rankingView)
    ? activePbLeaderboard.ranked
    : usesAttendanceLeaderboard(rankingView)
      ? attendanceLeaderboard
      : activeMileageLeaderboard.ranked
  const showBeatRivalLabel = rankingView === 'beat_rival'
  const statusByMemberId = useMemo(
    () =>
      rankingBundle
        ? buildRankingStatusByMemberId(rankingBundle.participants)
        : new Map<string, RankingStatusDisplay>(),
    [rankingBundle],
  )
  const memberNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const row of fullRanked) {
      map.set(row.memberId, row.memberName)
    }
    if (rankingBundle) {
      for (const participant of rankingBundle.participants) {
        const name = participant.member?.name?.trim()
        if (name) map.set(participant.member_id, name)
      }
    }
    return map
  }, [fullRanked, rankingBundle])
  const searchedRanked = useMemo(
    () => filterRankedBySearch(fullRanked, searchQuery, highlightMemberId),
    [fullRanked, highlightMemberId, searchQuery],
  )
  const totalPages = Math.max(1, Math.ceil(searchedRanked.length / FULL_VIEW_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginatedRanked = useMemo(() => {
    if (searchedRanked.length <= FULL_VIEW_PAGE_SIZE) return searchedRanked
    const start = (safePage - 1) * FULL_VIEW_PAGE_SIZE
    return searchedRanked.slice(start, start + FULL_VIEW_PAGE_SIZE)
  }, [safePage, searchedRanked])

  const paginatedPbLeaderboard = useMemo(
    () => ({ ranked: paginatedRanked, unranked: [] as PbDistanceLeaderboard['unranked'] }),
    [paginatedRanked],
  )
  const paginatedMileageLeaderboard = useMemo(
    () => ({
      ranked: paginatedRanked as MileageDistanceRankRow[],
      unranked: [] as MileageDistanceLeaderboard['unranked'],
    }),
    [paginatedRanked],
  )

  const myRankIndex =
    highlightMemberId != null
      ? searchedRanked.findIndex((row) => row.memberId === highlightMemberId)
      : -1
  const myRank = myRankIndex >= 0 ? searchedRanked[myRankIndex] : null
  const showPagination = searchedRanked.length > FULL_VIEW_PAGE_SIZE

  const rankingLabel =
    rankingView === 'pb'
      ? `${formatPbDistanceLabel(pbDistance)} 랭킹`
      : rankingView === 'attendance'
        ? '출석왕 랭킹'
        : rankingView === 'beat_rival'
          ? '이겨라 랭킹'
          : '월 마일리지 랭킹'
  const genderScopeLabel = getGenderFilterScopeLabel(genderFilter)

  useEffect(() => {
    if (!open) {
      setSearchQuery('')
      setPage(1)
      scrollPendingRef.current = false
    }
  }, [open])

  useEffect(() => {
    setPage(1)
    scrollPendingRef.current = false
  }, [rankingView, genderFilter, pbDistance, searchQuery])

  useEffect(() => {
    if (!scrollPendingRef.current || !highlightMemberId) return
    scrollPendingRef.current = false
    const timer = window.setTimeout(() => {
      document
        .getElementById(`rank-row-${highlightMemberId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 50)
    return () => window.clearTimeout(timer)
  }, [safePage, highlightMemberId, paginatedRanked])

  function jumpToMyRank() {
    if (!highlightMemberId || myRankIndex < 0) return
    if (showPagination) {
      scrollPendingRef.current = true
      setPage(Math.floor(myRankIndex / FULL_VIEW_PAGE_SIZE) + 1)
      return
    }
    document
      .getElementById(`rank-row-${highlightMemberId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent mobileSheet className="flex max-h-[min(92dvh,780px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="border-b border-lime-500/15 px-4 py-3 text-left sm:px-6">
          <DialogTitle className="text-base text-lime-100">랭킹 모아보기</DialogTitle>
          <DialogDescription className="text-xs text-zinc-500">
            {rankingLabel}
            {genderFilter !== 'all' ? ` · ${genderScopeLabel}` : ''} · 총 {searchedRanked.length}명
            {searchQuery.trim() && fullRanked.length !== searchedRanked.length
              ? ` (검색 ${searchedRanked.length}/${fullRanked.length})`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 border-b border-lime-500/10 px-4 py-2.5 sm:px-6">
          <InlineRankingFilterStrip
            rankingView={rankingView}
            onRankingViewChange={onRankingViewChange}
            genderFilter={genderFilter}
            onGenderFilterChange={onGenderFilterChange}
            pbDistance={pbDistance}
            onPbDistanceChange={onPbDistanceChange}
            genderFilterBlocked={Boolean(genderFilterBlocked)}
            pbDistances={PORTAL_PB_DISTANCES}
            bordered={false}
            className="px-0 py-0"
          />
          <GenderFilterNotice
            genderFilter={genderFilter}
            genderFilterBlocked={Boolean(genderFilterBlocked)}
            unclassifiedCount={unclassifiedCount}
            compact
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
                aria-hidden
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="이름 검색"
                className="h-10 border-lime-500/20 bg-black/30 pl-9 text-sm text-zinc-100 placeholder:text-zinc-500"
                aria-label="랭킹 이름 검색"
              />
            </div>
            {highlightMemberId && myRank ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 border-lime-500/30 bg-lime-500/10 text-lime-100 hover:bg-lime-500/15"
                onClick={jumpToMyRank}
              >
                내 순위 ({myRank.rank}위)
              </Button>
            ) : null}
          </div>
        </div>

        <ScrollArea className="min-h-0 flex-1 px-4 py-4 sm:px-6">
          {searchedRanked.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-500">
              {searchQuery.trim() ? '검색 결과가 없습니다.' : '표시할 랭킹이 없습니다.'}
            </p>
          ) : usesPbLeaderboard(rankingView) ? (
            <PbRankingList
              leaderboard={paginatedPbLeaderboard}
              highlightMemberId={highlightMemberId}
              onMemberSelect={onMemberSelect}
              selectedMemberId={selectedMemberId}
              allowSelectAny={canStaffManageAttendance}
              selectedExtra={
                <RankingMemberQuickActionsSlot
                  selectedMemberId={selectedMemberId}
                  highlightMemberId={highlightMemberId}
                  statusByMemberId={statusByMemberId}
                  memberNameById={memberNameById}
                  selfActionsDisabled={selfActionsDisabled}
                  canStaffManageAttendance={canStaffManageAttendance}
                  onAddMileage={
                    onAddMileage
                      ? () => {
                          onAddMileage()
                          onOpenChange(false)
                        }
                      : undefined
                  }
                  onAddPb={
                    onAddPb
                      ? () => {
                          onAddPb()
                          onOpenChange(false)
                        }
                      : undefined
                  }
                  onStaffManageRecords={
                    onStaffManageRecords
                      ? (memberId, memberName, options) => {
                          onStaffManageRecords(memberId, memberName, options)
                          onOpenChange(false)
                        }
                      : undefined
                  }
                  onStaffAttendance={
                    onStaffAttendance
                      ? (memberId, memberName) => {
                          onStaffAttendance(memberId, memberName)
                          onOpenChange(false)
                        }
                      : undefined
                  }
                />
              }
              showAllRanks
              pbDistance={pbDistance}
              rankingBundle={rankingBundle}
              genderFilter={genderFilter}
              showDistanceLabel={false}
              beatRivalMemberId={beatRivalMemberId}
              showBeatRivalLabel={showBeatRivalLabel}
            />
          ) : usesAttendanceLeaderboard(rankingView) ? (
            <div className="space-y-2.5">
              {(paginatedRanked as AttendanceKingRow[]).map((row) => {
                const isMe = highlightMemberId != null && row.memberId === highlightMemberId
                return (
                  <div key={row.memberId} className="space-y-1.5">
                  <AttendanceRankingRow
                    row={row}
                    isMe={isMe}
                    onMemberSelect={onMemberSelect}
                    allowSelectAny={canStaffManageAttendance}
                    isSelected={selectedMemberId === row.memberId}
                    scrollAnchor={selectedMemberId === row.memberId}
                    rankingStatus={statusByMemberId.get(row.memberId) ?? null}
                  />
                  {selectedMemberId === row.memberId ? (
                    <RankingMemberQuickActionsSlot
                      selectedMemberId={selectedMemberId}
                      highlightMemberId={highlightMemberId}
                      statusByMemberId={statusByMemberId}
                      memberNameById={memberNameById}
                      selfActionsDisabled={selfActionsDisabled}
                      canStaffManageAttendance={canStaffManageAttendance}
                      onAddMileage={
                        onAddMileage
                          ? () => {
                              onAddMileage()
                              onOpenChange(false)
                            }
                          : undefined
                      }
                      onAddPb={
                        onAddPb
                          ? () => {
                              onAddPb()
                              onOpenChange(false)
                            }
                          : undefined
                      }
                      onStaffManageRecords={
                        onStaffManageRecords
                          ? (memberId, memberName, options) => {
                              onStaffManageRecords(memberId, memberName, options)
                              onOpenChange(false)
                            }
                          : undefined
                      }
                      onStaffAttendance={
                        onStaffAttendance
                          ? (memberId, memberName) => {
                              onStaffAttendance(memberId, memberName)
                              onOpenChange(false)
                            }
                          : undefined
                      }
                    />
                  ) : null}
                  </div>
                )
              })}
            </div>
          ) : (
            <MileageRankingList
              leaderboard={paginatedMileageLeaderboard}
              highlightMemberId={highlightMemberId}
              onMemberSelect={onMemberSelect}
              selectedMemberId={selectedMemberId}
              allowSelectAny={canStaffManageAttendance}
              selectedExtra={
                <RankingMemberQuickActionsSlot
                  selectedMemberId={selectedMemberId}
                  highlightMemberId={highlightMemberId}
                  statusByMemberId={statusByMemberId}
                  memberNameById={memberNameById}
                  selfActionsDisabled={selfActionsDisabled}
                  canStaffManageAttendance={canStaffManageAttendance}
                  onAddMileage={
                    onAddMileage
                      ? () => {
                          onAddMileage()
                          onOpenChange(false)
                        }
                      : undefined
                  }
                  onAddPb={
                    onAddPb
                      ? () => {
                          onAddPb()
                          onOpenChange(false)
                        }
                      : undefined
                  }
                  onStaffManageRecords={
                    onStaffManageRecords
                      ? (memberId, memberName, options) => {
                          onStaffManageRecords(memberId, memberName, options)
                          onOpenChange(false)
                        }
                      : undefined
                  }
                  onStaffAttendance={
                    onStaffAttendance
                      ? (memberId, memberName) => {
                          onStaffAttendance(memberId, memberName)
                          onOpenChange(false)
                        }
                      : undefined
                  }
                />
              }
              showAllRanks
              beatRivalMemberId={beatRivalMemberId}
              showBeatRivalLabel={showBeatRivalLabel}
              rankingBundle={rankingBundle}
              genderFilter={genderFilter}
              rankingView={rankingView}
            />
          )}
        </ScrollArea>

        {showPagination ? (
          <div className="flex items-center justify-between gap-2 border-t border-lime-500/10 px-4 py-3 sm:px-6">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-lime-500/25 text-lime-100"
              disabled={safePage <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
              이전
            </Button>
            <span className="text-xs tabular-nums text-zinc-400">
              {safePage} / {totalPages}페이지 · {searchedRanked.length}명
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-lime-500/25 text-lime-100"
              disabled={safePage >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              다음
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export function MemberRunningLeagueRankings({
  pb5kLeaderboard,
  pb10kLeaderboard,
  pbHalfLeaderboard = EMPTY_PB_LEADERBOARD,
  pbFullLeaderboard = EMPTY_PB_LEADERBOARD,
  mileageLeaderboard,
  scoreLeaderboard = [],
  rankingBundle = null,
  participant = null,
  pbRecords = [],
  mileageLogs = [],
  tableReady = true,
  readOnly = false,
  loading = false,
  rankingsError = null,
  highlightMemberId = null,
  runningLeagueDetailHref = '/dashboard/my/running-league',
  className,
  brandHeaderAction,
  brandHeaderBelow,
  showBrandHeader = true,
  showPortalShell = true,
  beatRivalMemberId = null,
  portalLeagueLabel,
  portalTitle,
  portalRankingReferenceDate = null,
  portalRankingCycleStartDate = null,
  portalRankingCaption = null,
  portalHeaderStyle,
  portalRankingCaptionStyle,
  canStaffManageAttendance = false,
  canManageTeamBattle = false,
  hideTeamBattle = false,
}: MemberRunningLeagueRankingsProps) {
  const [genderFilter, setGenderFilter] = useState<RankingGenderFilter>('all')
  const [rankingView, setRankingView] = useState<RankingView>('mileage')
  const [graphChartTab, setGraphChartTab] = useState<GraphChartTab>('mileage')
  const [pbDistance, setPbDistance] = useState<PbLeaderboardDistance>(PORTAL_DEFAULT_PB_DISTANCE)
  const [fullRankingOpen, setFullRankingOpen] = useState(false)
  const graphPanelRef = useRef<HTMLDivElement>(null)
  const [selectedMember, setSelectedMember] = useState<{ id: string; name: string } | null>(null)
  const [pbDialogOpen, setPbDialogOpen] = useState(false)
  const [staffPbRegisterOpen, setStaffPbRegisterOpen] = useState(false)
  const [mileageDialogOpen, setMileageDialogOpen] = useState(false)
  const [staffAttendanceTarget, setStaffAttendanceTarget] = useState<{
    memberId: string
    memberName: string
    date: string
  } | null>(null)
  const [staffRecordsTarget, setStaffRecordsTarget] = useState<{
    memberId: string
    memberName: string
    tab?: StaffRecordsTab
    create?: boolean
  } | null>(null)
  const router = useRouter()
  const canShowRecordActions = tableReady && !readOnly
  const portalRecordReady = canShowRecordActions

  function handleMileageSaved() {
    handlePortalRankingViewChange('mileage')
    if (highlightMemberId) {
      const selfName =
        rankingBundle?.participants.find((row) => row.member_id === highlightMemberId)?.member
          ?.name ?? '나'
      setSelectedMember({ id: highlightMemberId, name: selfName })
    }
  }

  function openMileageDialog() {
    setMileageDialogOpen(true)
  }

  function openPbRegister() {
    if (canStaffManageAttendance) {
      setStaffPbRegisterOpen(true)
      return
    }
    setPbDialogOpen(true)
  }

  const portalPbDistance = PORTAL_PB_DISTANCES.includes(pbDistance)
    ? pbDistance
    : PORTAL_DEFAULT_PB_DISTANCE

  useEffect(() => {
    if (pbDistance !== portalPbDistance) {
      setPbDistance(portalPbDistance)
    }
  }, [pbDistance, portalPbDistance])

  const rankingPeriod = useMemo(
    () =>
      resolveEffectiveRankingPeriod(
        null,
        null,
        portalRankingReferenceDate,
        portalRankingCycleStartDate,
      ).period,
    [portalRankingCycleStartDate, portalRankingReferenceDate],
  )

  const filteredRankings = useMemo(() => {
    if (rankingBundle) {
      return buildFilteredPortalRankings(rankingBundle, genderFilter, rankingPeriod)
    }
    return {
      pbByDistance: {
        '5km': pb5kLeaderboard,
        '10km': pb10kLeaderboard,
        half: pbHalfLeaderboard,
        full: pbFullLeaderboard,
      },
      mileageLeaderboard,
      scoreLeaderboard,
    }
  }, [
    genderFilter,
    mileageLeaderboard,
    pb10kLeaderboard,
    pb5kLeaderboard,
    pbFullLeaderboard,
    pbHalfLeaderboard,
    rankingBundle,
    scoreLeaderboard,
    rankingPeriod,
  ])

  const activePbLeaderboard =
    filteredRankings?.pbByDistance[portalPbDistance] ?? EMPTY_PB_LEADERBOARD
  const activeMileageLeaderboard =
    filteredRankings?.mileageLeaderboard ?? { ranked: [], unranked: [] }
  const attendanceLeaderboard = useMemo(() => {
    const participants = rankingBundle
      ? filterParticipantsByGender(rankingBundle.participants, genderFilter)
      : []
    const participantMemberIds = new Set(participants.map((row) => row.member_id))
    const logs = (rankingBundle?.mileageLogs ?? mileageLogs).filter((log) =>
      participantMemberIds.has(log.member_id),
    )
    return buildAttendanceKingLeaderboard(participants, logs, rankingPeriod)
  }, [genderFilter, mileageLogs, rankingBundle, rankingPeriod])
  const activeRankedCount = usesPbLeaderboard(rankingView)
    ? activePbLeaderboard.ranked.length
    : usesAttendanceLeaderboard(rankingView)
      ? attendanceLeaderboard.length
      : activeMileageLeaderboard.ranked.length
  const genderFilterBlocked = isGenderFilterUnavailable(rankingBundle)
  const unclassifiedCount = useMemo(
    () => (rankingBundle ? countUnclassifiedParticipants(rankingBundle.participants) : 0),
    [rankingBundle],
  )

  const panelMember = selectedMember

  const panelMemberRank = panelMember
    ? resolveMemberCurrentRank(
        panelMember.id,
        rankingView,
        activePbLeaderboard,
        activeMileageLeaderboard,
        attendanceLeaderboard,
      )
    : null

  const headerRoulette = useMemo(
    () => (
      <MemberPortalHeaderRoulette
        runningLeagueHome={
          rankingBundle
            ? {
                mileageLogs,
                rankingBundle,
                league: null,
              }
            : null
        }
        rankingReferenceDate={portalRankingReferenceDate}
        rankingCycleStartDate={portalRankingCycleStartDate}
        beatRivalMemberId={beatRivalMemberId}
      />
    ),
    [beatRivalMemberId, mileageLogs, portalRankingCycleStartDate, portalRankingReferenceDate, rankingBundle],
  )

  const isExplicitSelection = selectedMember != null

  const leagueMomentum = useMemo(() => {
    if (!rankingBundle || rankingsError) {
      return { topRiser: null, recentPbUpdates: [], hotIssues: [] }
    }
    const filteredParticipants = filterParticipantsByGender(
      rankingBundle.participants,
      genderFilter,
    )
    const { start, end } = rankingPeriod
    return buildLeagueMomentumSnapshot({
      rankingView,
      distance: portalPbDistance,
      participants: filteredParticipants,
      records: rankingBundle.pbRecords,
      mileageLogs: rankingBundle.mileageLogs,
      monthStart: start,
      monthEnd: end,
      recentPbLimit: 2,
    })
  }, [
    genderFilter,
    portalPbDistance,
    rankingBundle,
    rankingPeriod,
    rankingView,
    rankingsError,
  ])

  const filteredParticipantsForStatus = useMemo(
    () =>
      rankingBundle
        ? filterParticipantsByGender(rankingBundle.participants, genderFilter)
        : [],
    [genderFilter, rankingBundle],
  )

  const leagueStatus = useMemo(() => {
    if (!highlightMemberId || rankingsError || rankingView === 'attendance') return null
    return buildMemberLeagueStatusSnapshot({
      memberId: highlightMemberId,
      rankingView,
      pbDistance: portalPbDistance,
      participant,
      pbLeaderboard: activePbLeaderboard,
      mileageLeaderboard: activeMileageLeaderboard,
      mileageLogs,
      pbRecords,
      participants: filteredParticipantsForStatus,
    })
  }, [
    activeMileageLeaderboard,
    activePbLeaderboard,
    filteredParticipantsForStatus,
    highlightMemberId,
    mileageLogs,
    participant,
    portalPbDistance,
    pbRecords,
    rankingView,
    rankingsError,
  ])

  function handlePortalRankingViewChange(view: RankingView) {
    setRankingView(view)
    setGraphChartTab(graphChartTabForRankingView(view))
  }

  function handleGraphChartTabChange(tab: GraphChartTab) {
    setGraphChartTab(tab)
    const view = graphRankingViewForChartTab(tab)
    if (view) {
      setRankingView(view)
      if (view === 'pb') {
        setPbDistance(PORTAL_DEFAULT_PB_DISTANCE)
      }
    }
  }

  function handleGenderFilterChange(value: RankingGenderFilter) {
    setGenderFilter(value)
    setSelectedMember(null)
  }

  function handleMemberSelect(memberId: string, memberName: string) {
    // 일반 회원은 본인 카드만, 관리자·강사는 모든 회원을 누를 수 있다
    if (!canStaffManageAttendance && (!highlightMemberId || memberId !== highlightMemberId)) {
      return
    }
    if (selectedMember?.id === memberId) {
      setSelectedMember(null)
      return
    }
    setSelectedMember({ id: memberId, name: memberName })
  }

  function handlePbUpdateSelect(item: LeagueMomentumMember) {
    handlePortalRankingViewChange('pb')
    setGraphChartTab('record')
    if (
      item.pbDistance &&
      PORTAL_PB_DISTANCES.includes(item.pbDistance as (typeof PORTAL_PB_DISTANCES)[number])
    ) {
      setPbDistance(item.pbDistance)
    }
    setSelectedMember({ id: item.memberId, name: item.memberName })
    window.requestAnimationFrame(() => {
      graphPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    })
  }

  function handleHotIssueViewDetail(item: LeagueMomentumMember) {
    if (item.kind === 'mileage_riser' || item.kind === 'mileage_surge') {
      handlePortalRankingViewChange('mileage')
      setGraphChartTab('mileage')
    } else {
      handlePortalRankingViewChange('pb')
      setGraphChartTab('record')
      if (
        item.pbDistance &&
        PORTAL_PB_DISTANCES.includes(item.pbDistance as (typeof PORTAL_PB_DISTANCES)[number])
      ) {
        setPbDistance(item.pbDistance)
      }
    }
    setSelectedMember({ id: item.memberId, name: item.memberName })
    window.requestAnimationFrame(() => {
      graphPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    })
  }

  const graphFilterStrip = (
    <MobileGraphFilterStrip
      rankingView={rankingView}
      onRankingViewChange={handlePortalRankingViewChange}
      genderFilter={genderFilter}
      onGenderFilterChange={handleGenderFilterChange}
      pbDistance={pbDistance}
      onPbDistanceChange={setPbDistance}
      genderFilterBlocked={genderFilterBlocked}
      onGraphChartTabChange={handleGraphChartTabChange}
      showRecordActions={canShowRecordActions}
      onAddMileage={openMileageDialog}
      onAddPb={openPbRegister}
    />
  )

  const portalGraphBody = panelMember ? (
    <MemberRankingDetailPanel
      key={panelMember.id}
      embedded
      emphasized={false}
      variant="mobile"
      memberId={panelMember.id}
      memberName={panelMember.name}
      distance={portalPbDistance}
      rankingView={rankingView}
      genderFilter={genderFilter}
      rankingBundle={rankingBundle}
      rankingPeriod={rankingPeriod}
      highlightMemberId={highlightMemberId}
      currentRank={panelMemberRank}
      totalRanked={activeRankedCount}
      isExplicitSelection={isExplicitSelection}
      onClose={isExplicitSelection ? () => setSelectedMember(null) : undefined}
      soloComparisonHint={leagueStatus?.soloRankHint ?? leagueStatus?.comparisonHint}
      mobileFilterSlot={graphFilterStrip}
      graphChartTab={graphChartTab}
      onGraphChartTabChange={handleGraphChartTabChange}
      beatRivalMemberId={beatRivalMemberId}
      onFocusMemberDateClick={
        canStaffManageAttendance
          ? (date) =>
              setStaffAttendanceTarget({
                memberId: panelMember.id,
                memberName: panelMember.name,
                date,
              })
          : undefined
      }
      onManageRecords={
        canStaffManageAttendance
          ? () =>
              setStaffRecordsTarget({
                memberId: panelMember.id,
                memberName: panelMember.name,
              })
          : undefined
      }
      className={MEMBER_PORTAL_CARD_CLASS}
    />
  ) : rankingBundle ? (
    <PortalAggregateGraphPanel
      rankingView={rankingView}
      genderFilter={genderFilter}
      pbDistance={portalPbDistance}
      rankingBundle={rankingBundle}
      rankingPeriod={rankingPeriod}
      graphChartTab={graphChartTab}
      onGraphChartTabChange={handleGraphChartTabChange}
      beatRivalMemberId={beatRivalMemberId}
      mobileFilterSlot={graphFilterStrip}
      className={MEMBER_PORTAL_CARD_CLASS}
    />
  ) : (
    <div className={MEMBER_PORTAL_CARD_CLASS}>
      {graphFilterStrip}
      <div className="flex min-h-[200px] flex-col items-center justify-center px-3 py-4 text-center sm:min-h-[240px]">
        <p className="text-xs text-zinc-500">러닝 기록 또는 PB를 등록해보세요.</p>
      </div>
    </div>
  )

  const portalHighlightsBody =
    !rankingsError && rankingBundle ? (
      <MemberLeagueMomentumStrip
        hotIssues={leagueMomentum.hotIssues}
        topRiser={leagueMomentum.topRiser}
        recentPbUpdates={leagueMomentum.recentPbUpdates}
        highlightMemberId={highlightMemberId}
        onMemberSelect={handleMemberSelect}
        onPbUpdateSelect={handlePbUpdateSelect}
        onHotIssueViewDetail={handleHotIssueViewDetail}
        rankingViewLabel={
          usesPbLeaderboard(rankingView)
            ? formatPbDistanceLabel(portalPbDistance)
            : rankingPeriod.label
        }
        className={MEMBER_PORTAL_CARD_CLASS}
      />
    ) : null

  if (loading) {
    return <MemberRunningLeagueRankingsSkeleton className={className} />
  }

  return (
    <FeaturedRunningBadgeProvider>
    <section
      className={cn(
        showPortalShell && MEMBER_PORTAL_SHELL_CLASS,
        'flex flex-col gap-2.5 sm:gap-4',
        className,
      )}
    >
      {showBrandHeader ? (
        <MemberPortalBrandHeader
          action={brandHeaderAction}
          leagueLabel={portalLeagueLabel}
          portalTitle={portalTitle}
          headerStyle={portalHeaderStyle}
          roulette={headerRoulette}
          rankingReferenceDate={portalRankingReferenceDate}
          rankingCycleStartDate={portalRankingCycleStartDate}
          beatRivalMemberId={beatRivalMemberId}
        />
      ) : null}
      {brandHeaderBelow}

      <div className="flex flex-col gap-2.5 sm:gap-4">
        <RankingPreview
          rankingView={rankingView}
          pbDistance={portalPbDistance}
          activePbLeaderboard={activePbLeaderboard}
          activeMileageLeaderboard={activeMileageLeaderboard}
          attendanceLeaderboard={attendanceLeaderboard}
          rankedCount={rankingsError ? 0 : activeRankedCount}
          highlightMemberId={highlightMemberId}
          selectedMemberId={panelMember?.id ?? null}
          onMemberSelect={handleMemberSelect}
          onOpenList={rankingsError ? undefined : () => setFullRankingOpen(true)}
          rankingsError={rankingsError}
          rankingBundle={rankingBundle}
          genderFilter={genderFilter}
          leagueStatus={leagueStatus}
          onRetry={() => router.refresh()}
          beatRivalMemberId={beatRivalMemberId}
          rankingPeriod={rankingPeriod}
          rankingCaption={portalRankingCaption}
          rankingCaptionStyle={portalRankingCaptionStyle}
          selfActionsDisabled={readOnly}
          canStaffManageAttendance={canStaffManageAttendance}
          showGarminConnect={!readOnly}
          canManageTeamBattle={canManageTeamBattle}
          hideTeamBattle={hideTeamBattle}
          onAddMileage={canShowRecordActions ? openMileageDialog : undefined}
          onAddPb={canShowRecordActions ? () => setPbDialogOpen(true) : undefined}
          onStaffManageRecords={
            canStaffManageAttendance
              ? (memberId, memberName, options) =>
                  setStaffRecordsTarget({
                    memberId,
                    memberName,
                    tab: options?.tab,
                    create: options?.create,
                  })
              : undefined
          }
          onStaffAttendance={
            canStaffManageAttendance
              ? (memberId, memberName) =>
                  setStaffAttendanceTarget({
                    memberId,
                    memberName,
                    date: getKstDateKey(),
                  })
              : undefined
          }
        />

        <div ref={graphPanelRef} className="scroll-mt-4">
          {portalGraphBody}
        </div>

        {leagueStatus && highlightMemberId ? (
          <MemberLeagueStatusCard
            snapshot={leagueStatus}
            compact
            className={cn(MEMBER_PORTAL_CARD_CLASS, 'border-lime-400/30')}
          />
        ) : null}

        {portalHighlightsBody}
      </div>

      <FullRankingDialog
        open={fullRankingOpen}
        onOpenChange={setFullRankingOpen}
        rankingView={rankingView}
        onRankingViewChange={handlePortalRankingViewChange}
        genderFilter={genderFilter}
        onGenderFilterChange={handleGenderFilterChange}
        pbDistance={pbDistance}
        onPbDistanceChange={setPbDistance}
        activePbLeaderboard={activePbLeaderboard}
        activeMileageLeaderboard={activeMileageLeaderboard}
        attendanceLeaderboard={attendanceLeaderboard}
        highlightMemberId={highlightMemberId}
        selectedMemberId={panelMember?.id ?? null}
        onMemberSelect={handleMemberSelect}
        rankingBundle={rankingBundle}
        genderFilterBlocked={genderFilterBlocked}
        unclassifiedCount={unclassifiedCount}
        beatRivalMemberId={beatRivalMemberId}
        selfActionsDisabled={readOnly}
        canStaffManageAttendance={canStaffManageAttendance}
        onAddMileage={canShowRecordActions ? openMileageDialog : undefined}
        onAddPb={canShowRecordActions ? () => setPbDialogOpen(true) : undefined}
        onStaffManageRecords={
          canStaffManageAttendance
            ? (memberId, memberName, options) =>
                setStaffRecordsTarget({
                  memberId,
                  memberName,
                  tab: options?.tab,
                  create: options?.create,
                })
            : undefined
        }
        onStaffAttendance={
          canStaffManageAttendance
            ? (memberId, memberName) =>
                setStaffAttendanceTarget({
                  memberId,
                  memberName,
                  date: getKstDateKey(),
                })
            : undefined
        }
      />

      <MemberRunningPbDialog
        participant={participant}
        pbRecords={pbRecords}
        tableReady={tableReady}
        open={pbDialogOpen}
        onOpenChange={setPbDialogOpen}
        readOnly={readOnly}
        portalRecordReady={portalRecordReady}
        initialDistance={portalPbDistance as RunningLeagueDistanceEvent}
      />
      <StaffRegisterPbDialog
        open={staffPbRegisterOpen}
        onOpenChange={setStaffPbRegisterOpen}
        initialDistance={portalPbDistance as RunningLeagueDistanceEvent}
      />
      <MemberMileageLogDialog
        participant={participant}
        mileageLogs={mileageLogs}
        tableReady={tableReady}
        open={mileageDialogOpen}
        onOpenChange={setMileageDialogOpen}
        portalRecordReady={portalRecordReady}
        readOnly={readOnly}
        onSaved={handleMileageSaved}
      />

      {staffAttendanceTarget ? (
        <StaffMemberDayAttendanceDialog
          open
          onOpenChange={(open) => {
            if (!open) setStaffAttendanceTarget(null)
          }}
          memberId={staffAttendanceTarget.memberId}
          memberName={staffAttendanceTarget.memberName}
          date={staffAttendanceTarget.date}
        />
      ) : null}

      {staffRecordsTarget ? (
        <StaffMemberRecordsDialog
          open
          onOpenChange={(open) => {
            if (!open) setStaffRecordsTarget(null)
          }}
          memberId={staffRecordsTarget.memberId}
          memberName={staffRecordsTarget.memberName}
          initialTab={staffRecordsTarget.tab}
          startCreating={staffRecordsTarget.create}
        />
      ) : null}

      {!rankingsError ? (
        <PbHallOfFameWidget
          leaderboards={{
            '10km': filteredRankings?.pbByDistance['10km'] ?? EMPTY_PB_LEADERBOARD,
            half: filteredRankings?.pbByDistance.half ?? EMPTY_PB_LEADERBOARD,
            full: filteredRankings?.pbByDistance.full ?? EMPTY_PB_LEADERBOARD,
          }}
          highlightMemberId={highlightMemberId}
        />
      ) : null}
    </section>
    </FeaturedRunningBadgeProvider>
  )
}

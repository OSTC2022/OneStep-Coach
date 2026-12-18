'use client'

import { useEffect, useState } from 'react'
import { Medal, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getTeamBattleBoard } from '@/lib/actions/team-battle'
import type { TeamBattleBoard, TeamBattleContributor } from '@/lib/team-battle/types'
import { TeamBattleAdminDialog } from '@/components/dashboard/team-battle-admin-dialog'
import { FeaturedRunningBadgeMark, FeaturedRunningBadgeProvider } from '@/components/dashboard/featured-running-badge'
import { cn } from '@/lib/utils'

const MEDALS = ['🥇', '🥈', '🥉']

function formatKm(value: number) {
  return `${(Math.round(value * 10) / 10).toFixed(1)}km`
}

function ContributorList({
  rows,
  highlightMemberId,
}: {
  rows: TeamBattleContributor[]
  highlightMemberId?: string | null
}) {
  if (rows.length === 0) {
    return <p className="py-3 text-center text-xs text-zinc-500">아직 기록이 없습니다.</p>
  }
  return (
    <ul className="space-y-1">
      {rows.map((row) => (
        <li
          key={row.memberId}
          className={cn(
            'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs',
            row.memberId === highlightMemberId
              ? 'bg-lime-500/15 text-lime-100'
              : 'bg-black/30 text-zinc-200',
          )}
        >
          <span className="flex min-w-0 items-center gap-1 truncate">
            <span className="mr-1.5 tabular-nums text-zinc-500">{row.rank}</span>
            <span className="truncate">{row.name}</span>
            <FeaturedRunningBadgeMark memberId={row.memberId} />
          </span>
          <span className="shrink-0 tabular-nums text-lime-200">{formatKm(row.distanceKm)}</span>
        </li>
      ))}
    </ul>
  )
}

function TopThree({
  title,
  rows,
  accent,
}: {
  title: string
  rows: TeamBattleContributor[]
  accent: string
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-black/30 p-2.5">
      <p className={cn('mb-2 text-xs font-semibold', accent)}>{title} TOP 3</p>
      {rows.length === 0 ? (
        <p className="text-[11px] text-zinc-500">기록 없음</p>
      ) : (
        <ul className="space-y-1">
          {rows.map((row, index) => (
            <li key={row.memberId} className="flex items-center justify-between gap-2 text-xs text-zinc-100">
              <span className="flex min-w-0 items-center gap-1 truncate">
                <span className="mr-1">{MEDALS[index] ?? <Medal className="inline h-3 w-3" />}</span>
                <span className="truncate">{row.name}</span>
                <FeaturedRunningBadgeMark memberId={row.memberId} />
              </span>
              <span className="shrink-0 tabular-nums text-zinc-300">{formatKm(row.distanceKm)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function TeamBattlePanel({
  highlightMemberId,
  canManage = false,
}: {
  highlightMemberId?: string | null
  canManage?: boolean
}) {
  const [board, setBoard] = useState<TeamBattleBoard | null>(null)
  const [adminOpen, setAdminOpen] = useState(false)
  const [fullSide, setFullSide] = useState<'coach' | 'member' | null>(null)

  async function reload() {
    const next = await getTeamBattleBoard()
    setBoard(next)
  }

  useEffect(() => {
    void reload()
  }, [])

  if (!board) {
    return <p className="px-3 py-6 text-center text-xs text-zinc-500">이겨라 팀전을 불러오는 중…</p>
  }

  if (!board.ready) {
    return (
      <p className="px-3 py-6 text-center text-xs text-zinc-500">
        이겨라 팀전을 준비 중입니다. 관리자가 SQL을 적용하면 표시됩니다.
      </p>
    )
  }

  const season = board.season
  const coachShare =
    board.coach.percent + board.member.percent > 0
      ? (board.coach.percent / (board.coach.percent + board.member.percent)) * 100
      : 50

  return (
    <FeaturedRunningBadgeProvider>
    <div className="space-y-3 p-2.5">
      {canManage ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 border-lime-500/30 text-[11px] text-lime-100"
            onClick={() => setAdminOpen(true)}
          >
            <Settings2 className="mr-1 h-3.5 w-3.5" />
            회차 설정 / 코치편 관리
          </Button>
        </div>
      ) : null}

      {!season ? (
        <p className="rounded-lg border border-dashed border-zinc-700 px-3 py-6 text-center text-xs text-zinc-500">
          진행 중인 이겨라 팀전이 없습니다.
        </p>
      ) : (
        <>
          <div className="rounded-xl border border-lime-500/20 bg-black/40 p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-lime-50">{season.title}</p>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  {season.start_date} ~ {season.end_date}
                </p>
              </div>
              <span className="rounded-full border border-lime-400/40 bg-lime-500/15 px-2 py-0.5 text-[11px] font-semibold text-lime-200">
                {board.ddayLabel}
              </span>
            </div>
            {season.pledge_text ? (
              <p className="mt-2 rounded-md border border-amber-400/30 bg-amber-500/10 px-2.5 py-2 text-xs font-medium text-amber-100">
                {season.pledge_text}
              </p>
            ) : null}
          </div>

          <div className="rounded-xl border border-white/10 bg-black/35 p-3">
            <div className="mb-2 flex items-end justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold text-sky-300">{board.coach.name}</p>
                <p className="tabular-nums text-zinc-300">
                  {board.coach.percent}% · {formatKm(board.coach.distanceKm)} / {formatKm(board.coach.targetKm)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold text-lime-300">{board.member.name}</p>
                <p className="tabular-nums text-zinc-300">
                  {board.member.percent}% · {formatKm(board.member.distanceKm)} / {formatKm(board.member.targetKm)}
                </p>
              </div>
            </div>
            <div className="flex h-3 overflow-hidden rounded-full bg-zinc-800">
              <div className="bg-sky-400" style={{ width: `${coachShare}%` }} />
              <div className="bg-lime-400" style={{ width: `${100 - coachShare}%` }} />
            </div>
            <p className="mt-2 text-center text-[11px] text-zinc-400">
              {board.leading === 'coach'
                ? `${board.coach.name} 우세`
                : board.leading === 'member'
                  ? `${board.member.name} 우세`
                  : '동률'}
              {' · '}목표 달성률 기준
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <TopThree title={board.coach.name} rows={board.coach.top} accent="text-sky-300" />
            <TopThree title={board.member.name} rows={board.member.top} accent="text-lime-300" />
          </div>

          {board.my ? (
            <p className="rounded-md border border-lime-500/25 bg-lime-500/10 px-2.5 py-2 text-xs text-lime-100">
              내 기여도: {formatKm(board.my.distanceKm)}
              {board.my.rank ? ` · 팀 내 ${board.my.rank}위` : ' · 아직 순위 없음'}
              {' · '}
              {board.my.side === 'coach' ? board.coach.name : board.member.name}
            </p>
          ) : null}

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 flex-1 text-[11px]"
              onClick={() => setFullSide('coach')}
            >
              {board.coach.name} 전체 기여도
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 flex-1 text-[11px]"
              onClick={() => setFullSide('member')}
            >
              {board.member.name} 전체 기여도
            </Button>
          </div>
        </>
      )}

      <div className="rounded-xl border border-white/10 bg-black/30 p-3">
        <p className="text-xs font-semibold text-zinc-200">역대 전적</p>
        <p className="mt-1 text-[11px] text-zinc-400">
          코치팀 {board.history.coachWins}승 · 회원팀 {board.history.memberWins}승
          {board.history.draws > 0 ? ` · 무승부 ${board.history.draws}` : ''}
        </p>
        <div className="mt-2 space-y-1.5">
          {board.history.seasons.length === 0 ? (
            <p className="text-[11px] text-zinc-500">종료된 회차가 없습니다.</p>
          ) : (
            board.history.seasons.map((item) => (
              <div key={item.id} className="rounded-md border border-white/5 bg-black/30 px-2 py-1.5 text-[11px] text-zinc-300">
                <p className="font-medium text-zinc-100">{item.title}</p>
                <p>
                  {item.coach_team_name} {item.coachPercent}% · {item.member_team_name} {item.memberPercent}%
                  {item.winner_team === 'coach'
                    ? ` · ${item.coach_team_name} 승`
                    : item.winner_team === 'member'
                      ? ` · ${item.member_team_name} 승`
                      : item.winner_team === 'draw'
                        ? ' · 무승부'
                        : ''}
                </p>
              </div>
            ))
          )}
        </div>
      </div>

      <Dialog open={fullSide != null} onOpenChange={(open) => !open && setFullSide(null)}>
        <DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {fullSide === 'coach' ? board.coach.name : board.member.name} 기여도
            </DialogTitle>
          </DialogHeader>
          <ContributorList
            rows={fullSide === 'coach' ? board.coach.all : board.member.all}
            highlightMemberId={highlightMemberId}
          />
        </DialogContent>
      </Dialog>

      {canManage ? (
        <TeamBattleAdminDialog
          open={adminOpen}
          onOpenChange={setAdminOpen}
          currentSeasonId={season?.id ?? null}
          onChanged={() => void reload()}
        />
      ) : null}
    </div>
    </FeaturedRunningBadgeProvider>
  )
}

'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { BeatRivalFireBadge } from '@/components/dashboard/beat-rival-badges'
import { FeaturedRunningBadgeMark } from '@/components/dashboard/featured-running-badge'
import { formatRankingMemberName } from '@/lib/running-league/mask-member-name'

/** 랭킹 카드 — 1줄 순위·이름·뱃지·기록, 2줄 상태메시지 */
export const RANKING_ROW_CARD_CLASS =
  'flex w-full min-w-0 flex-col gap-1.5 rounded-lg border px-3 py-3.5 text-left text-sm transition-all duration-200 sm:py-4'

export function RankingMemberNameBlock({
  memberName,
  beatRivalMemberId,
  rowMemberId,
  showBeatRivalLabel = false,
  className,
}: {
  memberName: string
  beatRivalMemberId?: string | null
  rowMemberId: string
  showBeatRivalLabel?: boolean
  className?: string
}) {
  const showBeatRival = showBeatRivalLabel && beatRivalMemberId === rowMemberId

  return (
    <span className={cn('flex min-w-0 max-w-full items-center gap-1 font-medium', className)}>
      <span
        className={cn(
          'min-w-0 truncate',
          showBeatRival && 'beat-rival-chased-name pl-2',
        )}
      >
        {formatRankingMemberName(memberName)}
      </span>
      <FeaturedRunningBadgeMark memberId={rowMemberId} className="flex-shrink-0" />
      {showBeatRival ? <BeatRivalFireBadge className="flex-shrink-0" /> : null}
    </span>
  )
}

export function RankingStatusMessageSlot({
  message,
  className,
}: {
  message?: string | null
  className?: string
}) {
  const text = message?.trim()
  if (!text) return null

  return (
    <span
      className={cn(
        'block min-w-0 truncate text-[11px] font-normal leading-4 text-zinc-400',
        className,
      )}
      title={text}
    >
      {text}
    </span>
  )
}

export function RankingRowCardBody({
  leading,
  name,
  trailing,
  statusMessage,
  belowName,
}: {
  leading: ReactNode
  name: ReactNode
  trailing: ReactNode
  statusMessage?: string | null
  belowName?: ReactNode
}) {
  const status = statusMessage?.trim() || null
  const showSecondLine = Boolean(status) || Boolean(belowName)

  return (
    <div className="flex min-w-0 items-start gap-1.5">
      <div className="flex min-h-9 shrink-0 items-center gap-1.5">{leading}</div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex min-h-9 min-w-0 items-center gap-1">{name}</div>
        {showSecondLine ? (
          <div className="flex min-w-0 flex-col gap-0.5">
            {status ? <RankingStatusMessageSlot message={status} /> : null}
            {belowName}
          </div>
        ) : null}
      </div>
      <div className="flex min-h-9 shrink-0 items-center gap-1">{trailing}</div>
    </div>
  )
}

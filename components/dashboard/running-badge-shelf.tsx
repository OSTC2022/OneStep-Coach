'use client'

import { useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import { getRunningBadgeShelf, setFeaturedRunningBadge } from '@/lib/actions/running-badges'
import { runningBadgeStoryRecord, type RunningBadgeShelf, type RunningBadgeShelfItem } from '@/lib/running-badges/catalog'
import { RunningBadgeEmblem } from '@/components/dashboard/running-badge-emblem'
import { useRunningStoryCard } from '@/components/dashboard/running-story-card-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

const REFRESH_EVENT = 'onestep-badges-refresh'

export function notifyRunningBadgesRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(REFRESH_EVENT))
  }
}

function seenKey(memberId: string) {
  return `onestep-running-badges-seen:${memberId}`
}

function readSeen(memberId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(seenKey(memberId))
    const parsed = raw ? (JSON.parse(raw) as string[]) : []
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

function writeSeen(memberId: string, codes: string[]) {
  window.localStorage.setItem(seenKey(memberId), JSON.stringify(codes))
}

function formatEarnedAt(value: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function RunningBadgeShelfSection({
  memberId,
  celebrate = true,
}: {
  memberId: string
  celebrate?: boolean
}) {
  const story = useRunningStoryCard()
  const [shelf, setShelf] = useState<RunningBadgeShelf | null>(null)
  const [celebration, setCelebration] = useState<RunningBadgeShelf['items']>([])
  const [selected, setSelected] = useState<RunningBadgeShelfItem | null>(null)
  const [equipPending, setEquipPending] = useState(false)
  const [equipError, setEquipError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = () => {
      void getRunningBadgeShelf(memberId).then((next) => {
        if (cancelled || !next) return
        setShelf(next)
        if (!celebrate || !next.tableReady) return
        const seen = readSeen(memberId)
        const fresh = next.items.filter((item) => item.earned && !seen.has(item.code))
        if (fresh.length > 0) setCelebration(fresh)
      })
    }
    load()
    window.addEventListener(REFRESH_EVENT, load)
    return () => {
      cancelled = true
      window.removeEventListener(REFRESH_EVENT, load)
    }
  }, [celebrate, memberId])

  const closeCelebration = () => {
    if (shelf) {
      writeSeen(
        memberId,
        shelf.items.filter((item) => item.earned).map((item) => item.code),
      )
    }
    setCelebration([])
  }

  if (!shelf) {
    return (
      <section className="rounded-2xl border border-[#A3E635]/20 bg-[#0A0F14] px-4 py-5">
        <p className="text-xs text-white/50">뱃지 진열장을 불러오는 중…</p>
      </section>
    )
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-[#A3E635]/25 bg-[#0A0F14] shadow-[0_0_0_1px_rgba(163,230,53,0.06),0_18px_50px_rgba(0,0,0,0.35)]">
      <div className="flex items-end justify-between gap-3 border-b border-white/10 px-4 py-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#A3E635]">
            Badge Vault
          </p>
          <h2 className="mt-1 text-lg font-bold text-white">원스텝 러닝 뱃지</h2>
        </div>
        <p className="text-xs font-semibold text-[#A3E635]">
          {shelf.earnedCount} / {shelf.items.length}
        </p>
      </div>

      {!shelf.tableReady ? (
        <p className="px-4 pt-3 text-xs leading-relaxed text-white/60">
          뱃지 저장 테이블이 아직 없습니다. Supabase SQL Editor에서 supabase/add-member-running-badges.sql 을
          실행하면 획득 기록이 저장됩니다.
        </p>
      ) : null}
      {shelf.tableReady && !shelf.featuredReady ? (
        <p className="px-4 pt-3 text-xs leading-relaxed text-white/60">
          대표 뱃지 설정이 아직 없습니다. Supabase SQL Editor에서 supabase/add-member-featured-badge.sql 을
          실행해 주세요.
        </p>
      ) : null}
      {shelf.needsFeaturedChoice ? (
        <p className="px-4 pt-3 text-xs leading-relaxed text-[#A3E635]">
          획득한 뱃지를 눌러 대표 뱃지로 장착하면 랭킹 이름 옆에 표시됩니다.
        </p>
      ) : null}
        <div className="grid grid-cols-2 gap-2.5 p-3 sm:grid-cols-4">
          {shelf.items.map((item) => (
            <article
              key={item.code}
              className={cn(
                'relative flex flex-col items-center rounded-xl border px-2 py-3 text-center',
                item.earned
                  ? 'cursor-pointer'
                  : 'border-white/8 bg-white/[0.03]',
              )}
              style={
                item.earned
                  ? {
                      borderColor: `${item.accent}66`,
                      backgroundColor: `${item.accent}14`,
                      boxShadow: `0 0 24px ${item.accent}22`,
                      ...(item.featured ? { boxShadow: `0 0 0 1px ${item.accent}b3, 0 0 24px ${item.accent}22` } : {}),
                    }
                  : undefined
              }
              onClick={() => {
                if (!item.earned) return
                setEquipError(null)
                setSelected(item)
              }}
            >
              {item.featured ? (
                <span className="absolute top-1.5 right-1.5 rounded-full bg-[#A3E635] px-1.5 py-0.5 text-[9px] font-bold text-[#0A0F14]">
                  대표 뱃지
                </span>
              ) : null}
              <div className="relative">
                <RunningBadgeEmblem code={item.code} locked={!item.earned} glow={item.earned} className="h-[4.5rem] w-[4.5rem]" />
                {!item.earned ? (
                  <span className="absolute -right-1 -bottom-1 rounded-full bg-[#0A0F14] p-1 text-white/70">
                    <Lock className="h-3 w-3" />
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-[11px] font-bold tracking-wide text-white">{item.title}</p>
              <p className="text-[10px] text-white/50">{item.subtitle}</p>
              {item.earned ? (
                <>
                  <p className="mt-1 text-[10px]" style={{ color: item.accent }}>{formatEarnedAt(item.earnedAt)}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="mt-1 h-7 px-2 text-[10px] text-[#A3E635] hover:bg-[#A3E635]/10 hover:text-[#A3E635]"
                    onClick={(event) => {
                      event.stopPropagation()
                      story?.openBadgeStory({
                        code: item.code,
                        title: item.title,
                        earnedAt: item.earnedAt,
                        distanceKm: shelf.latestRun?.distanceKm ?? null,
                        pace: shelf.latestRun?.pace ?? null,
                        duration: shelf.latestRun?.duration ?? null,
                        heartRate: shelf.latestRun?.heartRate ?? null,
                        dateKey: shelf.latestRun?.loggedAt ?? item.earnedAt?.slice(0, 10) ?? null,
                        recordLabel: runningBadgeStoryRecord(item),
                      })
                    }}
                  >
                    스토리 카드 만들기
                  </Button>
                </>
              ) : (
                <div className="mt-2 w-full px-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.round(item.progress.ratio * 100)}%`, backgroundColor: `${item.accent}cc` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-white/55">{item.progress.label}</p>
                </div>
              )}
            </article>
          ))}
        </div>
      {shelf.latestRun ? (
        <div className="border-t border-white/10 px-3 py-3">
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full border-[#A3E635]/35 bg-transparent text-[#A3E635] hover:bg-[#A3E635]/10 hover:text-[#A3E635]"
            onClick={() =>
              story?.openRunStory({
                distanceKm: shelf.latestRun!.distanceKm,
                pace: shelf.latestRun!.pace,
                duration: shelf.latestRun!.duration,
                heartRate: shelf.latestRun!.heartRate,
                dateKey: shelf.latestRun!.loggedAt,
              })
            }
          >
            최근 러닝 스토리 카드 만들기
          </Button>
        </div>
      ) : null}

      <Dialog
        open={selected != null}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null)
            setEquipError(null)
          }
        }}
      >
        <DialogContent className="border-[#A3E635]/30 bg-[#0A0F14] text-white sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-center text-lg text-white">{selected?.title}</DialogTitle>
          </DialogHeader>
          {selected ? (
            <div className="flex flex-col items-center text-center">
              <RunningBadgeEmblem code={selected.code} glow className="h-24 w-24" />
              <p className="mt-2 text-xs text-white/60">{selected.subtitle}</p>
              {selected.featured ? (
                <span className="mt-2 rounded-full bg-[#A3E635] px-2 py-0.5 text-[10px] font-bold text-[#0A0F14]">
                  대표 뱃지
                </span>
              ) : null}
              {shelf.canEquip ? (
                <Button
                  type="button"
                  className="mt-4 h-11 w-full bg-[#A3E635] text-[#0A0F14] hover:bg-[#A3E635]/90"
                  disabled={equipPending}
                  onClick={() => {
                    const nextCode = selected.featured ? null : selected.code
                    setEquipPending(true)
                    setEquipError(null)
                    void setFeaturedRunningBadge(nextCode).then((result) => {
                      setEquipPending(false)
                      if (!result.ok) {
                        setEquipError(result.message)
                        return
                      }
                      notifyRunningBadgesRefresh()
                      setSelected(null)
                    })
                  }}
                >
                  {selected.featured ? '장착 해제' : '대표 뱃지로 장착'}
                </Button>
              ) : null}
              {equipError ? <p className="mt-2 text-xs text-red-300">{equipError}</p> : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={celebration.length > 0} onOpenChange={(open) => !open && closeCelebration()}>
        <DialogContent className="border-[#A3E635]/30 bg-[#0A0F14] text-white sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-center text-lg text-white">새 뱃지를 획득했습니다</DialogTitle>
          </DialogHeader>
          <div className="flex flex-wrap justify-center gap-3 py-2">
            {celebration.map((item) => (
              <div key={item.code} className="flex w-24 flex-col items-center text-center">
                <RunningBadgeEmblem code={item.code} glow className="h-20 w-20" />
                <p className="mt-2 text-[11px] font-bold text-[#A3E635]">{item.title}</p>
              </div>
            ))}
          </div>
          <Button
            type="button"
            className="h-11 w-full bg-[#A3E635] text-[#0A0F14] hover:bg-[#A3E635]/90"
            onClick={closeCelebration}
          >
            진열장에 담기
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  )
}

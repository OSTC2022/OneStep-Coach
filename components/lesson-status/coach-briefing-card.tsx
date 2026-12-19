'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  getCoachBriefing,
  saveCoachBriefingNote,
  type CoachBriefing,
} from '@/lib/actions/coach-briefing'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export function CoachBriefingCard({
  memberId,
  className,
}: {
  memberId: string
  className?: string
}) {
  const [briefing, setBriefing] = useState<CoachBriefing | null>(null)
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    void getCoachBriefing(memberId)
      .then((next) => {
        if (cancelled) return
        if (!next) {
          setFailed(true)
          return
        }
        setBriefing(next)
        setNote(next.note)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [memberId])

  if (loading) {
    return (
      <div className={cn('rounded-xl border border-lime-400/20 bg-lime-400/5 px-3 py-2 text-xs text-muted-foreground', className)}>
        코치 브리핑을 불러오는 중…
      </div>
    )
  }
  if (failed || !briefing) {
    return (
      <div className={cn('rounded-xl border border-lime-400/20 bg-lime-400/5 px-3 py-2 text-xs text-muted-foreground', className)}>
        코치 브리핑을 불러오지 못했습니다.
      </div>
    )
  }

  const latest =
    briefing.latestDate && briefing.latestKm != null
      ? `${briefing.latestDate} · ${briefing.latestKm.toFixed(1)}km${briefing.latestPace ? ` · ${briefing.latestPace}` : ''}`
      : '최근 러닝 기록 없음'

  return (
    <section
      className={cn('rounded-xl border border-lime-400/25 bg-[#0A0F14] px-3 py-2.5 text-white', className)}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <p className="text-[10px] font-semibold tracking-[0.16em] text-[#A3E635]">코치 브리핑</p>
      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
        <div>
          <p className="text-white/50">최근 7일</p>
          <p className="font-bold">
            {briefing.weekKm.toFixed(1)}km · {briefing.weekRuns}회
          </p>
        </div>
        <div>
          <p className="text-white/50">수업권</p>
          <p className="font-bold leading-snug">{briefing.sessionLabel}</p>
        </div>
      </div>
      <p className="mt-2 text-xs text-white/80">
        <span className="text-white/50">최근 러닝 </span>
        {latest}
      </p>
      <label className="mt-2 block">
        <span className="text-[11px] text-white/50">특이사항 · 부상 메모</span>
        <Input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => {
            if (note.trim() === briefing.note) return
            void saveCoachBriefingNote(memberId, note).then((result) => {
              if (!result.ok) {
                toast.error(result.message)
                return
              }
              setBriefing((current) => (current ? { ...current, note: note.trim() } : current))
            })
          }}
          placeholder="한 줄로 바로 수정"
          className="mt-1 h-8 border-white/15 bg-white/5 text-xs text-white"
        />
      </label>
    </section>
  )
}

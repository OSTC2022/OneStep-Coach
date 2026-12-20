'use client'

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  getCoachBriefing,
  saveCoachBriefingNote,
  type CoachBriefing,
} from '@/lib/actions/coach-briefing'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

const NOTE_MIN_HEIGHT = 56
const NOTE_MAX_HEIGHT = 180

function resizeNoteField(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = 'auto'
  const next = Math.min(Math.max(el.scrollHeight, NOTE_MIN_HEIGHT), NOTE_MAX_HEIGHT)
  el.style.height = `${next}px`
}

export function CoachBriefingCard({
  memberId,
  className,
  collapsible = false,
  children,
}: {
  memberId: string
  className?: string
  collapsible?: boolean
  children?: ReactNode
}) {
  const [briefing, setBriefing] = useState<CoachBriefing | null>(null)
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [expanded, setExpanded] = useState(!collapsible)
  const noteRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    setExpanded(!collapsible)
  }, [collapsible, memberId])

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

  useLayoutEffect(() => {
    if (collapsible && !expanded) return
    resizeNoteField(noteRef.current)
  }, [note, loading, briefing, collapsible, expanded])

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

  const summary = `코치 브리핑 · 최근 7일 ${briefing.weekKm.toFixed(1)}km · ${briefing.sessionLabel}`

  const latest =
    briefing.latestDate && briefing.latestKm != null
      ? `${briefing.latestDate} · ${briefing.latestKm.toFixed(1)}km${briefing.latestPace ? ` · ${briefing.latestPace}` : ''}`
      : '최근 러닝 기록 없음'

  return (
    <section
      className={cn('select-text rounded-xl border border-lime-400/25 bg-[#0A0F14] px-3 py-2.5 text-white', className)}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {collapsible ? (
        <button
          type="button"
          className="flex w-full min-w-0 items-center gap-2 text-left"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-[#A3E635]">
            {summary}
          </span>
          <span className="shrink-0 text-[11px] text-white/70">
            {expanded ? '접기 ▴' : '펼치기 ▾'}
          </span>
        </button>
      ) : (
        <p className="text-[10px] font-semibold tracking-[0.16em] text-[#A3E635]">코치 브리핑</p>
      )}
      {collapsible && !expanded ? null : (
        <>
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
        <Textarea
          ref={noteRef}
          value={note}
          rows={2}
          onChange={(event) => {
            setNote(event.target.value)
            resizeNoteField(event.target)
          }}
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
          placeholder="메모를 여러 줄로 입력하거나 드래그해서 복사할 수 있습니다"
          className="mt-1 min-h-[56px] max-h-[180px] resize-y overflow-y-auto whitespace-pre-wrap break-words border-white/15 bg-white/5 text-xs text-white select-text field-sizing-fixed md:text-xs"
        />
      </label>
      {children ? <div className="mt-2">{children}</div> : null}
        </>
      )}
    </section>
  )
}

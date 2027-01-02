'use client'

import { useMemo, useState } from 'react'
import { TrainingSessionSteps } from '@/components/training-planner/training-session-steps'
import { KindBadge } from '@/components/training-planner/planner-ui'
import type {
  WeeklyTrainingPreview,
  WeeklyTrainingPreviewDay,
} from '@/lib/running-portal-training-preview'

/**
 * 러닝 포털 「이번 주 훈련 스케줄」 — 1단계 미리보기 카드 + 요일 탭 상세 스텝 카드
 *
 *  · 가로 스크롤 7일 카드(월~일)에서 요일을 고르면 아래 상세에 5단계 실행 풀이 스텝 카드가 열린다.
 *  · 지금은 회원 PB·VDOT 기록으로 만든 미리보기이며, 2단계에서 코치가 배정한 훈련표가 이 자리에 연결된다.
 *  · 러닝 포털의 다크 테마(zinc-950 · lime)에 맞춘 카드 안에, 스텝 카드는 공용 컴포넌트(밝은 카드)를 그대로 쓴다.
 */

function compactDate(dateKey: string): string {
  const [, mm, dd] = dateKey.split('-')
  return `${Number(mm)}/${Number(dd)}`
}

function formatKmLabel(km: number): string {
  if (!Number.isFinite(km) || km <= 0) return '-'
  return `${Number.isInteger(km) ? km : km.toFixed(1)}km`
}

function formatMinutesLabel(minutes: number | null): string | null {
  if (minutes == null || minutes <= 0) return null
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  return h > 0 ? `${h}시간 ${m}분` : `${m}분`
}

function dayCardClass(day: WeeklyTrainingPreviewDay, selected: boolean): string {
  const base = 'snap-start shrink-0 rounded-xl border px-2 py-2 text-left transition-colors '
  if (selected) return base + 'border-lime-400/65 bg-lime-500/15 ring-2 ring-lime-400/30'
  if (day.isRace) return base + 'border-rose-400/40 bg-rose-500/10 hover:border-rose-300/60'
  if (day.kind === 'rest') return base + 'border-zinc-800 bg-black/20 hover:border-zinc-600'
  if (day.isKey) return base + 'border-lime-400/35 bg-black/30 hover:border-lime-400/60'
  return base + 'border-zinc-700/70 bg-black/30 hover:border-lime-400/45'
}

export function MemberWeeklyTrainingPlan({
  preview,
  adminPreview = false,
}: {
  preview: WeeklyTrainingPreview
  adminPreview?: boolean
}) {
  const defaultDate = useMemo(() => {
    const today = preview.days.find((d) => d.isToday)
    if (today) return today.date
    const keyDay = preview.days.find((d) => d.isKey)
    return keyDay?.date ?? preview.days[0]?.date ?? ''
  }, [preview.days])
  const [selectedDate, setSelectedDate] = useState(defaultDate)
  const selected = preview.days.find((d) => d.date === selectedDate) ?? preview.days.find((d) => d.date === defaultDate) ?? preview.days[0]
  if (!selected) return null

  const selectedDuration = formatMinutesLabel(selected.durationMin)

  return (
    <section
      data-testid="portal-weekly-training"
      className="min-w-0 overflow-hidden rounded-xl border border-lime-400/35 bg-zinc-950/90 p-3 shadow-[0_0_24px_rgba(163,230,53,0.04)] sm:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-lime-400/70">
            <span aria-hidden>🏃</span> This week · Training plan
          </p>
          <h3 className="mt-0.5 text-[15px] font-extrabold leading-tight text-zinc-50 sm:text-base">이번 주 훈련 스케줄</h3>
          <p className="mt-0.5 break-keep text-[11.5px] leading-relaxed text-zinc-400">
            {preview.weekIndex}주차 · {preview.weekTheme} · 주간 {formatKmLabel(preview.weekTotalKm)}
          </p>
        </div>
        <span
          data-testid="portal-weekly-preview-badge"
          className="shrink-0 rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-[10px] font-bold leading-none text-amber-200"
        >
          VDOT 기반 미리보기 · 코치 맞춤 배정 예정
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="portal-weekly-goal-badges">
        <span className="rounded-full border border-lime-400/40 bg-lime-500/10 px-2 py-0.5 text-[10.5px] font-bold leading-none text-lime-200">
          {preview.goalLabel} {preview.goalTimeLabel}
          {preview.tierLabel ? ` · ${preview.tierLabel} 엔진` : ''}
        </span>
        <span className="rounded-full border border-lime-500/25 bg-black/40 px-2 py-0.5 text-[10.5px] font-bold leading-none text-lime-100">
          강도 {preview.intensityLabel}
        </span>
        <span className="rounded-full border border-zinc-700/80 bg-black/30 px-2 py-0.5 text-[10.5px] font-semibold leading-none tabular-nums text-zinc-300">
          목표 페이스 {preview.goalPaceLabel}
        </span>
        {adminPreview ? (
          <span className="rounded-full bg-zinc-700 px-2 py-0.5 text-[10px] font-bold leading-none text-zinc-100">관리자 미리보기</span>
        ) : null}
      </div>

      {/* 이번 주 가로 카드 (월~일) */}
      <div
        data-testid="portal-weekly-days"
        className="mt-2.5 flex gap-2 overflow-x-auto pb-1 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {preview.days.map((day) => {
          const isSelected = day.date === selected.date
          const duration = formatMinutesLabel(day.durationMin)
          return (
            <button
              key={day.date}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${day.weekday}요일 ${day.title}`}
              data-testid={`portal-weekly-day-${day.weekday}`}
              onClick={() => setSelectedDate(day.date)}
              className={'w-[104px] ' + dayCardClass(day, isSelected)}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-extrabold leading-none text-zinc-100">{day.weekday}</span>
                <span className="text-[10px] font-semibold leading-none tabular-nums text-zinc-500">{compactDate(day.date)}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <KindBadge kind={day.kind} label={day.kindLabel} />
                {day.isToday ? (
                  <span className="rounded-full bg-lime-400 px-1.5 py-0.5 text-[9.5px] font-bold leading-none text-black">오늘</span>
                ) : null}
              </div>
              <p className="mt-1.5 line-clamp-2 min-h-[2.2em] break-keep text-[11px] font-bold leading-snug text-zinc-100">
                {day.title}
              </p>
              <p className="mt-1 text-[10.5px] font-extrabold leading-none tabular-nums text-zinc-300">
                {day.kind === 'rest' ? '휴식' : formatKmLabel(day.distanceKm)}
                {duration ? <span className="ml-1 font-semibold text-zinc-500">{duration}</span> : null}
              </p>
            </button>
          )
        })}
      </div>

      {/* 선택한 요일 상세 — 5단계 실행 풀이 스텝 카드 */}
      <div
        data-testid={`portal-weekly-detail-${selected.weekday}`}
        className="mt-3 rounded-xl border border-zinc-700/70 bg-black/30 p-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <KindBadge kind={selected.kind} label={selected.kindLabel} />
              {selected.isKey && !selected.isRace ? (
                <span className="rounded-full bg-lime-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-black">포인트</span>
              ) : null}
              <span className="text-[10.5px] font-semibold tabular-nums text-zinc-500">
                {selected.weekday}요일 · {compactDate(selected.date)}
              </span>
            </div>
            <h4 className="mt-1 break-keep text-[14px] font-extrabold leading-snug text-zinc-50">{selected.title}</h4>
          </div>
          <div className="shrink-0 text-right">
            {selected.kind !== 'rest' ? (
              <p className="text-[13px] font-extrabold tabular-nums text-zinc-100">{formatKmLabel(selected.distanceKm)}</p>
            ) : null}
            {selectedDuration ? (
              <p className="text-[11px] tabular-nums text-zinc-400">{selectedDuration}</p>
            ) : null}
          </div>
        </div>

        {selected.kind !== 'rest' && (selected.paceText || selected.hrText) ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {selected.paceText ? (
              <span className="rounded-lg bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-sky-200 ring-1 ring-sky-400/25">
                페이스 {selected.paceText}
              </span>
            ) : null}
            {selected.hrText ? (
              <span className="rounded-lg bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-rose-200 ring-1 ring-rose-400/25">
                심박 {selected.hrText}
              </span>
            ) : null}
          </div>
        ) : null}

        <TrainingSessionSteps
          lines={selected.main}
          testIdPrefix={`portal-weekly-steps-${selected.weekday}`}
          className="mt-2.5"
        />

        {selected.note ? (
          <p className="mt-2 break-keep text-[11px] leading-relaxed text-zinc-400">※ {selected.note}</p>
        ) : null}
      </div>

      {/* 근거 · 안내 */}
      <div className="mt-2.5 space-y-1" data-testid="portal-weekly-notice">
        <p className="break-keep text-[11px] leading-relaxed text-zinc-400">
          지금은 <b className="text-zinc-200">{preview.sourceLabel}</b>로 만든 이번 주 미리보기예요. 코치가 목표·요일·강도를
          맞춰 배정하면 이 자리에 회원님 전용 스케줄이 표시됩니다.
        </p>
        <p className="break-keep text-[10.5px] leading-relaxed text-zinc-500">📚 {preview.basisLine}</p>
        {preview.notices.length > 0 ? (
          <ul className="space-y-1 pt-0.5">
            {preview.notices.map((text, i) => (
              <li
                key={i}
                className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] font-semibold leading-relaxed break-keep text-amber-200"
              >
                {text}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  )
}

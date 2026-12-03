'use client'

import { cn } from '@/lib/utils'
import {
  CONDITION_LABELS,
  INTENSITY_LABELS,
  NOTIFY_STATUS_LABELS,
  type ConditionKey,
  type LessonIntensity,
  type NotifyStatus,
} from '@/lib/lesson-review/types'

const INTENSITY_STYLE: Record<LessonIntensity, string> = {
  low: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  medium: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  high: 'border-red-500/40 bg-red-500/10 text-red-300',
}

/** 훈련 강도 배지 (막대 3칸 + 라벨) */
export function IntensityBadge({
  intensity,
  className,
}: {
  intensity: LessonIntensity
  className?: string
}) {
  const filled = intensity === 'low' ? 1 : intensity === 'medium' ? 2 : 3
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold',
        INTENSITY_STYLE[intensity],
        className,
      )}
    >
      <span className="flex items-end gap-0.5" aria-hidden>
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cn(
              'w-1 rounded-sm bg-current',
              n === 1 ? 'h-1.5' : n === 2 ? 'h-2.5' : 'h-3.5',
              n > filled && 'opacity-25',
            )}
          />
        ))}
      </span>
      강도 {INTENSITY_LABELS[intensity]}
    </span>
  )
}

const NOTIFY_STYLE: Record<NotifyStatus, string> = {
  pending: 'border-border bg-muted/40 text-muted-foreground',
  sending: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  sent: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  mock_sent: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
  failed: 'border-red-500/40 bg-red-500/10 text-red-300',
  skipped: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
}

export function NotifyBadge({ status }: { status: NotifyStatus }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
        NOTIFY_STYLE[status],
      )}
    >
      {NOTIFY_STATUS_LABELS[status]}
    </span>
  )
}

const CONDITION_STYLE: Record<ConditionKey, string> = {
  good: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  normal: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  tired: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  pain: 'border-red-500/40 bg-red-500/10 text-red-300',
}

export function ConditionBadge({ condition }: { condition: ConditionKey }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
        CONDITION_STYLE[condition],
      )}
    >
      {CONDITION_LABELS[condition]}
    </span>
  )
}

export function formatKoreanDate(dateKey: string | null | undefined): string {
  if (!dateKey) return '-'
  const [y, m, d] = dateKey.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return dateKey
  const weekday = ['일', '월', '화', '수', '목', '금', '토'][new Date(y, m - 1, d).getDay()]
  return `${m}월 ${d}일 (${weekday})`
}

export function formatDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return '-'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '-'
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

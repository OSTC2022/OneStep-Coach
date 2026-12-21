'use client'

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { format, parseISO } from 'date-fns'
import { toast } from 'sonner'
import {
  recordLessonStatusWeight,
  type LessonCompletionMemberInsightResult,
} from '@/lib/actions/member-body-records'
import {
  invalidateLessonCompletionInsight,
  loadLessonCompletionInsight,
  peekLessonCompletionInsight,
} from '@/lib/lesson-modal-prefetch'
import { MemberBodyMetricChart } from '@/components/members/member-body-metric-chart'
import {
  calculateHeightDeltaCm,
  calculateWeightDeltaKg,
  formatHeightDeltaInParens,
  formatWeightDeltaInParens,
  heightDeltaTextClass,
  weightDeltaTextClass,
} from '@/lib/member-weight-delta'
import { formatBodyMetric } from '@/lib/member-utils'
import { formatMonthlyPlanRemainingPeriod } from '@/lib/session-package-utils'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export type LessonCompletionMemberInsightHandle = {
  /** 서명 확정 전 미저장 입력 반영. false면 확정 중단 */
  savePending: () => Promise<boolean>
}

type InsightRecord = {
  date: string
  weightKg: number
  heightCm: number | null
  bmi: number | null
  maxSpeedKmh: number | null
}

export type LessonCompletionMemberInsightInitialData = {
  remainingSessions?: number | null
  todayWeightKg?: number | null
  todayHeightCm?: number | null
  todayMaxSpeedKmh?: number | null
  baselineHeightCm?: number | null
}

type LessonCompletionMemberInsightProps = {
  memberId: string
  lessonDate: string
  remainingSessions: number | null
  initialData?: LessonCompletionMemberInsightInitialData
  /** 횟차 멘트 우측 (종료 시간 등) */
  headerTrailing?: ReactNode
  className?: string
  onBodySaved?: (payload: {
    weightKg: number
    deltaKg: number | null
    heightCm: number | null
    maxSpeedKmh: number | null
  }) => void
}

function metricDraft(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return ''
  return formatBodyMetric(value)
}

function seedRecordsFromInitial(
  lessonDate: string,
  initial?: LessonCompletionMemberInsightInitialData,
): InsightRecord[] {
  if (initial?.todayWeightKg == null || !Number.isFinite(initial.todayWeightKg)) {
    return []
  }
  const heightCm =
    initial.todayHeightCm != null && Number.isFinite(initial.todayHeightCm)
      ? initial.todayHeightCm
      : null
  return [
    {
      date: lessonDate,
      weightKg: initial.todayWeightKg,
      heightCm,
      bmi: null,
      maxSpeedKmh:
        initial.todayMaxSpeedKmh != null && Number.isFinite(initial.todayMaxSpeedKmh)
          ? initial.todayMaxSpeedKmh
          : null,
    },
  ]
}

function chartLabel(date: string) {
  try {
    return format(parseISO(date.slice(0, 10)), 'M/d')
  } catch {
    return date.slice(5, 10)
  }
}

function formatRemainingPreview(
  remaining: number | null,
  unlimited = false,
  expiresAt: string | null = null,
): string {
  if (unlimited) {
    return `월정액 수업권 · ${formatMonthlyPlanRemainingPeriod(expiresAt)}`
  }
  if (remaining == null || !Number.isFinite(remaining)) {
    return '수업권 확인 필요'
  }
  if (remaining < 0) return `수업권 ${Math.abs(remaining)}회 초과`
  const after = remaining - 1
  if (after < 0) return `현재 ${remaining}회 · 종료 후 초과`
  return `현재 ${remaining}회 · 종료 후 ${after}회`
}

export const LessonCompletionMemberInsight = forwardRef<
  LessonCompletionMemberInsightHandle,
  LessonCompletionMemberInsightProps
>(function LessonCompletionMemberInsight(
  {
    memberId,
    lessonDate,
    remainingSessions,
    initialData,
    headerTrailing,
    className,
    onBodySaved,
  },
  ref,
) {
  const cachedInsight = peekLessonCompletionInsight(memberId, lessonDate)
  const seededInitial = initialData ?? {
    remainingSessions,
    todayWeightKg: null,
    todayHeightCm: null,
    todayMaxSpeedKmh: null,
    baselineHeightCm: null,
  }
  const [chartPending, setChartPending] = useState(!cachedInsight)
  const [chartError, setChartError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [records, setRecords] = useState<InsightRecord[]>(
    cachedInsight?.records ?? seedRecordsFromInitial(lessonDate, seededInitial),
  )
  const [resolvedRemaining, setResolvedRemaining] = useState<number | null>(
    cachedInsight?.remainingSessions ??
      seededInitial.remainingSessions ??
      remainingSessions,
  )
  const [remainingUnlimited, setRemainingUnlimited] = useState(
    Boolean(cachedInsight?.remainingUnlimited),
  )
  const [remainingExpiresAt, setRemainingExpiresAt] = useState<string | null>(
    cachedInsight?.remainingExpiresAt ?? null,
  )
  const [weightDraft, setWeightDraft] = useState(
    metricDraft(cachedInsight?.todayWeightKg ?? seededInitial.todayWeightKg),
  )
  const [heightDraft, setHeightDraft] = useState(
    metricDraft(cachedInsight?.todayHeightCm ?? seededInitial.todayHeightCm),
  )
  const [speedDraft, setSpeedDraft] = useState(
    cachedInsight?.todayMaxSpeedKmh != null
      ? String(cachedInsight.todayMaxSpeedKmh)
      : seededInitial.todayMaxSpeedKmh != null
        ? String(seededInitial.todayMaxSpeedKmh)
        : '',
  )
  const [baselineHeightCm, setBaselineHeightCm] = useState<number | null>(
    cachedInsight?.baselineHeightCm ?? seededInitial.baselineHeightCm ?? null,
  )
  const [dirty, setDirty] = useState(false)
  const dirtyRef = useRef(false)
  dirtyRef.current = dirty

  useEffect(() => {
    if (remainingSessions != null) setResolvedRemaining(remainingSessions)
  }, [remainingSessions, memberId])

  function applyInsight(data: LessonCompletionMemberInsightResult, fillEmptyDrafts: boolean) {
    setRecords(data.records)
    setBaselineHeightCm(data.baselineHeightCm)
    setRemainingUnlimited(Boolean(data.remainingUnlimited))
    setRemainingExpiresAt(data.remainingExpiresAt ?? null)
    if (data.remainingSessions != null && Number.isFinite(data.remainingSessions)) {
      setResolvedRemaining(data.remainingSessions)
    }
    if (!fillEmptyDrafts || dirtyRef.current) return
    setWeightDraft((current) =>
      current || data.todayWeightKg == null ? current : formatBodyMetric(data.todayWeightKg),
    )
    setHeightDraft((current) =>
      current || data.todayHeightCm == null ? current : formatBodyMetric(data.todayHeightCm),
    )
    setSpeedDraft((current) =>
      current || data.todayMaxSpeedKmh == null ? current : String(data.todayMaxSpeedKmh),
    )
  }

  function loadInsight(force = false) {
    const cached = !force ? peekLessonCompletionInsight(memberId, lessonDate) : null
    if (cached) {
      applyInsight(cached, true)
      setChartPending(false)
      setChartError(false)
      return
    }

    setChartPending(true)
    setChartError(false)
    void loadLessonCompletionInsight(memberId, lessonDate, { force })
      .then((data) => {
        if (data.error) {
          setChartError(true)
          return
        }
        applyInsight(data, true)
        setChartError(false)
      })
      .catch(() => {
        setChartError(true)
      })
      .finally(() => {
        setChartPending(false)
      })
  }

  useEffect(() => {
    loadInsight(false)
    // 회원/수업일이 바뀔 때만 다시 읽는다. 입력 초안은 목록 값으로 유지한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberId, lessonDate])

  const weightPoints = useMemo(
    () =>
      records.map((row) => ({
        date: row.date,
        label: chartLabel(row.date),
        value: row.weightKg,
      })),
    [records],
  )
  const heightPoints = useMemo(
    () =>
      records
        .filter((row) => row.heightCm != null && row.heightCm > 0)
        .map((row) => ({
          date: row.date,
          label: chartLabel(row.date),
          value: row.heightCm as number,
        })),
    [records],
  )
  const bmiPoints = useMemo(
    () =>
      records
        .filter((row) => row.bmi != null)
        .map((row) => ({
          date: row.date,
          label: chartLabel(row.date),
          value: row.bmi as number,
        })),
    [records],
  )
  const speedPoints = useMemo(
    () =>
      records
        .filter((row) => row.maxSpeedKmh != null && row.maxSpeedKmh > 0)
        .map((row) => ({
          date: row.date,
          label: chartLabel(row.date),
          value: row.maxSpeedKmh as number,
        })),
    [records],
  )

  const latest = records[records.length - 1] ?? null
  const previous = records.length > 1 ? records[records.length - 2] : null
  const weightDelta =
    latest && previous
      ? calculateWeightDeltaKg(
          [
            { recorded_at: previous.date, weight_kg: previous.weightKg },
            { recorded_at: latest.date, weight_kg: latest.weightKg },
          ],
          latest.date,
          latest.weightKg,
        )
      : null
  const heightDelta =
    latest?.heightCm != null
      ? calculateHeightDeltaCm(
          previous?.heightCm ?? baselineHeightCm,
          latest.heightCm,
        )
      : null

  async function savePending(): Promise<boolean> {
    if (!dirty) return true

    const weight = Number(weightDraft.trim())
    if (!Number.isFinite(weight) || weight <= 0 || weight >= 500) {
      toast.error('체중을 올바르게 입력해주세요.')
      return false
    }

    const heightTrimmed = heightDraft.trim()
    const heightParsed = heightTrimmed ? Number(heightTrimmed) : NaN
    const heightCm =
      heightTrimmed &&
      Number.isFinite(heightParsed) &&
      heightParsed > 50 &&
      heightParsed < 250
        ? heightParsed
        : null
    if (heightTrimmed && heightCm == null) {
      toast.error('키를 올바르게 입력해주세요. (예: 170)')
      return false
    }

    const speedTrimmed = speedDraft.trim()
    const speedParsed = speedTrimmed ? Number(speedTrimmed) : NaN
    let maxSpeedKmh: number | null | undefined = undefined
    if (speedTrimmed) {
      if (!Number.isFinite(speedParsed) || speedParsed <= 0 || speedParsed >= 100) {
        toast.error('최대 시속을 올바르게 입력해주세요. (예: 28.5)')
        return false
      }
      maxSpeedKmh = Number(speedParsed.toFixed(1))
    }

    setSaving(true)
    let result: Awaited<ReturnType<typeof recordLessonStatusWeight>>
    try {
      result = await recordLessonStatusWeight(
        memberId,
        lessonDate,
        weight,
        heightCm,
        maxSpeedKmh,
      )
    } catch (error) {
      console.error('recordLessonStatusWeight:', error)
      toast.error('신체 기록 저장 실패', {
        description: '서버 요청 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
      })
      return false
    } finally {
      setSaving(false)
    }

    if (result.error) {
      toast.error('신체 기록 저장 실패', {
        description: result.migrationHint
          ? `${result.error} · ${result.migrationHint}`
          : result.error,
      })
      return false
    }

    setDirty(false)
    onBodySaved?.({
      weightKg: result.savedWeightKg ?? weight,
      deltaKg: result.weightDeltaKg ?? null,
      heightCm: result.savedHeightCm ?? heightCm,
      maxSpeedKmh: result.savedMaxSpeedKmh ?? maxSpeedKmh ?? null,
    })

    invalidateLessonCompletionInsight(memberId, lessonDate)
    try {
      const refreshed = await loadLessonCompletionInsight(memberId, lessonDate, {
        force: true,
      })
      if (!refreshed.error) setRecords(refreshed.records)
    } catch {
      // 저장은 끝났으므로 그래프 갱신 실패는 종료를 막지 않는다.
    }
    return true
  }

  useImperativeHandle(ref, () => ({ savePending }), [
    dirty,
    weightDraft,
    heightDraft,
    speedDraft,
    memberId,
    lessonDate,
    onBodySaved,
  ])

  return (
    <div
      className={cn(
        'flex h-full min-h-0 flex-col gap-1.5 rounded-xl bg-primary/[0.04] p-1.5 sm:gap-2 sm:p-2',
        className,
      )}
    >
      <div className="flex shrink-0 items-center gap-2 rounded-lg border border-primary/25 bg-primary/10 px-2.5 py-1.5">
        <p className="min-w-0 flex-1 truncate text-base font-semibold tabular-nums leading-none text-foreground sm:text-lg">
          {formatRemainingPreview(
            resolvedRemaining,
            remainingUnlimited,
            remainingExpiresAt,
          )}
        </p>
        {headerTrailing ? (
          <div className="flex shrink-0 items-center">{headerTrailing}</div>
        ) : null}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <div className="flex items-center gap-1">
            <Label
              htmlFor="completion-weight"
              className="shrink-0 text-[10px] text-muted-foreground"
            >
              체중
            </Label>
            <Input
              id="completion-weight"
              type="number"
              inputMode="decimal"
              step="0.1"
              placeholder="kg"
              value={weightDraft}
              disabled={saving}
              className="h-7 w-[3.75rem] px-1.5 text-xs tabular-nums sm:w-[4.25rem]"
              onChange={(e) => {
                setWeightDraft(e.target.value)
                setDirty(true)
              }}
            />
          </div>
          <div className="flex items-center gap-1">
            <Label
              htmlFor="completion-height"
              className="shrink-0 text-[10px] text-muted-foreground"
            >
              키
            </Label>
            <Input
              id="completion-height"
              type="number"
              inputMode="decimal"
              step="0.1"
              placeholder="cm"
              value={heightDraft}
              disabled={saving}
              className="h-7 w-[3.75rem] px-1.5 text-xs tabular-nums sm:w-[4.25rem]"
              onChange={(e) => {
                setHeightDraft(e.target.value)
                setDirty(true)
              }}
            />
          </div>
          <div className="flex items-center gap-1">
            <Label
              htmlFor="completion-speed"
              className="shrink-0 text-[10px] text-muted-foreground"
            >
              시속
            </Label>
            <Input
              id="completion-speed"
              type="number"
              inputMode="decimal"
              step="0.1"
              placeholder="km/h"
              value={speedDraft}
              disabled={saving}
              className="h-7 w-[3.75rem] px-1.5 text-xs tabular-nums sm:w-[4.25rem]"
              onChange={(e) => {
                setSpeedDraft(e.target.value)
                setDirty(true)
              }}
            />
          </div>
        </div>
      </div>

      {chartError ? (
        <div className="flex shrink-0 items-center justify-end gap-1.5">
          <span className="text-[10px] text-muted-foreground">
            정보를 불러오지 못했습니다. 서명은 그대로 진행할 수 있습니다.
          </span>
          <button
            type="button"
            className="text-[10px] font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => loadInsight(true)}
          >
            다시 불러오기
          </button>
        </div>
      ) : chartPending ? (
        <p className="shrink-0 text-right text-[10px] text-muted-foreground">
          수업권·신체정보 불러오는 중
        </p>
      ) : null}
      <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2">
          <MiniMetric
            title="체중"
            latest={
              latest ? `${formatBodyMetric(latest.weightKg)}kg` : '-'
            }
            delta={formatWeightDeltaInParens(weightDelta)}
            deltaClassName={weightDeltaTextClass(weightDelta)}
            points={weightPoints}
            metricKey="weight"
            metricLabel="체중"
            unit="kg"
            formatValue={(v) => `${formatBodyMetric(v)}kg`}
          />
          <MiniMetric
            title="키"
            latest={
              latest?.heightCm != null
                ? `${formatBodyMetric(latest.heightCm)}cm`
                : '-'
            }
            delta={formatHeightDeltaInParens(heightDelta)}
            deltaClassName={heightDeltaTextClass(heightDelta)}
            points={heightPoints}
            metricKey="height"
            metricLabel="키"
            unit="cm"
            formatValue={(v) => `${formatBodyMetric(v)}cm`}
          />
          <MiniMetric
            title="BMI"
            latest={latest?.bmi != null ? latest.bmi.toFixed(1) : '-'}
            points={bmiPoints}
            metricKey="bmi"
            metricLabel="BMI"
            formatValue={(v) => v.toFixed(1)}
          />
          <MiniMetric
            title="최대시속"
            latest={
              latest?.maxSpeedKmh != null ? `${latest.maxSpeedKmh}` : '-'
            }
            points={speedPoints}
            metricKey="maxSpeed"
            metricLabel="시속"
            unit=""
            formatValue={(v) => String(v)}
            staffOnly
          />
      </div>
    </div>
  )
})

function MiniMetric({
  title,
  latest,
  delta,
  deltaClassName,
  points,
  metricKey,
  metricLabel,
  unit,
  formatValue,
  staffOnly,
}: {
  title: string
  latest: string
  delta?: string | null
  deltaClassName?: string
  points: Array<{ date: string; label: string; value: number }>
  metricKey: string
  metricLabel: string
  unit?: string
  formatValue?: (value: number) => string
  staffOnly?: boolean
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-col rounded-lg border border-border/70 bg-background/60 p-2">
      <div className="flex shrink-0 items-baseline justify-between gap-1">
        <p className="text-[11px] font-medium text-muted-foreground">
          {title}
          {staffOnly ? (
            <span className="ml-1 text-[9px] text-muted-foreground/70">내부</span>
          ) : null}
        </p>
        <p className="truncate text-sm font-semibold tabular-nums sm:text-base">
          {latest}
          {delta ? (
            <span className={cn('ml-1', deltaClassName)}>{delta}</span>
          ) : null}
        </p>
      </div>
      {points.length >= 2 ? (
        <MemberBodyMetricChart
          points={points}
          metricKey={metricKey}
          metricLabel={metricLabel}
          unit={unit}
          formatValue={formatValue}
          showPreviousDelta
          className="mt-1 min-h-[4.5rem] w-full flex-1 !aspect-auto"
        />
      ) : (
        <p className="mt-2 flex flex-1 items-center justify-center py-3 text-center text-[10px] text-muted-foreground">
          기록 부족
        </p>
      )}
    </div>
  )
}

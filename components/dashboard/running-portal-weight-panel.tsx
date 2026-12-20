'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { CarbCalculator } from '@/components/carb-calculator/carb-calculator'
import { MemberBodyWeightChart } from '@/components/members/member-body-weight-chart'
import { BodyMetricInput } from '@/components/ui/body-metric-input'
import { Button } from '@/components/ui/button'
import {
  addMemberBodyRecord,
  getRunningPortalWeightBoard,
  saveMemberTargetWeight,
  type RunningPortalWeightBoard,
} from '@/lib/actions/member-body-records'
import { getKstDateKey } from '@/lib/member-backup/kst-date'
import { formatBodyMetric, roundBodyMetric } from '@/lib/member-utils'

function chartLabel(dateKey: string) {
  const [, month, day] = dateKey.split('-')
  return `${Number(month)}/${Number(day)}`
}

function goalMessage(currentKg: number | null, targetKg: number | null): string | null {
  if (currentKg == null || targetKg == null) return null
  const delta = Math.round((targetKg - currentKg) * 10) / 10
  if (Math.abs(delta) < 0.05) return '목표 체중에 도달했어요!'
  if (delta < 0) return `목표까지 ${delta.toFixed(1)}kg 남았어요!`
  return `목표까지 +${delta.toFixed(1)}kg 남았어요!`
}

export function RunningPortalWeightPanel({
  memberId,
  profileHeightCm,
  readOnly = false,
  bodyHref,
}: {
  memberId: string
  profileHeightCm?: number | null
  readOnly?: boolean
  bodyHref: string
}) {
  const [board, setBoard] = useState<RunningPortalWeightBoard | null>(null)
  const [weightInput, setWeightInput] = useState('')
  const [targetInput, setTargetInput] = useState('')
  const [savingWeight, setSavingWeight] = useState(false)
  const [savingTarget, setSavingTarget] = useState(false)
  const [weightRevision, setWeightRevision] = useState(0)

  useEffect(() => {
    let cancelled = false
    void getRunningPortalWeightBoard(memberId).then((next) => {
      if (cancelled || !next) return
      setBoard(next)
      setWeightInput(formatBodyMetric(next.todayWeightKg ?? next.latestWeightKg))
      setTargetInput(formatBodyMetric(next.targetWeightKg))
    })
    return () => {
      cancelled = true
    }
  }, [memberId])

  const chartPoints = useMemo(
    () =>
      (board?.points ?? []).map((point) => ({
        date: point.date,
        label: chartLabel(point.date),
        weight: point.weightKg,
      })),
    [board],
  )

  const message = goalMessage(board?.latestWeightKg ?? null, board?.targetWeightKg ?? null)

  async function recordWeight() {
    const weight = roundBodyMetric(weightInput)
    if (weight == null || weight < 30 || weight > 200) {
      toast.error('체중을 올바르게 입력해 주세요. 예: 74.0')
      return
    }
    setSavingWeight(true)
    const result = await addMemberBodyRecord(memberId, weight, {
      recordedAt: getKstDateKey(),
    })
    setSavingWeight(false)
    if (result.error) {
      toast.error(result.error)
      return
    }
    const next = await getRunningPortalWeightBoard(memberId)
    if (next) {
      setBoard(next)
      setWeightInput(formatBodyMetric(next.todayWeightKg ?? weight))
    }
    setWeightRevision((value) => value + 1)
    toast.success('오늘 체중을 기록했습니다.')
  }

  async function saveTarget() {
    const trimmed = targetInput.trim()
    const target = trimmed ? roundBodyMetric(trimmed) : null
    if (trimmed && (target == null || target < 35 || target > 150)) {
      toast.error('목표 체중은 35–150kg로 입력해 주세요.')
      return
    }
    setSavingTarget(true)
    const result = await saveMemberTargetWeight(memberId, target)
    setSavingTarget(false)
    if (result.error) {
      toast.error(result.migrationHint ? `${result.error} ${result.migrationHint} 을 실행해 주세요.` : result.error)
      return
    }
    setBoard((current) =>
      current
        ? { ...current, targetReady: true, targetWeightKg: result.targetWeightKg ?? null }
        : current,
    )
    setTargetInput(formatBodyMetric(result.targetWeightKg))
    toast.success(target == null ? '목표 체중을 지웠습니다.' : '목표 체중을 저장했습니다.')
  }

  return (
    <div className="space-y-3">
      <CarbCalculator
        embedded
        memberId={memberId}
        profileHeightCm={profileHeightCm}
        syncedWeightKg={board?.latestWeightKg ?? null}
        weightSyncKey={weightRevision}
        syncedTargetWeightKg={board?.targetWeightKg ?? null}
      />

      <section className="rounded-xl border border-primary/25 bg-black/30 p-3 sm:p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.16em] text-primary">WEIGHT</p>
            <h3 className="mt-1 text-base font-semibold text-foreground">내 체중 & 목표</h3>
          </div>
          <Link
            href={bodyHref}
            className="shrink-0 text-right text-[11px] font-medium text-primary hover:underline"
          >
            상세 신체·컨디션 기록 보기 →
          </Link>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="portal-today-weight" className="text-xs font-medium text-foreground">
              오늘 체중 (kg)
            </label>
            <div className="mt-1.5 flex gap-2">
              <BodyMetricInput
                id="portal-today-weight"
                value={weightInput}
                onChange={setWeightInput}
                placeholder="74.0"
                disabled={readOnly || savingWeight}
                className="h-11"
              />
              <Button
                type="button"
                className="h-11 shrink-0"
                disabled={readOnly || savingWeight}
                onClick={() => void recordWeight()}
              >
                기록하기
              </Button>
            </div>
          </div>
          <div>
            <label htmlFor="portal-target-weight" className="text-xs font-medium text-foreground">
              목표 체중 (kg)
            </label>
            <div className="mt-1.5 flex gap-2">
              <BodyMetricInput
                id="portal-target-weight"
                value={targetInput}
                onChange={setTargetInput}
                placeholder="70.0"
                disabled={readOnly || savingTarget || board?.targetReady === false}
                className="h-11"
              />
              <Button
                type="button"
                variant="outline"
                className="h-11 shrink-0"
                disabled={readOnly || savingTarget || board?.targetReady === false}
                onClick={() => void saveTarget()}
              >
                저장
              </Button>
            </div>
          </div>
        </div>

        {board && !board.targetReady ? (
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            목표 체중 설정이 아직 없습니다. Supabase SQL Editor에서 supabase/add-member-target-weight.sql 을
            실행해 주세요.
          </p>
        ) : null}
        {message ? <p className="mt-2 text-sm font-medium text-primary">{message}</p> : null}

        <div className="mt-3">
          <p className="text-xs font-medium text-muted-foreground">최근 체중 추이</p>
          {chartPoints.length > 0 ? (
            <MemberBodyWeightChart points={chartPoints} className="mt-1 h-[168px] w-full" />
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">체중을 기록하면 최근 변화가 여기에 표시됩니다.</p>
          )}
        </div>
      </section>
    </div>
  )
}

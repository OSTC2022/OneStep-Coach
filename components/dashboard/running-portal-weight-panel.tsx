'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CarbCalculator } from '@/components/carb-calculator/carb-calculator'
import { MemberBodyWeightChart } from '@/components/members/member-body-weight-chart'
import {
  addMemberBodyRecord,
  getRunningPortalWeightBoard,
  saveMemberProfileHeight,
  saveMemberTargetWeight,
  type RunningPortalWeightBoard,
} from '@/lib/actions/member-body-records'
import { getKstDateKey } from '@/lib/member-backup/kst-date'

function chartLabel(dateKey: string) {
  const [, month, day] = dateKey.split('-')
  return `${Number(month)}/${Number(day)}`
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
  const [weightRevision, setWeightRevision] = useState(0)

  useEffect(() => {
    let cancelled = false
    void getRunningPortalWeightBoard(memberId).then((next) => {
      if (cancelled || !next) return
      setBoard(next)
      setWeightRevision((value) => value + 1)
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

  async function recordFromBar(input: {
    weightKg: number
    targetWeightKg: number | null
    heightCm: number | null
  }) {
    const weightResult = await addMemberBodyRecord(memberId, input.weightKg, {
      recordedAt: getKstDateKey(),
      heightCm: input.heightCm,
    })
    if (weightResult.error) {
      return {
        error: weightResult.migrationHint
          ? `${weightResult.error} ${weightResult.migrationHint} 을 실행해 주세요.`
          : weightResult.error,
      }
    }

    if (input.heightCm != null) {
      const heightResult = await saveMemberProfileHeight(memberId, input.heightCm)
      if (heightResult.error) return { error: heightResult.error }
    }

    const targetResult = await saveMemberTargetWeight(memberId, input.targetWeightKg)
    if (targetResult.error) {
      return {
        error: targetResult.migrationHint
          ? `${targetResult.error} ${targetResult.migrationHint} 을 실행해 주세요.`
          : targetResult.error,
      }
    }

    const next = await getRunningPortalWeightBoard(memberId)
    if (next) setBoard(next)
    setWeightRevision((value) => value + 1)
    return {}
  }

  return (
    <CarbCalculator
      embedded
      memberId={memberId}
      profileHeightCm={profileHeightCm}
      syncedWeightKg={board?.todayWeightKg ?? board?.latestWeightKg ?? null}
      weightSyncKey={weightRevision}
      syncedTargetWeightKg={board?.targetWeightKg ?? null}
      recordDisabled={readOnly}
      onRecord={readOnly ? undefined : recordFromBar}
      afterCoach={
        <section className="mt-4 rounded-xl border border-primary/25 bg-black/30 p-3 sm:p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-primary">WEIGHT</p>
              <h3 className="mt-1 text-base font-semibold text-foreground">최근 체중 추이</h3>
            </div>
            <Link
              href={bodyHref}
              className="shrink-0 text-right text-[11px] font-medium text-primary hover:underline"
            >
              상세 신체·컨디션 기록 보기 →
            </Link>
          </div>
          {chartPoints.length > 0 ? (
            <MemberBodyWeightChart points={chartPoints} className="mt-2 h-[168px] w-full" />
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">체중을 기록하면 최근 변화가 여기에 표시됩니다.</p>
          )}
          {board && !board.targetReady ? (
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              목표 체중 설정이 아직 없습니다. Supabase SQL Editor에서 supabase/add-member-target-weight.sql 을
              실행해 주세요.
            </p>
          ) : null}
        </section>
      }
    />
  )
}

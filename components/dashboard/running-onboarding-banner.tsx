'use client'

import { useEffect, useState } from 'react'
import { Check, Watch } from 'lucide-react'
import { toast } from 'sonner'
import {
  getRunningOnboardingStatus,
  saveRunningWeeklyGoal,
  type RunningOnboardingStatus,
} from '@/lib/actions/running-onboarding'
import { useRunningPortalTab } from '@/components/dashboard/running-portal-segment-tabs'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export function RunningOnboardingBanner({ memberId }: { memberId: string }) {
  const { setTab } = useRunningPortalTab()
  const [status, setStatus] = useState<RunningOnboardingStatus | null>(null)
  const [goalOpen, setGoalOpen] = useState(false)
  const [weeklyKm, setWeeklyKm] = useState('20')
  const [saving, setSaving] = useState(false)

  const reload = () => {
    void getRunningOnboardingStatus(memberId).then(setStatus)
  }

  useEffect(() => {
    let cancelled = false
    void getRunningOnboardingStatus(memberId).then((next) => {
      if (!cancelled) setStatus(next)
    })
    return () => {
      cancelled = true
    }
  }, [memberId])

  if (!status) return null

  const steps = [
    {
      key: 'garmin',
      done: status.garminConnected,
      title: '가민 시계 연동하기',
      action: status.canAct ? '연동하기' : '미연동',
      onClick: () => {
        if (!status.canAct) return
        window.location.href = `/api/garmin/connect?return=${encodeURIComponent('/dashboard/running-portal')}`
      },
    },
    {
      key: 'shoes',
      done: status.shoeCount > 0,
      title: '내 러닝화 등록하기',
      action: '러닝화 등록',
      onClick: () => setTab('gear'),
    },
    {
      key: 'goal',
      done: status.goalReady,
      title: '목표 대회 또는 주간 목표 거리 설정하기',
      action: '목표 설정',
      onClick: () => setGoalOpen(true),
    },
  ] as const

  const doneCount = steps.filter((step) => step.done).length
  if (doneCount === steps.length) return null

  return (
    <>
      <section className="rounded-2xl border border-[#A3E635]/30 bg-[#0A0F14] px-4 py-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.18em] text-[#A3E635]">START HERE</p>
            <h2 className="mt-1 text-base font-bold text-white">시작하기 3단계</h2>
          </div>
          <p className="text-xs font-semibold text-[#A3E635]">{doneCount}/3 완료</p>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-[#A3E635]"
            style={{ width: `${(doneCount / 3) * 100}%` }}
          />
        </div>
        <ul className="mt-3 space-y-2">
          {steps.map((step, index) => (
            <li
              key={step.key}
              className="flex items-center gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5"
            >
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                  step.done ? 'bg-[#A3E635] text-[#0A0F14]' : 'bg-white/10 text-white/70',
                )}
              >
                {step.done ? <Check className="h-3.5 w-3.5" /> : index + 1}
              </span>
              <p className="min-w-0 flex-1 text-sm font-medium text-white">{step.title}</p>
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                {step.done ? (
                  <span className="text-[11px] font-semibold text-[#A3E635]">완료</span>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 bg-[#A3E635] px-2.5 text-[11px] font-bold text-[#0A0F14] hover:bg-[#A3E635]/90"
                    disabled={step.key === 'garmin' && !status.canAct}
                    onClick={step.onClick}
                  >
                    {step.key === 'garmin' ? <Watch className="mr-1 h-3.5 w-3.5" /> : null}
                    {step.action}
                  </Button>
                )}
                {step.key === 'garmin' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 border-[#FC4C02]/60 px-2 text-[11px] font-bold text-[#FC4C02] hover:bg-[#FC4C02]/10"
                    disabled={!status.canAct}
                    onClick={() => {
                      if (!status.canAct) return
                      window.location.href = `/api/strava/connect?return=${encodeURIComponent('/dashboard/running-portal')}`
                    }}
                  >
                    Strava 연동 (애플·갤럭시·NRC)
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <Dialog open={goalOpen} onOpenChange={setGoalOpen}>
        <DialogContent className="border-[#A3E635]/25 bg-[#0A0F14] text-white sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>목표 설정</DialogTitle>
          </DialogHeader>
          <p className="text-sm leading-relaxed text-white/70">
            주간 목표 거리를 저장하거나, 대회 일정에서 목표 대회를 신청하면 이 단계가 완료됩니다.
          </p>
          {status.goalLabel ? (
            <p className="text-xs font-semibold text-[#A3E635]">현재 목표 · {status.goalLabel}</p>
          ) : null}
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-white/60">주간 목표 거리 (km)</span>
            <Input
              value={weeklyKm}
              onChange={(event) => setWeeklyKm(event.target.value)}
              inputMode="decimal"
              className="border-white/15 bg-white/5 text-white"
            />
          </label>
          <Button
            type="button"
            className="h-11 w-full bg-[#A3E635] font-bold text-[#0A0F14] hover:bg-[#A3E635]/90"
            disabled={saving}
            onClick={() => {
              setSaving(true)
              void saveRunningWeeklyGoal(memberId, Number(weeklyKm))
                .then((result) => {
                  if (!result.ok) {
                    toast.error(result.message)
                    return
                  }
                  toast.success('주간 목표를 저장했습니다.')
                  setGoalOpen(false)
                  reload()
                })
                .finally(() => setSaving(false))
            }}
          >
            주간 목표 저장
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full border-white/15 bg-transparent text-white hover:bg-white/10 hover:text-white"
            onClick={() => {
              setGoalOpen(false)
              window.dispatchEvent(new CustomEvent('onestep:open-portal-menu', { detail: 'marathon' }))
              document.getElementById('portal-marathon-menu')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }}
          >
            대회 일정에서 목표 대회 신청
          </Button>
        </DialogContent>
      </Dialog>
    </>
  )
}

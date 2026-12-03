'use client'

import { useMemo, useState } from 'react'
import { ADJUSTMENT_LABELS } from '@/lib/adaptive-coaching/condition'
import { formatDuration } from '@/lib/adaptive-coaching/format'
import { buildDashboardStats, HEALTH_LABELS } from '@/lib/adaptive-coaching/health'
import { mondayOf, diffDays } from '@/lib/adaptive-coaching/format'
import type { MemberHealth } from '@/lib/adaptive-coaching/types'
import type { AcCtx } from './context'
import { HealthBadge, Panel, StatCard, Tag } from './shared'
import { cn } from '@/lib/utils'

export function DashboardTab({ ctx }: { ctx: AcCtx }) {
  const { overviews, schedules, logs, outbox, today } = ctx
  const [filter, setFilter] = useState<MemberHealth | 'all'>('all')

  const todayIdx = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const stats = useMemo(
    () =>
      buildDashboardStats({
        overviews,
        schedules: schedules.filter((s) => s.weekStart === mondayOf(today)),
        logs,
        outbox,
        today,
        todayDayIndex: todayIdx,
      }),
    [overviews, schedules, logs, outbox, today, todayIdx],
  )

  const rows = overviews.filter((o) => filter === 'all' || o.health === filter)
  const order: Record<MemberHealth, number> = { red: 0, yellow: 1, gray: 2, green: 3 }
  rows.sort((a, b) => order[a.health] - order[b.health])

  const filters: { id: MemberHealth | 'all'; label: string }[] = [
    { id: 'all', label: `전체 ${stats.totalMembers}` },
    { id: 'red', label: `${HEALTH_LABELS.red} ${stats.health.red}` },
    { id: 'yellow', label: `${HEALTH_LABELS.yellow} ${stats.health.yellow}` },
    { id: 'gray', label: `${HEALTH_LABELS.gray} ${stats.health.gray}` },
    { id: 'green', label: `${HEALTH_LABELS.green} ${stats.health.green}` },
  ]

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-5">
        <StatCard label="전체 회원" value={stats.totalMembers} hint="Mock 회원" />
        <StatCard
          label="오늘 예정 / 완료"
          value={`${stats.todayPlanned} / ${stats.todayCompleted}`}
          hint="이번 주 승인·초안 스케줄 기준"
        />
        <StatCard
          label="주간 평균 수행률"
          value={stats.avgWeeklyCompletionPct == null ? '—' : `${stats.avgWeeklyCompletionPct}%`}
          hint="최근 7일 기록이 있는 회원"
        />
        <StatCard
          label="평균 주간 거리"
          value={stats.avgWeeklyKm == null ? '—' : `${stats.avgWeeklyKm}km`}
          hint="최근 7일"
        />
        <StatCard label="훈련 기록 없음(14일)" value={stats.unregistered} tone={stats.unregistered ? 'warn' : 'default'} />
        <StatCard label="강도 조정 대상" value={stats.adjustTargets} tone={stats.adjustTargets ? 'warn' : 'default'} />
        <StatCard label="통증 보고" value={stats.painReports} tone={stats.painReports ? 'danger' : 'default'} />
        <StatCard label="코치 확인 필요" value={stats.coachReview} tone={stats.coachReview ? 'danger' : 'default'} />
        <StatCard label="대회 준비 중 (20주 이내)" value={stats.upcomingRaces} tone="good" />
        <StatCard
          label="카톡 미리보기/발송대기"
          value={`${stats.messagePreview.scheduled}건`}
          hint={`Mock 발송 ${stats.messagePreview.sentMock} · 실패 ${stats.messagePreview.failed} · 초안 ${stats.messagePreview.draft}`}
        />
      </div>

      <Panel
        title="회원 상태"
        description="초록=정상 / 노랑=조정 검토 / 빨강=코치 확인 / 회색=데이터 부족. 통증·무리한 목표·기록 부재 등은 자동으로 확정하지 않고 코치 확인 대상으로 분류합니다."
        actions={
          <div className="flex flex-wrap gap-1">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  'rounded-md border px-2 py-1 text-xs transition',
                  filter === f.id ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-muted/50',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">회원</th>
                <th className="pr-3 font-medium">상태</th>
                <th className="pr-3 font-medium">기록 수준</th>
                <th className="pr-3 font-medium">훈련량</th>
                <th className="pr-3 font-medium">5K 환산</th>
                <th className="pr-3 font-medium">조정 제안</th>
                <th className="font-medium">사유</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => {
                const fiveK = o.pace.ok ? formatDuration(o.pace.table.fiveKEquivalentSec) : '—'
                const raceDays = o.member.goal.raceDate ? diffDays(o.member.goal.raceDate, today) : null
                return (
                  <tr key={o.member.id} className="border-b border-border/60 align-top">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{o.member.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {o.member.group ?? '—'} · {o.member.goal.event ?? '목표 미설정'}
                        {raceDays != null && raceDays >= 0 ? ` · D-${raceDays}` : ''}
                      </div>
                    </td>
                    <td className="pr-3">
                      <HealthBadge health={o.health} />
                    </td>
                    <td className="pr-3">
                      {o.classification.recordLevel ? <Tag tone="info">{o.classification.recordLevel}</Tag> : <Tag>미분류</Tag>}
                      {o.classification.locked && <Tag tone="warn">고정</Tag>}
                    </td>
                    <td className="pr-3 text-xs">{o.classification.volumeLevel ?? '—'}</td>
                    <td className="pr-3 tabular-nums">{fiveK}</td>
                    <td className="pr-3 text-xs">{ADJUSTMENT_LABELS[o.analysis.status]}</td>
                    <td className="max-w-[320px] text-xs text-muted-foreground">
                      {o.healthReasons.length ? o.healthReasons.slice(0, 3).join(' · ') : '특이사항 없음'}
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-muted-foreground">
                    해당 상태의 회원이 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}

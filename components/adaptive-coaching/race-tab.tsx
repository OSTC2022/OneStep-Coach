'use client'

import { useState } from 'react'
import { diffDays, formatDuration, formatPace, formatPaceRange } from '@/lib/adaptive-coaching/format'
import { buildSimpleMessage } from '@/lib/adaptive-coaching/messaging'
import { computeRacePace, EVENT_DISTANCE_M } from '@/lib/adaptive-coaching/pace'
import { phaseOnDate } from '@/lib/adaptive-coaching/phases'
import type { TrainingPhase } from '@/lib/adaptive-coaching/types'
import { cn } from '@/lib/utils'
import type { AcCtx } from './context'
import { queueMessage } from './outbox'
import { HealthBadge, Notice, Panel, SmallButton, Tag } from './shared'

const PHASE_STYLE: Record<TrainingPhase, string> = {
  Base: 'bg-sky-500/20 border-sky-500/40',
  Build: 'bg-emerald-500/20 border-emerald-500/40',
  Specific: 'bg-lime-500/20 border-lime-500/40',
  Peak: 'bg-orange-500/20 border-orange-500/40',
  Taper: 'bg-violet-500/20 border-violet-500/40',
  Race: 'bg-red-500/30 border-red-500/60',
  Recovery: 'bg-zinc-500/20 border-zinc-500/40',
}

export function RaceTab({ ctx }: { ctx: AcCtx }) {
  const { overviews, today, outbox, setOutbox } = ctx
  const racers = overviews.filter((o) => o.member.goal.raceDate)
  const [selected, setSelected] = useState(racers[0]?.member.id ?? '')
  const [note, setNote] = useState('')
  const o = racers.find((r) => r.member.id === selected) ?? racers[0]

  const queue = (kind: 'race_dday' | 'race_pace_strategy' | 'race_checklist' | 'post_race_recovery') => {
    if (!o) return
    const { member } = o
    const raceName = member.goal.raceName ?? '대회'
    const days = member.goal.raceDate ? diffDays(member.goal.raceDate, today) : 0
    const paceStr = (() => {
      const dist = member.goal.event ? EVENT_DISTANCE_M[member.goal.event] : undefined
      const p = dist && member.goal.goalTimeSec ? computeRacePace(dist, member.goal.goalTimeSec) : null
      return p ? `${formatPace(p.paceSecPerKm)}/km` : '—'
    })()
    const values: Record<string, string> = {
      '#{대회명}': raceName,
      '#{D-DAY}': `D-${days}`,
      '#{대회일}': member.goal.raceDate ?? '—',
      '#{목표기록}': formatDuration(member.goal.goalTimeSec),
      '#{레이스페이스}': paceStr,
      '#{준비물}': '러닝화, 배번, 에너지젤, 모자, 여벌 옷',
      '#{회복안내}': '대회 후 2주간 회복 훈련(Recovery) 위주로 진행합니다.',
    }
    const built = buildSimpleMessage({ kind, memberName: member.name, values })
    const res = queueMessage({
      outbox,
      kind,
      memberId: member.id,
      memberName: member.name,
      dateKey: `${member.goal.raceDate}:${kind}`,
      scheduledAt: new Date().toISOString(),
      built,
    })
    setOutbox(res.outbox)
    setNote(res.duplicate ? '이미 같은 메시지가 큐에 있어 중복 추가하지 않았습니다.' : '카톡 미리보기 큐(초안)에 추가했습니다. 실제 발송되지 않습니다.')
  }

  if (!o) {
    return (
      <Panel>
        <p className="text-sm text-muted-foreground">대회일이 설정된 회원이 없습니다. 회원 관리에서 목표 대회일을 입력하세요.</p>
      </Panel>
    )
  }

  const plan = o.race
  const g = o.member.goal
  const dist = g.event ? EVENT_DISTANCE_M[g.event] : undefined
  const racePace = dist && g.goalTimeSec ? computeRacePace(dist, g.goalTimeSec) : null
  const currentPhase = plan ? phaseOnDate(plan, today) : null

  return (
    <div className="space-y-4">
      <Panel title="대회 준비 회원">
        <div className="flex flex-wrap gap-2">
          {racers.map((r) => (
            <button
              key={r.member.id}
              type="button"
              onClick={() => setSelected(r.member.id)}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition',
                r.member.id === o.member.id ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/50',
              )}
            >
              {r.member.name}
              <span className="text-[11px] text-muted-foreground">{r.member.goal.event}</span>
            </button>
          ))}
        </div>
      </Panel>

      <Panel title={`${o.member.name} · ${g.raceName ?? '대회'}`} actions={<HealthBadge health={o.health} />}>
        {plan ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-sm">
              <Tag tone="info">{g.event}</Tag>
              <Tag>대회일 {plan.raceDate}</Tag>
              <Tag tone="good">D-{diffDays(plan.raceDate, today)}</Tag>
              <Tag>남은 {plan.weeksUntilRace}주</Tag>
              <Tag>계획 {plan.planWeeks}주</Tag>
              {currentPhase && <Tag tone="warn">현재 주기 {currentPhase}</Tag>}
              {plan.compressed && <Tag tone="danger">압축 계획</Tag>}
            </div>

            <div>
              <div className="mb-1 text-xs text-muted-foreground">훈련 주기 타임라인 (개별 대회일 기준)</div>
              <div className="flex flex-wrap gap-1.5">
                {[...plan.weeks, ...plan.recoveryWeeks].map((w) => (
                  <div
                    key={w.index}
                    className={cn(
                      'min-w-[74px] rounded-md border px-2 py-1 text-center text-[11px]',
                      PHASE_STYLE[w.phase],
                      currentPhase && w.weekStart === ctxMonday(today) && 'ring-2 ring-primary',
                    )}
                  >
                    <div className="font-semibold">{w.phase}</div>
                    <div className="text-muted-foreground">{w.weekStart.slice(5)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1 rounded-lg border border-border p-3 text-sm">
                <div className="text-xs font-semibold">목표 기록·레이스 페이스</div>
                <div>목표 {formatDuration(g.goalTimeSec)}</div>
                <div>
                  레이스 페이스{' '}
                  <span className="font-bold text-primary tabular-nums">{racePace ? `${formatPace(racePace.paceSecPerKm)}/km` : '—'}</span>
                </div>
                {o.pace.ok && (
                  <div className="text-xs text-muted-foreground">
                    현재 능력 기준 마라톤 훈련 페이스 {formatPaceRange(o.pace.table.zones.marathon)} · 5K 환산 {formatDuration(o.pace.table.fiveKEquivalentSec)}
                  </div>
                )}
              </div>
              <div className="space-y-1 rounded-lg border border-border p-3 text-sm">
                <div className="text-xs font-semibold">준비도 평가</div>
                <Tag tone={plan.feasibility.level === 'ok' ? 'good' : plan.feasibility.level === 'caution' ? 'warn' : 'danger'}>
                  {plan.feasibility.level === 'ok' ? '진행 가능' : plan.feasibility.level === 'caution' ? '주의' : '코치 확인 필요'}
                </Tag>
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                  {plan.feasibility.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            </div>

            {plan.feasibility.level === 'review' && (
              <Notice tone="danger">무리한 목표이거나 준비 기간이 부족해 자동 확정하지 않았습니다. 코치가 목표 또는 계획을 조정해 주세요.</Notice>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <SmallButton onClick={() => queue('race_dday')}>D-DAY 안내 미리보기 추가</SmallButton>
              <SmallButton onClick={() => queue('race_pace_strategy')}>페이스 전략 추가</SmallButton>
              <SmallButton onClick={() => queue('race_checklist')}>준비물 추가</SmallButton>
              <SmallButton onClick={() => queue('post_race_recovery')}>대회 후 회복 안내 추가</SmallButton>
            </div>
            {note && <Notice>{note}</Notice>}
          </div>
        ) : (
          <Notice tone="warn">대회일이 이미 지났거나 계산할 수 없습니다.</Notice>
        )}
      </Panel>
    </div>
  )
}

function ctxMonday(date: string) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

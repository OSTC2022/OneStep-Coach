'use client'

import { useState } from 'react'
import { ADJUSTMENT_LABELS } from '@/lib/adaptive-coaching/condition'
import { WORKOUT_TYPES } from '@/lib/adaptive-coaching/types'
import type { TrainingLog, WorkoutType } from '@/lib/adaptive-coaching/types'
import type { AcCtx } from './context'
import { CheckRow, Field, HealthBadge, MemberSelect, NativeSelect, NumInput, Notice, Panel, SmallButton, Tag } from './shared'

export function ConditionTab({ ctx }: { ctx: AcCtx }) {
  const { members, overviews, decisions, setDecisions, setLogs, today } = ctx
  const [memberId, setMemberId] = useState(members[0]?.id ?? '')
  const o = overviews.find((x) => x.member.id === memberId)

  const [planned, setPlanned] = useState<WorkoutType>('EASY RUN')
  const [completed, setCompleted] = useState(true)
  const [km, setKm] = useState<number | undefined>()
  const [min, setMin] = useState<number | undefined>()
  const [rpe, setRpe] = useState<number | undefined>()
  const [hr, setHr] = useState<number | undefined>()
  const [fatigue, setFatigue] = useState<number | undefined>()
  const [soreness, setSoreness] = useState<number | undefined>()
  const [sleep, setSleep] = useState<number | undefined>()
  const [pain, setPain] = useState(false)
  const [saved, setSaved] = useState('')

  const addLog = () => {
    const log: TrainingLog = {
      id: `${memberId}-in-${Date.now().toString(36)}`,
      memberId,
      date: today,
      planned,
      completed,
      distanceKm: completed ? km : undefined,
      durationMin: completed ? min : undefined,
      avgPaceSecPerKm: completed && km && min ? (min * 60) / km : undefined,
      avgHr: hr,
      rpe,
      fatigue,
      soreness,
      sleepHours: sleep,
      pain: pain || undefined,
    }
    setLogs((prev) => [...prev, log])
    setSaved('오늘 기록을 추가했습니다. (이 브라우저에만 저장, 분석에 즉시 반영)')
  }

  const proposals = overviews.filter((x) => x.analysis.status !== 'maintain')

  const decide = (memberIdArg: string, decision: 'approved' | 'rejected') => {
    const target = overviews.find((x) => x.member.id === memberIdArg)
    if (!target) return
    setDecisions((prev) => [
      ...prev.filter((d) => !(d.memberId === memberIdArg && d.status === target.analysis.status)),
      {
        memberId: memberIdArg,
        status: target.analysis.status,
        decision,
        decidedAt: new Date().toISOString(),
        reasons: target.analysis.reasons,
      },
    ])
  }

  return (
    <div className="space-y-4">
      <Panel title="자동 조정 제안" description="시스템은 제안만 하며, 코치가 승인해야 확정됩니다. 수행률이 높다는 이유만으로 강도를 올리지 않습니다.">
        {proposals.length === 0 ? (
          <p className="text-sm text-muted-foreground">조정이 필요한 회원이 없습니다.</p>
        ) : (
          <div className="space-y-2">
            {proposals.map((p) => {
              const d = decisions.find((x) => x.memberId === p.member.id && x.status === p.analysis.status)
              return (
                <div key={p.member.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border p-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{p.member.name}</span>
                      <HealthBadge health={p.health} />
                      <Tag tone="warn">{ADJUSTMENT_LABELS[p.analysis.status]}</Tag>
                      {p.analysis.blockHighIntensity && <Tag tone="danger">고강도 보류</Tag>}
                    </div>
                    <ul className="list-disc pl-4 text-xs text-muted-foreground">
                      {p.analysis.signals.map((s) => (
                        <li key={s.code} className={s.severity === 'danger' ? 'text-red-300' : s.severity === 'warn' ? 'text-yellow-200/90' : ''}>
                          {s.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex items-center gap-2">
                    {d ? (
                      <Tag tone={d.decision === 'approved' ? 'good' : 'default'}>{d.decision === 'approved' ? '승인됨' : '거절됨'}</Tag>
                    ) : (
                      <>
                        <SmallButton variant="primary" onClick={() => decide(p.member.id, 'approved')}>승인</SmallButton>
                        <SmallButton variant="danger" onClick={() => decide(p.member.id, 'rejected')}>거절</SmallButton>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      <Panel title="오늘 훈련 결과·컨디션 입력" description="입력하면 위 분석이 즉시 다시 계산됩니다. 비워 둔 값은 0이 아니라 '미입력'으로 취급합니다.">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="회원">
            <MemberSelect members={members} value={memberId} onChange={setMemberId} />
          </Field>
          <Field label="계획 훈련">
            <NativeSelect value={planned} options={WORKOUT_TYPES} onChange={(v) => v && setPlanned(v)} />
          </Field>
          <CheckRow label="수행 완료" checked={completed} onChange={setCompleted} />
          <CheckRow label="통증 있음" checked={pain} onChange={setPain} />
        </div>
        <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-8">
          <Field label="거리(km)"><NumInput value={km} step={0.1} onChange={setKm} /></Field>
          <Field label="시간(분)"><NumInput value={min} onChange={setMin} /></Field>
          <Field label="RPE"><NumInput value={rpe} min={0} max={10} onChange={setRpe} /></Field>
          <Field label="평균 심박"><NumInput value={hr} onChange={setHr} /></Field>
          <Field label="피로도"><NumInput value={fatigue} min={0} max={10} onChange={setFatigue} /></Field>
          <Field label="근육통"><NumInput value={soreness} min={0} max={10} onChange={setSoreness} /></Field>
          <Field label="수면(시간)"><NumInput value={sleep} step={0.5} onChange={setSleep} /></Field>
        </div>
        <div className="flex items-center gap-2">
          <SmallButton variant="primary" onClick={addLog}>오늘 기록 추가</SmallButton>
          {saved && <span className="text-xs text-muted-foreground">{saved}</span>}
        </div>
      </Panel>

      {o && (
        <Panel title={`${o.member.name} 상세 분석`}>
          <div className="flex flex-wrap gap-2">
            <HealthBadge health={o.health} />
            <Tag tone="warn">{ADJUSTMENT_LABELS[o.analysis.status]}</Tag>
          </div>
          {o.analysis.signals.length === 0 ? (
            <p className="text-sm text-muted-foreground">감지된 위험 신호가 없습니다.</p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {o.analysis.signals.map((s) => (
                <li key={s.code}>{s.message}</li>
              ))}
            </ul>
          )}
          {o.healthReasons.length > 0 && <Notice>{o.healthReasons.join(' · ')}</Notice>}
        </Panel>
      )}
    </div>
  )
}

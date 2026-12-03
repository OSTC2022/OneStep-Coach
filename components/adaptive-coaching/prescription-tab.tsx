'use client'

import { useMemo, useState } from 'react'
import { classifyMember } from '@/lib/adaptive-coaching/classification'
import { prescribeWorkout, summarizeWorkout } from '@/lib/adaptive-coaching/engine'
import { formatDuration, formatPace, formatPaceRange } from '@/lib/adaptive-coaching/format'
import { computePaceTable, computeRacePace, EVENT_DISTANCE_M } from '@/lib/adaptive-coaching/pace'
import {
  PACE_ZONE_KEYS,
  PACE_ZONE_LABELS,
  RECORD_LEVELS,
  TRAINING_PHASES,
  VOLUME_LEVELS,
} from '@/lib/adaptive-coaching/types'
import type {
  MemberProfile,
  PaceMethod,
  PersonalWorkout,
  RecordLevel,
  TrainingPhase,
  VolumeLevel,
} from '@/lib/adaptive-coaching/types'
import type { AcCtx } from './context'
import { DurationInput, Field, MemberSelect, NativeSelect, Notice, Panel, Tag } from './shared'

export function PrescriptionTab({ ctx }: { ctx: AcCtx }) {
  const { members, templates, logs, settings, today } = ctx
  const [memberId, setMemberId] = useState(members[0]?.id ?? '')
  const [templateId, setTemplateId] = useState(templates.find((t) => t.id === 't-int-1000')?.id ?? templates[0]?.id ?? '')
  const [phase, setPhase] = useState<TrainingPhase | ''>('Build')
  const [method, setMethod] = useState<PaceMethod>(settings.paceMethod)
  const [sim5k, setSim5k] = useState<number | undefined>()
  const [sim10k, setSim10k] = useState<number | undefined>()
  const [simLevel, setSimLevel] = useState<RecordLevel | undefined>()
  const [simVolume, setSimVolume] = useState<VolumeLevel | undefined>()

  const base = members.find((m) => m.id === memberId)
  const template = templates.find((t) => t.id === templateId)

  const simMember = useMemo<MemberProfile | undefined>(() => {
    if (!base) return undefined
    const hasSim = sim5k != null || sim10k != null
    return {
      ...base,
      records: {
        ...base.records,
        ...(sim5k != null ? { pb5kSec: sim5k } : {}),
        ...(sim10k != null ? { pb10kSec: sim10k } : {}),
      },
      // 시뮬레이션 기록을 입력하면 오래된/다른 최근 기록이 우선되지 않도록 제외
      recentRace: hasSim ? undefined : base.recentRace,
      override:
        simLevel || simVolume
          ? { ...base.override, recordLevel: simLevel ?? base.override?.recordLevel, volumeLevel: simVolume ?? base.override?.volumeLevel, locked: true }
          : base.override,
    }
  }, [base, sim5k, sim10k, simLevel, simVolume])

  const memberLogs = useMemo(() => logs.filter((l) => l.memberId === memberId), [logs, memberId])

  const result = useMemo(() => {
    if (!simMember || !template) return null
    const ph = phase || null
    const settingsWithMethod = { ...settings, paceMethod: method }
    const classification = classifyMember(simMember, memberLogs, settingsWithMethod, today)
    const pace = computePaceTable(simMember, settingsWithMethod, today, method)
    const workout = prescribeWorkout(template, {
      member: simMember,
      logs: memberLogs,
      settings: settingsWithMethod,
      today,
      phase: ph,
    })
    const byLevel = RECORD_LEVELS.map((lv) => {
      const m: MemberProfile = {
        ...simMember,
        override: { ...simMember.override, recordLevel: lv, volumeLevel: simMember.override?.volumeLevel ?? classification.volumeLevel ?? 'MEDIUM VOLUME', locked: true },
      }
      return { level: lv, workout: prescribeWorkout(template, { member: m, logs: [], settings: settingsWithMethod, today, phase: ph }) }
    })
    return { classification, pace, workout, byLevel }
  }, [simMember, template, phase, method, settings, memberLogs, today])

  const racePace = (() => {
    const g = base?.goal
    if (!g?.event || !g.goalTimeSec) return null
    const dist = EVENT_DISTANCE_M[g.event]
    return dist ? computeRacePace(dist, g.goalTimeSec) : null
  })()

  const resetSim = () => {
    setSim5k(undefined)
    setSim10k(undefined)
    setSimLevel(undefined)
    setSimVolume(undefined)
  }

  return (
    <div className="space-y-4">
      <Panel title="처방 조건" description="회원·훈련·주기를 고르면 개인별 처방이 즉시 계산됩니다. (저장되지 않는 미리보기)">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="회원">
            <MemberSelect members={members} value={memberId} onChange={(id) => { setMemberId(id); resetSim() }} />
          </Field>
          <Field label="훈련 템플릿">
            <NativeSelect
              value={templateId}
              options={templates.map((t) => ({ value: t.id, label: t.name }))}
              onChange={(v) => v && setTemplateId(v)}
            />
          </Field>
          <Field label="훈련 주기">
            <NativeSelect value={phase} placeholder="미지정" options={TRAINING_PHASES} onChange={(v) => setPhase(v ?? '')} />
          </Field>
          <Field label="페이스 계산 방식">
            <NativeSelect
              value={method}
              options={[
                { value: 'onestep', label: '원스텝 배수 방식' },
                { value: 'fitness_index', label: '체력지수 방식 (VDOT 유사)' },
              ]}
              onChange={(v) => v && setMethod(v)}
            />
          </Field>
        </div>
        <div className="rounded-lg border border-dashed border-border p-3">
          <div className="mb-2 text-xs font-semibold">페이스 시뮬레이터 — 기록·수준을 바꿔 결과를 비교 (회원 데이터는 바뀌지 않음)</div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="가상 5K 기록">
              <DurationInput value={sim5k} onChange={setSim5k} />
            </Field>
            <Field label="가상 10K 기록">
              <DurationInput value={sim10k} onChange={setSim10k} />
            </Field>
            <Field label="수준 강제">
              <NativeSelect value={simLevel} placeholder="자동" options={RECORD_LEVELS} onChange={setSimLevel} />
            </Field>
            <Field label="훈련량 강제">
              <NativeSelect value={simVolume} placeholder="자동" options={VOLUME_LEVELS} onChange={setSimVolume} />
            </Field>
          </div>
        </div>
      </Panel>

      {result && template && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="분류">
              <div className="flex flex-wrap gap-2">
                <Tag tone="info">기록 수준 {result.classification.recordLevel ?? '미분류'}</Tag>
                <Tag tone="info">훈련량 {result.classification.volumeLevel ?? '미분류'}</Tag>
                {result.classification.locked && <Tag tone="warn">고정</Tag>}
              </div>
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
                {result.classification.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </Panel>

            <Panel title="현재 능력 기반 훈련 페이스" description="레이스 페이스와는 별개로 계산됩니다.">
              {result.pace.ok ? (
                <>
                  <div className="text-xs text-muted-foreground">{result.pace.table.basis}</div>
                  <div className="flex flex-wrap gap-1.5">
                    <Tag>5K 환산 {formatDuration(result.pace.table.fiveKEquivalentSec)}</Tag>
                    <Tag tone={result.pace.table.confidence === 'high' ? 'good' : result.pace.table.confidence === 'medium' ? 'warn' : 'danger'}>
                      신뢰도 {result.pace.table.confidence}
                    </Tag>
                    {result.pace.table.fitnessIndex != null && <Tag>체력지수 {result.pace.table.fitnessIndex.toFixed(1)}</Tag>}
                  </div>
                  <table className="w-full text-sm">
                    <tbody>
                      {PACE_ZONE_KEYS.map((k) => (
                        <tr key={k} className="border-b border-border/50">
                          <td className="py-1 text-muted-foreground">{PACE_ZONE_LABELS[k]}</td>
                          <td className="py-1 text-right tabular-nums">{formatPaceRange(result.pace.ok ? result.pace.table.zones[k] : undefined)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {result.pace.table.notes.map((n) => (
                    <p key={n} className="text-[11px] text-yellow-300/80">※ {n}</p>
                  ))}
                </>
              ) : (
                <Notice tone="warn">{result.pace.reason}</Notice>
              )}
            </Panel>
          </div>

          <Panel title="개인 처방 결과" description={template.name}>
            <WorkoutCard workout={result.workout} />
          </Panel>

          <Panel title="수준별 비교" description="같은 템플릿을 모든 수준에 적용했을 때 (현재 선택 회원의 기록 기준)">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 font-medium">수준</th>
                    <th className="font-medium">처방</th>
                    <th className="font-medium">회복</th>
                    <th className="font-medium">상태</th>
                  </tr>
                </thead>
                <tbody>
                  {result.byLevel.map(({ level, workout }) => (
                    <tr key={level} className="border-b border-border/50">
                      <td className="py-1.5 font-medium">{level}</td>
                      <td>{summarizeWorkout(workout)}</td>
                      <td className="text-xs">{workout.recoverySec ? `${workout.recoverySec}초 ${workout.recoveryMode === 'walk' ? '걷기' : workout.recoveryMode === 'rest' ? '휴식' : '조깅'}` : '—'}</td>
                      <td><Tag tone={workout.status === 'ready' ? 'good' : 'warn'}>{workout.status}</Tag></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="레이스 페이스 (목표 기록 기준)" description="현재 능력 페이스와 별도로, 목표 기록을 달성하기 위한 평균 페이스입니다.">
            {racePace ? (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <Tag tone="info">{base?.goal.event}</Tag>
                <span>목표 {formatDuration(racePace.goalTimeSec)}</span>
                <span className="text-lg font-bold text-primary tabular-nums">{formatPace(racePace.paceSecPerKm)}/km</span>
                {result.pace.ok && (
                  <span className="text-xs text-muted-foreground">
                    (현재 마라톤 훈련 페이스 {formatPaceRange(result.pace.table.zones.marathon)})
                  </span>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">회원의 목표 종목·목표 기록이 없어 계산하지 않았습니다.</p>
            )}
          </Panel>
        </>
      )}
    </div>
  )
}

export function WorkoutCard({ workout: w }: { workout: PersonalWorkout }) {
  const tone = w.status === 'ready' ? 'good' : w.status === 'blocked' ? 'danger' : 'warn'
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-bold">{w.name}</span>
        <Tag tone={tone}>{w.status}</Tag>
        <span className="text-sm text-muted-foreground">{summarizeWorkout(w)}</span>
      </div>
      <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Info label="웜업" value={w.warmup} />
        <Info label="목표 페이스" value={formatPaceRange(w.paceRange)} />
        <Info label="반복" value={w.reps ? `${w.repDistanceM ? `${w.repDistanceM}m` : w.repTimeSec ? `${w.repTimeSec}초` : ''} × ${w.reps}회${w.sets && w.sets > 1 ? ` × ${w.sets}세트` : ''}` : '—'} />
        <Info label="회복" value={w.recoverySec ? `${w.recoverySec}초 (${w.recoveryMode === 'walk' ? '걷기' : w.recoveryMode === 'rest' ? '휴식' : '조깅'})` : '—'} />
        <Info label="총 거리/시간" value={[w.totalDistanceKm ? `${w.totalDistanceKm}km` : null, w.totalMinutes ? `${w.totalMinutes}분` : null].filter(Boolean).join(' · ') || '—'} />
        <Info label="RPE" value={String(w.rpe)} />
        <Info label="목표 심박" value={w.hrRange ? `${w.hrRange[0]}~${w.hrRange[1]} bpm` : '—'} />
        <Info label="쿨다운" value={w.cooldown} />
      </div>
      {w.alternative && <Notice tone="warn">대체 훈련: {w.alternative}</Notice>}
      <div className="text-sm">
        <span className="text-muted-foreground">코치 코멘트: </span>
        {w.coachComment || '—'}
      </div>
      <div className="rounded-lg border border-border p-3 text-xs">
        <div className="mb-1 font-semibold">이렇게 계산된 이유</div>
        <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
          {w.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
          {w.flags.map((f) => (
            <li key={f} className="text-yellow-300/90">{f}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 px-2.5 py-1.5">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className="tabular-nums">{value}</div>
    </div>
  )
}

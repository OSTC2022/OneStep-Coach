'use client'

import { useState } from 'react'
import {
  GOAL_EVENTS,
  INTERVAL_KINDS,
  PACE_ZONE_KEYS,
  PACE_ZONE_LABELS,
  RECORD_LEVELS,
  TRAINING_PHASES,
  WORKOUT_TYPES,
} from '@/lib/adaptive-coaching/types'
import type { WorkoutTemplate, WorkoutType } from '@/lib/adaptive-coaching/types'
import { cn } from '@/lib/utils'
import type { AcCtx } from './context'
import { CheckRow, Field, NativeSelect, NumInput, Panel, SmallButton, Tag, TextInput } from './shared'

function toggle<T>(list: readonly T[], item: T, on: boolean): T[] {
  const set = new Set(list)
  if (on) set.add(item)
  else set.delete(item)
  return [...set]
}

export function LibraryTab({ ctx }: { ctx: AcCtx }) {
  const { templates, setTemplates } = ctx
  const [selectedId, setSelectedId] = useState(templates[0]?.id ?? '')
  const [typeFilter, setTypeFilter] = useState<WorkoutType | ''>('')
  const t = templates.find((x) => x.id === selectedId)

  const patch = (fn: (t: WorkoutTemplate) => WorkoutTemplate) =>
    setTemplates((prev) => prev.map((x) => (x.id === selectedId ? fn(x) : x)))

  const create = () => {
    const id = `t-${Date.now().toString(36)}`
    const base: WorkoutTemplate = {
      id,
      name: '새 훈련',
      purpose: '',
      type: 'EASY RUN',
      warmup: '조깅 10분',
      main: { repRecoveryMode: 'jog', durationMin: 30 },
      rpe: 4,
      cooldown: '스트레칭 5분',
      coachComment: '',
      applicableLevels: [...RECORD_LEVELS],
      applicableGoals: [...GOAL_EVENTS],
      applicablePhases: [...TRAINING_PHASES],
      active: true,
    }
    setTemplates((prev) => [...prev, base])
    setSelectedId(id)
  }

  const duplicate = () => {
    if (!t) return
    const id = `t-${Date.now().toString(36)}`
    setTemplates((prev) => [...prev, { ...t, id, name: `${t.name} (복사본)`, main: { ...t.main } }])
    setSelectedId(id)
  }

  const visible = templates.filter((x) => !typeFilter || x.type === typeFilter)
  const isRepeat = t && ['INTERVAL', 'REPETITION', 'HILL TRAINING', 'SPEED TRAINING'].includes(t.type)

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <Panel
        title={`훈련 목록 (${templates.length})`}
        actions={<SmallButton variant="primary" onClick={create}>+ 새 훈련</SmallButton>}
        className="h-fit"
      >
        <NativeSelect
          value={typeFilter}
          placeholder="전체 유형"
          options={WORKOUT_TYPES}
          onChange={(v) => setTypeFilter(v ?? '')}
        />
        <ul className="max-h-[65vh] space-y-1 overflow-y-auto">
          {visible.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                onClick={() => setSelectedId(x.id)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-sm transition',
                  x.id === selectedId ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-muted/50',
                  !x.active && 'opacity-50',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{x.name}</span>
                  <span className="text-[11px] text-muted-foreground">{x.type}</span>
                </span>
                {!x.active && <Tag>비활성</Tag>}
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      {t ? (
        <div className="space-y-4">
          <Panel
            title="훈련 정보"
            description="이 템플릿은 모든 회원 공통 기준입니다. 회원별 거리·횟수·페이스는 엔진이 자동 계산합니다."
            actions={
              <>
                <SmallButton onClick={duplicate}>복제</SmallButton>
                <SmallButton onClick={() => patch((x) => ({ ...x, active: !x.active }))}>
                  {t.active ? '비활성화' : '활성화'}
                </SmallButton>
              </>
            }
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="훈련명">
                <TextInput value={t.name} onChange={(v) => patch((x) => ({ ...x, name: v }))} />
              </Field>
              <Field label="훈련 유형">
                <NativeSelect value={t.type} options={WORKOUT_TYPES} onChange={(v) => v && patch((x) => ({ ...x, type: v }))} />
              </Field>
              <Field label="인터벌 종류">
                <NativeSelect
                  value={t.intervalKind}
                  placeholder="해당 없음"
                  options={INTERVAL_KINDS}
                  onChange={(v) => patch((x) => ({ ...x, intervalKind: v }))}
                />
              </Field>
              <Field label="훈련 목적" className="sm:col-span-2 lg:col-span-3">
                <TextInput value={t.purpose} onChange={(v) => patch((x) => ({ ...x, purpose: v }))} />
              </Field>
              <Field label="웜업">
                <TextInput value={t.warmup} onChange={(v) => patch((x) => ({ ...x, warmup: v }))} />
              </Field>
              <Field label="쿨다운">
                <TextInput value={t.cooldown} onChange={(v) => patch((x) => ({ ...x, cooldown: v }))} />
              </Field>
              <Field label="RPE (0~10)">
                <NumInput value={t.rpe} min={0} max={10} onChange={(v) => patch((x) => ({ ...x, rpe: v ?? 0 }))} />
              </Field>
              <Field label="사용 페이스 구간">
                <NativeSelect
                  value={t.zone}
                  placeholder="유형 기본값"
                  options={PACE_ZONE_KEYS.map((k) => ({ value: k, label: PACE_ZONE_LABELS[k] }))}
                  onChange={(v) => patch((x) => ({ ...x, zone: v }))}
                />
              </Field>
              <Field label="목표 심박 (최대 심박 대비 %)">
                <div className="flex items-center gap-1">
                  <NumInput
                    value={t.hrPctRange ? Math.round(t.hrPctRange[0] * 100) : undefined}
                    onChange={(v) =>
                      patch((x) => ({
                        ...x,
                        hrPctRange: v == null ? undefined : [v / 100, x.hrPctRange?.[1] ?? v / 100 + 0.1],
                      }))
                    }
                  />
                  <span>~</span>
                  <NumInput
                    value={t.hrPctRange ? Math.round(t.hrPctRange[1] * 100) : undefined}
                    onChange={(v) =>
                      patch((x) =>
                        v == null || !x.hrPctRange ? x : { ...x, hrPctRange: [x.hrPctRange[0], v / 100] },
                      )
                    }
                  />
                </div>
              </Field>
              <Field label="코치 코멘트" className="sm:col-span-2 lg:col-span-3">
                <TextInput value={t.coachComment} onChange={(v) => patch((x) => ({ ...x, coachComment: v }))} />
              </Field>
            </div>
          </Panel>

          <Panel title="메인 세트 (INTERMEDIATE 기준)" description="다른 수준은 기준값에 수준·훈련량·주기 계수가 곱해집니다.">
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {isRepeat && (
                <>
                  <Field label="반복 거리(m)">
                    <NumInput value={t.main.repDistanceM} onChange={(v) => patch((x) => ({ ...x, main: { ...x.main, repDistanceM: v } }))} />
                  </Field>
                  <Field label="반복 시간(초)" hint="시간 기반 인터벌일 때">
                    <NumInput value={t.main.repTimeSec} onChange={(v) => patch((x) => ({ ...x, main: { ...x.main, repTimeSec: v } }))} />
                  </Field>
                  <Field label="반복 횟수">
                    <NumInput value={t.main.reps} onChange={(v) => patch((x) => ({ ...x, main: { ...x.main, reps: v } }))} />
                  </Field>
                  <Field label="세트 수">
                    <NumInput value={t.main.sets} onChange={(v) => patch((x) => ({ ...x, main: { ...x.main, sets: v } }))} />
                  </Field>
                  <Field label="반복 간 회복(초)">
                    <NumInput value={t.main.repRecoverySec} onChange={(v) => patch((x) => ({ ...x, main: { ...x.main, repRecoverySec: v } }))} />
                  </Field>
                  <Field label="회복 방식">
                    <NativeSelect
                      value={t.main.repRecoveryMode}
                      options={[
                        { value: 'jog', label: '조깅' },
                        { value: 'walk', label: '걷기' },
                        { value: 'rest', label: '정지 휴식' },
                      ]}
                      onChange={(v) => v && patch((x) => ({ ...x, main: { ...x.main, repRecoveryMode: v } }))}
                    />
                  </Field>
                  <Field label="세트 간 회복(초)">
                    <NumInput value={t.main.setRecoverySec} onChange={(v) => patch((x) => ({ ...x, main: { ...x.main, setRecoverySec: v } }))} />
                  </Field>
                </>
              )}
              <Field label="연속주 거리(km)">
                <NumInput value={t.main.distanceKm} step={0.5} onChange={(v) => patch((x) => ({ ...x, main: { ...x.main, distanceKm: v } }))} />
              </Field>
              <Field label="연속주 시간(분)">
                <NumInput value={t.main.durationMin} onChange={(v) => patch((x) => ({ ...x, main: { ...x.main, durationMin: v } }))} />
              </Field>
              <Field label="최대 거리 상한(km)">
                <NumInput value={t.maxVolumeKm} onChange={(v) => patch((x) => ({ ...x, maxVolumeKm: v }))} />
              </Field>
              <Field label="최소 거리(km)">
                <NumInput value={t.minVolumeKm} onChange={(v) => patch((x) => ({ ...x, minVolumeKm: v }))} />
              </Field>
            </div>
          </Panel>

          <Panel title="적용 범위">
            <div className="space-y-3">
              {(
                [
                  ['적용 기록 수준', RECORD_LEVELS, 'applicableLevels'],
                  ['적용 목표 종목', GOAL_EVENTS, 'applicableGoals'],
                  ['적용 훈련 주기', TRAINING_PHASES, 'applicablePhases'],
                ] as const
              ).map(([label, options, key]) => (
                <div key={key}>
                  <div className="mb-1 text-xs text-muted-foreground">{label}</div>
                  <div className="flex flex-wrap gap-3">
                    {(options as readonly string[]).map((opt) => (
                      <CheckRow
                        key={opt}
                        label={opt}
                        checked={(t[key] as readonly string[]).includes(opt)}
                        onChange={(on) =>
                          patch((x) => ({ ...x, [key]: toggle(x[key] as readonly string[], opt, on) }) as WorkoutTemplate)
                        }
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      ) : (
        <Panel>
          <p className="text-sm text-muted-foreground">훈련을 선택하거나 새로 만드세요.</p>
        </Panel>
      )}
    </div>
  )
}

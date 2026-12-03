'use client'

import { useEffect, useState } from 'react'
import { acRegisterMember, acSearchMembers, type AcMemberSearchItem } from '@/lib/actions/adaptive-coaching'
import { MARATHON_TARGETS, GOAL_EVENTS, RECORD_LEVELS, VOLUME_LEVELS, DAY_LABELS } from '@/lib/adaptive-coaching/types'
import type { DayIndex, MemberProfile } from '@/lib/adaptive-coaching/types'
import { formatDuration } from '@/lib/adaptive-coaching/format'
import { cn } from '@/lib/utils'
import type { AcCtx } from './context'
import {
  CheckRow,
  DurationInput,
  Field,
  HealthBadge,
  NativeSelect,
  NumInput,
  Notice,
  Panel,
  SmallButton,
  Tag,
  TextInput,
} from './shared'

const RACE_DISTANCES = [
  { value: '5000', label: '5km' },
  { value: '10000', label: '10km' },
  { value: '21097.5', label: '하프' },
  { value: '42195', label: '풀' },
  { value: '1000', label: '1km 테스트' },
  { value: '3000', label: '3km 테스트' },
]

export function MembersTab({ ctx }: { ctx: AcCtx }) {
  const { members, setMembers, overviews, dbMode } = ctx
  const [selectedId, setSelectedId] = useState(members[0]?.id ?? '')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<AcMemberSearchItem[]>([])
  const [searchMsg, setSearchMsg] = useState('')

  useEffect(() => {
    if (!dbMode) return
    const q = query.trim()
    if (!q) {
      setResults([])
      return
    }
    const timer = window.setTimeout(async () => {
      try {
        setResults(await acSearchMembers(q))
      } catch {
        setResults([])
      }
    }, 300)
    return () => window.clearTimeout(timer)
  }, [query, dbMode])

  const registerReal = async (id: string) => {
    setSearchMsg('')
    const res = await acRegisterMember(id)
    if (!res.ok) return setSearchMsg(res.error)
    ctx.markMemberSaved(res.member)
    setMembers((prev) =>
      prev.some((x) => x.id === res.member.id)
        ? prev
        : [...prev, res.member].sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    )
    setSelectedId(res.member.id)
    setQuery('')
    setResults([])
    setSearchMsg(`${res.member.name} 님을 코칭 대상으로 등록했습니다.`)
  }
  const overview = overviews.find((o) => o.member.id === selectedId)
  const m = members.find((x) => x.id === selectedId)

  const patch = (fn: (m: MemberProfile) => MemberProfile) =>
    setMembers((prev) => prev.map((x) => (x.id === selectedId ? fn(x) : x)))

  const addMember = () => {
    const id = `m${Date.now().toString(36)}`
    setMembers((prev) => [
      ...prev,
      { id, name: `신규 테스트 회원 ${prev.length + 1}`, records: {}, goal: {}, condition: {} },
    ])
    setSelectedId(id)
  }

  const removeMember = () => {
    const prompt = dbMode
      ? `${m?.name} 님을 코칭 대상에서 해제할까요? (회원 정보는 삭제되지 않습니다)`
      : `${m?.name} (가상 회원)을 목록에서 삭제할까요?`
    if (!m || !window.confirm(prompt)) return
    setMembers((prev) => prev.filter((x) => x.id !== selectedId))
    setSelectedId(members.find((x) => x.id !== selectedId)?.id ?? '')
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
      <Panel
        title={dbMode ? `코칭 대상 (${members.length})` : '회원 목록'}
        actions={dbMode ? undefined : <SmallButton onClick={addMember}>+ 추가</SmallButton>}
        className="h-fit"
      >
        {dbMode && (
          <div className="space-y-2">
            <Field label="실제 회원 검색 후 등록">
              <TextInput value={query} onChange={setQuery} placeholder="이름 입력 (예: 테스트)" />
            </Field>
            {results.length > 0 && (
              <ul className="space-y-1 rounded-lg border border-border p-1">
                {results.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 px-1.5 py-1 text-sm">
                    <span className="min-w-0 truncate">
                      {r.name}
                      <span className="ml-1 text-[11px] text-muted-foreground">
                        {[r.age ? `${r.age}세` : null, r.sport].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {r.registered ? (
                      <Tag tone="good">등록됨</Tag>
                    ) : (
                      <SmallButton variant="primary" onClick={() => registerReal(r.id)}>
                        등록
                      </SmallButton>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {query.trim() && results.length === 0 && (
              <p className="text-[11px] text-muted-foreground">검색 결과가 없습니다.</p>
            )}
            {searchMsg && <Notice>{searchMsg}</Notice>}
          </div>
        )}
        {dbMode && members.length === 0 && (
          <p className="text-xs text-muted-foreground">
            아직 코칭 대상이 없습니다. 위에서 회원 이름을 검색해 등록하세요.
          </p>
        )}
        <ul className="max-h-[70vh] space-y-1 overflow-y-auto">
          {overviews.map((o) => (
            <li key={o.member.id}>
              <button
                type="button"
                onClick={() => setSelectedId(o.member.id)}
                className={cn(
                  'flex w-full flex-col items-start gap-1 rounded-lg border px-2.5 py-2 text-left text-sm transition',
                  o.member.id === selectedId ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-muted/50',
                )}
              >
                <span className="font-medium">{o.member.name}</span>
                <HealthBadge health={o.health} />
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      {m && overview ? (
        <div className="space-y-4">
          <Panel
            title="자동 분류 결과"
            description="입력값으로 계산한 분류입니다. 코치가 직접 변경하고 '고정'하면 자동 계산보다 우선합니다."
          >
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Tag tone="info">기록 수준 {overview.classification.recordLevel ?? '미분류'}</Tag>
              <Tag tone="info">훈련량 {overview.classification.volumeLevel ?? '미분류'}</Tag>
              {overview.classification.marathonTarget && <Tag>마라톤 목표 {overview.classification.marathonTarget}</Tag>}
              {overview.classification.locked && <Tag tone="warn">코치 고정</Tag>}
              {overview.pace.ok && <Tag>5K 환산 {formatDuration(overview.pace.table.fiveKEquivalentSec)}</Tag>}
            </div>
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
              {overview.classification.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
              {!overview.pace.ok && <li>{overview.pace.reason}</li>}
            </ul>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="기록 수준 (코치 지정)">
                <NativeSelect
                  value={m.override?.recordLevel}
                  placeholder="자동"
                  options={RECORD_LEVELS}
                  onChange={(v) => patch((x) => ({ ...x, override: { ...x.override, recordLevel: v } }))}
                />
              </Field>
              <Field label="훈련량 수준 (코치 지정)">
                <NativeSelect
                  value={m.override?.volumeLevel}
                  placeholder="자동"
                  options={VOLUME_LEVELS}
                  onChange={(v) => patch((x) => ({ ...x, override: { ...x.override, volumeLevel: v } }))}
                />
              </Field>
              <div className="flex items-end pb-1">
                <CheckRow
                  label="자동 재분류 금지(고정)"
                  checked={Boolean(m.override?.locked)}
                  onChange={(v) => patch((x) => ({ ...x, override: { ...x.override, locked: v } }))}
                />
              </div>
            </div>
          </Panel>

          <Panel
            title="기본 정보"
            actions={
              <SmallButton variant="danger" onClick={removeMember}>
                {dbMode ? '코칭 대상 해제' : '회원 삭제'}
              </SmallButton>
            }
          >
            <Notice>
              {dbMode
                ? '이름·나이·키·몸무게는 기존 회원 정보에서 가져오며 여기서는 수정할 수 없습니다. (회원 관리 메뉴에서 수정)'
                : '이 화면의 이름은 모두 가상 테스트 데이터입니다. 실제 회원 정보·연락처는 저장하지 않습니다.'}
            </Notice>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={dbMode ? '이름' : '이름(가상)'}>
                <TextInput value={m.name} disabled={dbMode} onChange={(v) => patch((x) => ({ ...x, name: v }))} />
              </Field>
              <Field label="그룹/반">
                <TextInput value={m.group} onChange={(v) => patch((x) => ({ ...x, group: v || undefined }))} />
              </Field>
              <Field label="나이">
                <NumInput value={m.age} min={5} max={100} disabled={dbMode} onChange={(v) => patch((x) => ({ ...x, age: v }))} />
              </Field>
              <Field label="성별">
                <NativeSelect
                  value={m.gender}
                  placeholder="미입력"
                  options={[
                    { value: 'M', label: '남성' },
                    { value: 'F', label: '여성' },
                  ]}
                  onChange={(v) => patch((x) => ({ ...x, gender: v }))}
                />
              </Field>
              <Field label="키(cm)">
                <NumInput value={m.heightCm} disabled={dbMode} onChange={(v) => patch((x) => ({ ...x, heightCm: v }))} />
              </Field>
              <Field label="체중(kg)">
                <NumInput value={m.weightKg} step={0.1} disabled={dbMode} onChange={(v) => patch((x) => ({ ...x, weightKg: v }))} />
              </Field>
              <Field label="러닝 경력(년)">
                <NumInput value={m.runningYears} step={0.5} onChange={(v) => patch((x) => ({ ...x, runningYears: v }))} />
              </Field>
              <Field label="주당 훈련 가능 횟수">
                <NumInput value={m.sessionsPerWeek} min={0} max={7} onChange={(v) => patch((x) => ({ ...x, sessionsPerWeek: v }))} />
              </Field>
              <Field label="1회 훈련 가능 시간(분)">
                <NumInput value={m.minutesPerDay} onChange={(v) => patch((x) => ({ ...x, minutesPerDay: v }))} />
              </Field>
            </div>
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground">운동 가능 요일</div>
              <div className="flex flex-wrap gap-3">
                {DAY_LABELS.map((label, i) => {
                  const day = i as DayIndex
                  const on = m.availableDays?.includes(day) ?? false
                  return (
                    <CheckRow
                      key={label}
                      label={label}
                      checked={on}
                      onChange={(v) =>
                        patch((x) => {
                          const cur = new Set(x.availableDays ?? [])
                          if (v) cur.add(day)
                          else cur.delete(day)
                          return { ...x, availableDays: [...cur].sort() as DayIndex[] }
                        })
                      }
                    />
                  )
                })}
              </div>
            </div>
          </Panel>

          <Panel title="러닝 기록" description="비어 있는 값은 계산에서 제외되며 0 으로 처리하지 않습니다. 형식: mm:ss 또는 h:mm:ss">
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {(
                [
                  ['t1kSec', '1km'],
                  ['t3kSec', '3km'],
                  ['pb5kSec', '5K PB'],
                  ['pb10kSec', '10K PB'],
                  ['pbHalfSec', '하프 PB'],
                  ['pbFullSec', '풀 PB'],
                ] as const
              ).map(([key, label]) => (
                <Field key={key} label={label}>
                  <DurationInput
                    value={m.records[key]}
                    onChange={(v) => patch((x) => ({ ...x, records: { ...x.records, [key]: v } }))}
                  />
                </Field>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="최근 대회/테스트 종목">
                <NativeSelect
                  value={m.recentRace ? String(m.recentRace.distanceM) : undefined}
                  placeholder="없음"
                  options={RACE_DISTANCES}
                  onChange={(v) =>
                    patch((x) => ({
                      ...x,
                      recentRace: v
                        ? { ...(x.recentRace ?? { timeSec: 0 }), distanceM: Number(v) }
                        : undefined,
                    }))
                  }
                />
              </Field>
              <Field label="기록">
                <DurationInput
                  value={m.recentRace?.timeSec || undefined}
                  onChange={(v) =>
                    patch((x) =>
                      x.recentRace && v ? { ...x, recentRace: { ...x.recentRace, timeSec: v } } : x,
                    )
                  }
                />
              </Field>
              <Field label="날짜">
                <TextInput
                  type="date"
                  value={m.recentRace?.date}
                  onChange={(v) =>
                    patch((x) =>
                      x.recentRace ? { ...x, recentRace: { ...x.recentRace, date: v || undefined } } : x,
                    )
                  }
                />
              </Field>
              <Field label="메모">
                <TextInput
                  value={m.recentRace?.label}
                  onChange={(v) =>
                    patch((x) =>
                      x.recentRace ? { ...x, recentRace: { ...x.recentRace, label: v || undefined } } : x,
                    )
                  }
                />
              </Field>
            </div>
          </Panel>

          <Panel title="훈련량·생리 지표">
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Field label="최근 4주 주간 평균(km)">
                <NumInput value={m.avgWeeklyKm4w} onChange={(v) => patch((x) => ({ ...x, avgWeeklyKm4w: v }))} />
              </Field>
              <Field label="최장 거리(km)">
                <NumInput value={m.longestRunKm} onChange={(v) => patch((x) => ({ ...x, longestRunKm: v }))} />
              </Field>
              <Field label="평균 심박">
                <NumInput value={m.avgHr} onChange={(v) => patch((x) => ({ ...x, avgHr: v }))} />
              </Field>
              <Field label="최대 심박">
                <NumInput value={m.maxHr} onChange={(v) => patch((x) => ({ ...x, maxHr: v }))} />
              </Field>
              <Field label="VO2max (선택)">
                <NumInput value={m.vo2max} step={0.1} onChange={(v) => patch((x) => ({ ...x, vo2max: v }))} />
              </Field>
            </div>
          </Panel>

          <Panel title="목표">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="목표 종목">
                <NativeSelect
                  value={m.goal.event}
                  placeholder="미설정"
                  options={GOAL_EVENTS}
                  onChange={(v) => patch((x) => ({ ...x, goal: { ...x.goal, event: v } }))}
                />
              </Field>
              <Field label="대회명">
                <TextInput value={m.goal.raceName} onChange={(v) => patch((x) => ({ ...x, goal: { ...x.goal, raceName: v || undefined } }))} />
              </Field>
              <Field label="대회일">
                <TextInput type="date" value={m.goal.raceDate} onChange={(v) => patch((x) => ({ ...x, goal: { ...x.goal, raceDate: v || undefined } }))} />
              </Field>
              <Field label="목표 기록">
                <DurationInput value={m.goal.goalTimeSec} onChange={(v) => patch((x) => ({ ...x, goal: { ...x.goal, goalTimeSec: v } }))} />
              </Field>
              <Field label="마라톤 목표(코치 지정)" hint="비우면 목표 기록으로 자동 분류">
                <NativeSelect
                  value={m.goal.marathonTargetOverride}
                  placeholder="자동"
                  options={MARATHON_TARGETS}
                  onChange={(v) => patch((x) => ({ ...x, goal: { ...x.goal, marathonTargetOverride: v } }))}
                />
              </Field>
            </div>
          </Panel>

          <Panel title="컨디션·부상">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="수면(시간)">
                <NumInput value={m.condition.sleepHours} step={0.5} onChange={(v) => patch((x) => ({ ...x, condition: { ...x.condition, sleepHours: v } }))} />
              </Field>
              <Field label="피로도 (0~10)">
                <NumInput value={m.condition.fatigue} min={0} max={10} onChange={(v) => patch((x) => ({ ...x, condition: { ...x.condition, fatigue: v } }))} />
              </Field>
              <Field label="근육통 (0~10)">
                <NumInput value={m.condition.soreness} min={0} max={10} onChange={(v) => patch((x) => ({ ...x, condition: { ...x.condition, soreness: v } }))} />
              </Field>
              <Field label="최근 수행률 (0~1)">
                <NumInput value={m.condition.recentCompletion} step={0.05} min={0} max={1} onChange={(v) => patch((x) => ({ ...x, condition: { ...x.condition, recentCompletion: v } }))} />
              </Field>
              <div className="flex items-end pb-1">
                <CheckRow label="통증 있음" checked={Boolean(m.condition.pain)} onChange={(v) => patch((x) => ({ ...x, condition: { ...x.condition, pain: v } }))} />
              </div>
              <Field label="통증 부위">
                <TextInput value={m.condition.painArea} onChange={(v) => patch((x) => ({ ...x, condition: { ...x.condition, painArea: v || undefined } }))} />
              </Field>
              <Field label="부상 이력" className="sm:col-span-2">
                <TextInput value={m.condition.injuryHistory} onChange={(v) => patch((x) => ({ ...x, condition: { ...x.condition, injuryHistory: v || undefined } }))} />
              </Field>
              <Field label="코치 메모" className="sm:col-span-2 lg:col-span-4">
                <TextInput value={m.condition.coachNotes} onChange={(v) => patch((x) => ({ ...x, condition: { ...x.condition, coachNotes: v || undefined } }))} />
              </Field>
            </div>
          </Panel>
        </div>
      ) : (
        <Panel>
          <p className="text-sm text-muted-foreground">회원을 선택하거나 추가하세요.</p>
        </Panel>
      )}
    </div>
  )
}


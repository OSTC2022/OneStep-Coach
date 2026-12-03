'use client'

import { useMemo, useState } from 'react'
import { prescribeWorkout, summarizeWorkout } from '@/lib/adaptive-coaching/engine'
import { addDays, mondayOf } from '@/lib/adaptive-coaching/format'
import { phaseOnDate } from '@/lib/adaptive-coaching/phases'
import {
  copyScheduleToNextWeek,
  diffSchedules,
  generateMemberSchedule,
  revalidateSchedule,
  swapScheduleDays,
} from '@/lib/adaptive-coaching/schedule'
import { DAY_LABELS } from '@/lib/adaptive-coaching/types'
import type { DayIndex, MemberWeeklySchedule, PersonalWorkout } from '@/lib/adaptive-coaching/types'
import { cn } from '@/lib/utils'
import type { AcCtx } from './context'
import { CheckRow, MemberSelect, NativeSelect, Notice, Panel, SmallButton, Tag } from './shared'

const STATUS_STYLE: Record<PersonalWorkout['status'], string> = {
  ready: 'border-border bg-muted/30',
  substituted: 'border-yellow-500/50 bg-yellow-500/10',
  needs_review: 'border-orange-500/50 bg-orange-500/10',
  blocked: 'border-red-500/50 bg-red-500/10',
}
const STATUS_LABEL: Record<PersonalWorkout['status'], string> = {
  ready: '정상',
  substituted: '대체',
  needs_review: '확인 필요',
  blocked: '보류',
}

type TargetMode = 'all' | 'group' | 'selected'

export function ScheduleTab({ ctx }: { ctx: AcCtx }) {
  const {
    today, members, templates, weeklyTemplate, setWeeklyTemplate, logs, settings,
    schedules, setSchedules, previousSchedules, setPreviousSchedules, overviews,
  } = ctx

  const [weekStart, setWeekStart] = useState(mondayOf(today))
  const [mode, setMode] = useState<TargetMode>('all')
  const [group, setGroup] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [viewId, setViewId] = useState(members[0]?.id ?? '')
  const [dragFrom, setDragFrom] = useState<DayIndex | null>(null)
  const [message, setMessage] = useState('')

  const groups = useMemo(() => [...new Set(members.map((m) => m.group).filter(Boolean))] as string[], [members])
  const activeTemplates = templates.filter((t) => t.active)
  const weekSchedules = schedules.filter((s) => s.weekStart === weekStart)
  const byMember = new Map(weekSchedules.map((s) => [s.memberId, s]))
  const current = byMember.get(viewId)
  const currentMember = members.find((m) => m.id === viewId)
  const previous = previousSchedules.find((s) => s.memberId === viewId && s.weekStart === weekStart)

  const targetIds = (() => {
    if (mode === 'all') return members.map((m) => m.id)
    if (mode === 'group') return members.filter((m) => m.group === group).map((m) => m.id)
    return picked
  })()

  const upsert = (list: MemberWeeklySchedule[], next: MemberWeeklySchedule) => [
    ...list.filter((s) => !(s.memberId === next.memberId && s.weekStart === next.weekStart)),
    next,
  ]

  const generate = () => {
    if (targetIds.length === 0) return setMessage('대상 회원이 없습니다.')
    const prevs: MemberWeeklySchedule[] = []
    let nextList = schedules
    for (const id of targetIds) {
      const member = members.find((m) => m.id === id)
      const overview = overviews.find((o) => o.member.id === id)
      if (!member) continue
      const existing = nextList.find((s) => s.memberId === id && s.weekStart === weekStart)
      if (existing) prevs.push(existing)
      const sched = generateMemberSchedule({
        weekTemplate: weeklyTemplate,
        member,
        templates,
        logs: logs.filter((l) => l.memberId === id),
        settings,
        today,
        weekStart,
        phase: phaseOnDate(overview?.race ?? null, weekStart),
      })
      nextList = upsert(nextList, sched)
    }
    setPreviousSchedules((p) => [
      ...p.filter((x) => !prevs.some((y) => y.memberId === x.memberId && y.weekStart === x.weekStart)),
      ...prevs,
    ])
    setSchedules(nextList)
    setMessage(`${targetIds.length}명의 주간 스케줄 초안을 생성했습니다. 코치 승인 전까지 초안 상태입니다.`)
  }

  const update = (memberId: string, fn: (s: MemberWeeklySchedule) => MemberWeeklySchedule) =>
    setSchedules((prev) =>
      prev.map((s) => (s.memberId === memberId && s.weekStart === weekStart ? fn(s) : s)),
    )

  const setDayTemplate = (day: DayIndex, templateId: string) => {
    if (!current || !currentMember) return
    const tpl = templates.find((t) => t.id === templateId)
    const overview = overviews.find((o) => o.member.id === viewId)
    const workout = tpl
      ? prescribeWorkout(tpl, {
          member: currentMember,
          logs: logs.filter((l) => l.memberId === viewId),
          settings,
          today,
          phase: phaseOnDate(overview?.race ?? null, addDays(weekStart, day)),
        })
      : undefined
    update(viewId, (s) => ({
      ...s,
      status: 'draft',
      days: s.days.map((d) =>
        d.day === day ? { ...d, templateId: tpl?.id ?? null, workout, moved: true } : d,
      ),
    }))
  }

  const approve = (ids: string[]) => {
    setSchedules((prev) =>
      prev.map((s) =>
        s.weekStart === weekStart && ids.includes(s.memberId) ? { ...s, status: 'approved' } : s,
      ),
    )
    setMessage(`${ids.length}명 스케줄을 승인 상태로 바꿨습니다. (발송은 되지 않습니다)`)
  }

  const copyNext = () => {
    if (!current) return
    const next = copyScheduleToNextWeek(current)
    setSchedules((prev) => upsert(prev, next))
    setMessage(`다음 주(${next.weekStart}) 초안으로 복사했습니다.`)
  }

  const diff = current && previous ? diffSchedules(previous, current) : []
  const liveWarnings = current ? revalidateSchedule(current, settings, currentMember) : []

  return (
    <div className="space-y-4">
      <Panel
        title="공통 주간 훈련 템플릿"
        description="지도자가 한 번만 작성하면 회원별 수준·가능 요일·컨디션에 맞춰 개인 스케줄이 자동 생성됩니다."
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
          {weeklyTemplate.days.map((d) => (
            <div key={d.day} className="space-y-1 rounded-lg border border-border p-2">
              <div className="text-xs font-semibold text-primary">{DAY_LABELS[d.day]}요일</div>
              <NativeSelect
                value={d.templateId ?? ''}
                placeholder="휴식"
                options={activeTemplates.map((t) => ({ value: t.id, label: t.name }))}
                onChange={(v) =>
                  setWeeklyTemplate((w) => ({
                    ...w,
                    days: w.days.map((x) => (x.day === d.day ? { ...x, templateId: v ?? null } : x)),
                  }))
                }
              />
              <div className="text-[10px] text-muted-foreground">대체 훈련</div>
              <NativeSelect
                value={d.altTemplateId ?? ''}
                placeholder="없음"
                options={activeTemplates.map((t) => ({ value: t.id, label: t.name }))}
                onChange={(v) =>
                  setWeeklyTemplate((w) => ({
                    ...w,
                    days: w.days.map((x) => (x.day === d.day ? { ...x, altTemplateId: v ?? null } : x)),
                  }))
                }
              />
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="개인 스케줄 생성"
        actions={
          <div className="flex items-center gap-1">
            <SmallButton onClick={() => setWeekStart(addDays(weekStart, -7))}>◀ 이전 주</SmallButton>
            <span className="px-2 text-sm font-medium tabular-nums">
              {weekStart} ~ {addDays(weekStart, 6)}
            </span>
            <SmallButton onClick={() => setWeekStart(addDays(weekStart, 7))}>다음 주 ▶</SmallButton>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          {(
            [
              ['all', '전체 회원'],
              ['group', '그룹별'],
              ['selected', '선택 회원'],
            ] as const
          ).map(([id, label]) => (
            <label key={id} className="inline-flex items-center gap-1.5 text-sm">
              <input type="radio" checked={mode === id} onChange={() => setMode(id)} className="accent-[#AAFF00]" />
              {label}
            </label>
          ))}
          {mode === 'group' && (
            <NativeSelect value={group} placeholder="그룹 선택" options={groups} onChange={(v) => setGroup(v ?? '')} />
          )}
          <SmallButton variant="primary" onClick={generate}>
            스케줄 초안 생성 ({targetIds.length}명)
          </SmallButton>
          <SmallButton onClick={() => approve(weekSchedules.filter((s) => s.status === 'draft').map((s) => s.memberId))} disabled={!weekSchedules.some((s) => s.status === 'draft')}>
            초안 전체 승인
          </SmallButton>
        </div>
        {mode === 'selected' && (
          <div className="flex flex-wrap gap-3">
            {members.map((m) => (
              <CheckRow
                key={m.id}
                label={m.name}
                checked={picked.includes(m.id)}
                onChange={(on) => setPicked((p) => (on ? [...p, m.id] : p.filter((x) => x !== m.id)))}
              />
            ))}
          </div>
        )}
        {message && <Notice>{message}</Notice>}
      </Panel>

      <Panel title="이번 주 전체 현황" description="행을 누르면 아래에서 개별 스케줄을 수정할 수 있습니다.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-2 font-medium">회원</th>
                <th className="pr-2 font-medium">상태</th>
                {DAY_LABELS.map((d) => (
                  <th key={d} className="pr-2 font-medium">{d}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const s = byMember.get(m.id)
                return (
                  <tr
                    key={m.id}
                    onClick={() => setViewId(m.id)}
                    className={cn('cursor-pointer border-b border-border/50 align-top hover:bg-muted/30', m.id === viewId && 'bg-primary/5')}
                  >
                    <td className="py-1.5 pr-2 font-medium">{m.name}</td>
                    <td className="pr-2">
                      {s ? <Tag tone={s.status === 'approved' ? 'good' : 'warn'}>{s.status === 'approved' ? '승인' : '초안'}</Tag> : <Tag>미생성</Tag>}
                    </td>
                    {DAY_LABELS.map((_, i) => {
                      const d = s?.days.find((x) => x.day === i)
                      return (
                        <td key={i} className="pr-2">
                          {d?.workout && d.workout.type !== 'REST' ? (
                            <div className={cn('rounded border px-1.5 py-1', STATUS_STYLE[d.workout.status])}>
                              <div className="truncate font-medium">{d.workout.name}</div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground/60">{s ? '휴식' : '—'}</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title="개별 스케줄 편집"
        actions={
          <>
            <MemberSelect members={members} value={viewId} onChange={setViewId} />
            {current && (
              <>
                <SmallButton onClick={() => approve([viewId])} variant="primary" disabled={current.status === 'approved'}>
                  이 회원 승인
                </SmallButton>
                <SmallButton onClick={copyNext}>다음 주로 복사</SmallButton>
              </>
            )}
          </>
        }
      >
        {!current ? (
          <p className="text-sm text-muted-foreground">이 주의 스케줄이 아직 없습니다. 위에서 초안을 생성하세요.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Tag tone={current.status === 'approved' ? 'good' : 'warn'}>{current.status === 'approved' ? '승인됨' : '초안'}</Tag>
              카드를 끌어서 다른 요일에 놓으면 두 요일의 훈련이 맞바뀝니다. 변경하면 다시 초안 상태가 됩니다.
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
              {current.days.map((d) => {
                const w = d.workout
                return (
                  <div
                    key={d.day}
                    draggable
                    onDragStart={() => setDragFrom(d.day)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragFrom != null && dragFrom !== d.day) {
                        update(viewId, (s) => swapScheduleDays(s, dragFrom, d.day))
                      }
                      setDragFrom(null)
                    }}
                    className={cn(
                      'flex min-h-[150px] cursor-grab flex-col gap-1 rounded-lg border p-2 text-xs',
                      w ? STATUS_STYLE[w.status] : 'border-dashed border-border',
                      dragFrom === d.day && 'opacity-50',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-primary">{DAY_LABELS[d.day]}</span>
                      <span className="text-[10px] text-muted-foreground">{addDays(weekStart, d.day).slice(5)}</span>
                    </div>
                    {w && w.type !== 'REST' ? (
                      <>
                        <div className="font-medium leading-tight">{w.name}</div>
                        <div className="text-muted-foreground">{summarizeWorkout(w)}</div>
                        <div className="flex flex-wrap gap-1">
                          {w.status !== 'ready' && <Tag tone={w.status === 'blocked' ? 'danger' : 'warn'}>{STATUS_LABEL[w.status]}</Tag>}
                          {d.moved && <Tag tone="info">수정됨</Tag>}
                        </div>
                        {w.alternative && <div className="text-[10px] text-muted-foreground">대체: {w.alternative}</div>}
                      </>
                    ) : (
                      <div className="text-muted-foreground">휴식</div>
                    )}
                    <div className="mt-auto">
                      <NativeSelect
                        value={d.templateId ?? ''}
                        placeholder="휴식"
                        options={activeTemplates.map((t) => ({ value: t.id, label: t.name }))}
                        onChange={(v) => setDayTemplate(d.day, v ?? '')}
                      />
                    </div>
                  </div>
                )
              })}
            </div>

            {[...current.warnings, ...liveWarnings].length > 0 && (
              <Notice tone="warn">
                <div className="mb-1 font-semibold">경고</div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {[...new Set([...current.warnings, ...liveWarnings])].map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </Notice>
            )}

            {previous && (
              <div className="rounded-lg border border-border p-3 text-xs">
                <div className="mb-1 font-semibold">이전 초안과 비교 ({diff.length}건 변경)</div>
                {diff.length === 0 ? (
                  <span className="text-muted-foreground">변경 사항 없음</span>
                ) : (
                  <ul className="space-y-1">
                    {diff.map((d) => (
                      <li key={d.day}>
                        <b>{DAY_LABELS[d.day]}</b>: <span className="text-muted-foreground line-through">{d.before}</span> → {d.after}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <details className="rounded-lg border border-border p-3 text-xs">
              <summary className="cursor-pointer font-semibold">처방 근거 보기</summary>
              <div className="mt-2 space-y-2">
                {current.days
                  .filter((d) => d.workout && d.workout.type !== 'REST')
                  .map((d) => (
                    <div key={d.day}>
                      <div className="font-medium">
                        {DAY_LABELS[d.day]} · {d.workout!.name}
                      </div>
                      <ul className="list-disc pl-4 text-muted-foreground">
                        {[...d.workout!.reasons, ...d.workout!.flags].map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            </details>
          </div>
        )}
      </Panel>
    </div>
  )
}

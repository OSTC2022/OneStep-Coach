'use client'

import { useMemo, useState } from 'react'
import { prescribeWorkout, summarizeWorkout } from '@/lib/adaptive-coaching/engine'
import { mondayOf } from '@/lib/adaptive-coaching/format'
import {
  KAKAO_TEMPLATE_SPECS,
  LIVE_SENDING_ENABLED,
  MESSAGE_KINDS,
  MESSAGE_KIND_LABELS,
  MockMessageProvider,
  buildDailyMessage,
  buildSimpleMessage,
  dispatchMock,
  type MessageKind,
  type MessageStatus,
  type OutboundMessage,
} from '@/lib/adaptive-coaching/messaging'
import { phaseOnDate } from '@/lib/adaptive-coaching/phases'
import { DAY_LABELS } from '@/lib/adaptive-coaching/types'
import type { PersonalWorkout } from '@/lib/adaptive-coaching/types'
import { cn } from '@/lib/utils'
import type { AcCtx } from './context'
import { queueMessage } from './outbox'
import { CheckRow, Field, MemberSelect, NativeSelect, Notice, Panel, SmallButton, Tag, TextInput } from './shared'

const STATUS_TONE: Record<MessageStatus, 'default' | 'good' | 'warn' | 'danger' | 'info'> = {
  draft: 'default',
  scheduled: 'info',
  sent_mock: 'good',
  retry_pending: 'warn',
  failed: 'danger',
  blocked: 'warn',
}
const STATUS_LABEL: Record<MessageStatus, string> = {
  draft: '초안',
  scheduled: '예약됨',
  sent_mock: 'Mock 발송 완료',
  retry_pending: '재시도 대기',
  failed: '실패',
  blocked: '보류(미승인)',
}

function toLocalInput(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function MessagesTab({ ctx }: { ctx: AcCtx }) {
  const { members, schedules, templates, weeklyTemplate, logs, settings, today, overviews, outbox, setOutbox } = ctx
  const [kind, setKind] = useState<MessageKind>('daily_workout')
  const [memberId, setMemberId] = useState(members[0]?.id ?? '')
  const [date, setDate] = useState(today)
  const [at, setAt] = useState(() => toLocalInput(new Date(`${today}T07:00:00`).toISOString()))
  const [approved, setApproved] = useState(false)
  const [extra, setExtra] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [nowInput, setNowInput] = useState(() => toLocalInput(new Date().toISOString()))
  const [failIds, setFailIds] = useState<string[]>([])
  const [permFailIds, setPermFailIds] = useState<string[]>([])

  const member = members.find((m) => m.id === memberId)

  /** 선택 날짜의 개인 훈련 처방(스케줄 우선, 없으면 공통 템플릿 기준 즉석 계산) */
  const workoutFor = (id: string, dateStr: string): PersonalWorkout | null => {
    const mem = members.find((m) => m.id === id)
    if (!mem) return null
    const dayIdx = ((new Date(`${dateStr}T00:00:00Z`).getUTCDay() + 6) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6
    const sch = schedules.find((s) => s.memberId === id && s.weekStart === mondayOf(dateStr))
    const fromSch = sch?.days.find((d) => d.day === dayIdx)?.workout
    if (fromSch) return fromSch.type === 'REST' ? null : fromSch
    if (sch) return null
    const tplId = weeklyTemplate.days.find((d) => d.day === dayIdx)?.templateId
    const tpl = templates.find((t) => t.id === tplId)
    if (!tpl || tpl.type === 'REST') return null
    const overview = overviews.find((o) => o.member.id === id)
    return prescribeWorkout(tpl, {
      member: mem,
      logs: logs.filter((l) => l.memberId === id),
      settings,
      today,
      phase: phaseOnDate(overview?.race ?? null, dateStr),
    })
  }

  const spec = KAKAO_TEMPLATE_SPECS[kind]
  const extraVars = spec.variables.filter((v) => v !== '#{회원명}')

  const built = useMemo(() => {
    if (!member) return null
    if (kind === 'daily_workout') {
      const w = workoutFor(memberId, date)
      return w ? buildDailyMessage({ memberName: member.name, workout: w }) : null
    }
    const weekSch = schedules.find((s) => s.memberId === memberId && s.weekStart === mondayOf(date))
    const weekText = weekSch
      ? weekSch.days
          .filter((d) => d.workout && d.workout.type !== 'REST')
          .map((d) => `${DAY_LABELS[d.day]} ${d.workout!.name} (${summarizeWorkout(d.workout!)})`)
          .join('\n')
      : '스케줄 미생성'
    const defaults: Record<string, string> = {
      '#{주차}': `${mondayOf(date)} 주`,
      '#{주간일정}': weekText,
      '#{훈련명}': workoutFor(memberId, date)?.name ?? '오늘의 훈련',
      '#{대회명}': member.goal.raceName ?? '대회',
      '#{대회일}': member.goal.raceDate ?? '—',
    }
    return buildSimpleMessage({
      kind: kind as Exclude<MessageKind, 'daily_workout'>,
      memberName: member.name,
      values: { ...defaults, ...extra },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, member, memberId, date, extra, schedules, weeklyTemplate, templates, logs, settings, overviews])

  const add = (status: OutboundMessage['status']) => {
    if (!member || !built) return
    const res = queueMessage({
      outbox,
      kind,
      memberId,
      memberName: member.name,
      dateKey: date,
      scheduledAt: new Date(at).toISOString(),
      built,
      approvedByCoach: approved,
      status,
    })
    setOutbox(res.outbox)
    setNote(res.duplicate ? '같은 종류·회원·날짜의 메시지가 이미 큐에 있어 중복 추가하지 않았습니다.' : '큐에 추가했습니다. (실제 발송 아님)')
  }

  const addBulkDaily = () => {
    let list = outbox
    let added = 0
    let dup = 0
    let skipped = 0
    for (const m of members) {
      const w = workoutFor(m.id, date)
      if (!w) {
        skipped += 1
        continue
      }
      const res = queueMessage({
        outbox: list,
        kind: 'daily_workout',
        memberId: m.id,
        memberName: m.name,
        dateKey: date,
        scheduledAt: new Date(at).toISOString(),
        built: buildDailyMessage({ memberName: m.name, workout: w }),
        approvedByCoach: approved,
        status: 'scheduled',
      })
      list = res.outbox
      if (res.duplicate) dup += 1
      else added += 1
    }
    setOutbox(list)
    setNote(`일괄 추가: ${added}건 추가 / 중복 ${dup}건 / 훈련 없음 ${skipped}건 (실제 발송 아님)`)
  }

  const runMock = () => {
    const provider = new MockMessageProvider({ failMemberIds: new Set(failIds), permanentFailIds: new Set(permFailIds) })
    setOutbox(dispatchMock(outbox, provider, new Date(nowInput)))
    setNote('Mock Provider 로 처리했습니다. 네트워크 요청·실제 카카오톡 발송은 없습니다.')
  }

  const setApprovedFor = (id: string, v: boolean) =>
    setOutbox((prev) => prev.map((m) => (m.id === id ? { ...m, approvedByCoach: v } : m)))

  return (
    <div className="space-y-4">
      <Notice tone={LIVE_SENDING_ENABLED ? 'danger' : 'info'}>
        {LIVE_SENDING_ENABLED
          ? '실제 발송이 켜져 있습니다.'
          : '이 화면은 발송 "미리보기"와 Mock 큐만 제공합니다. SOLAPI·Fly.io 에 연결되어 있지 않으며 실제 회원에게 카카오톡·문자·이메일이 발송되지 않습니다.'}
      </Notice>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="메시지 만들기">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="메시지 종류">
              <NativeSelect value={kind} options={MESSAGE_KINDS.map((k) => ({ value: k, label: MESSAGE_KIND_LABELS[k] }))} onChange={(v) => v && setKind(v)} />
            </Field>
            <Field label="회원"><MemberSelect members={members} value={memberId} onChange={setMemberId} /></Field>
            <Field label="대상 날짜(중복 방지 기준)"><TextInput type="date" value={date} onChange={(v) => v && setDate(v)} /></Field>
            <Field label="발송 예약 시각"><TextInput type="datetime-local" value={at} onChange={setAt} /></Field>
          </div>
          {kind !== 'daily_workout' && extraVars.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {extraVars.map((v) => (
                <Field key={v} label={`${v} (비우면 자동)`}>
                  <TextInput value={extra[v]} onChange={(val) => setExtra((p) => ({ ...p, [v]: val }))} />
                </Field>
              ))}
            </div>
          )}
          <CheckRow label="코치 승인 완료로 표시 (미승인은 발송 보류)" checked={approved} onChange={setApproved} />
          <div className="flex flex-wrap gap-2">
            <SmallButton onClick={() => add('draft')} disabled={!built}>초안으로 저장</SmallButton>
            <SmallButton variant="primary" onClick={() => add('scheduled')} disabled={!built}>예약 큐에 추가</SmallButton>
            <SmallButton onClick={addBulkDaily}>이 날짜 전체 회원 오늘의 훈련 일괄 예약</SmallButton>
          </div>
          {note && <Notice>{note}</Notice>}
        </Panel>

        <Panel title="미리보기" description="실제 알림톡 형식과 동일한 구조입니다. (승인된 템플릿 ID 연결 전)">
          {built ? (
            <div className="mx-auto w-full max-w-sm">
              <div className="rounded-2xl bg-[#B2C7D9]/15 p-3">
                <div className="rounded-xl bg-[#FEE500] px-3 py-1.5 text-xs font-semibold text-black">알림톡 도착</div>
                <div className="mt-1 rounded-b-xl rounded-t-md bg-white p-3 text-[13px] leading-relaxed text-zinc-900 shadow">
                  <pre className="whitespace-pre-wrap font-sans">{built.body}</pre>
                  <div className="mt-3 space-y-1.5">
                    {built.buttons.map((b) => (
                      <div key={b} className="rounded border border-zinc-300 bg-zinc-100 py-1.5 text-center text-xs font-medium">
                        {b}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-2 text-[11px] text-muted-foreground">
                템플릿 키 {spec.templateKey} · 승인 템플릿 ID {spec.approvedTemplateId ?? '연결 전'}
              </div>
            </div>
          ) : (
            <Notice tone="warn">해당 날짜에는 이 회원의 훈련이 없습니다(휴식일 또는 스케줄 없음).</Notice>
          )}
        </Panel>
      </div>

      <Panel
        title={`발송 큐 (${outbox.length})`}
        actions={<SmallButton variant="danger" onClick={() => setOutbox([])} disabled={outbox.length === 0}>큐 비우기</SmallButton>}
      >
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-dashed border-border p-3">
          <Field label="Mock 현재 시각"><TextInput type="datetime-local" value={nowInput} onChange={setNowInput} /></Field>
          <Field label="일시 실패 시뮬레이션(재시도 후 성공)">
            <div className="flex max-w-md flex-wrap gap-2">
              {members.slice(0, 6).map((m) => (
                <CheckRow key={m.id} label={m.name.replace('테스트 회원 ', '#')} checked={failIds.includes(m.id)} onChange={(on) => setFailIds((p) => (on ? [...p, m.id] : p.filter((x) => x !== m.id)))} />
              ))}
            </div>
          </Field>
          <Field label="영구 실패 시뮬레이션">
            <div className="flex max-w-md flex-wrap gap-2">
              {members.slice(0, 6).map((m) => (
                <CheckRow key={m.id} label={m.name.replace('테스트 회원 ', '#')} checked={permFailIds.includes(m.id)} onChange={(on) => setPermFailIds((p) => (on ? [...p, m.id] : p.filter((x) => x !== m.id)))} />
              ))}
            </div>
          </Field>
          <SmallButton variant="primary" onClick={runMock}>Mock 발송 실행 (시각 도래분)</SmallButton>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                {['종류', '회원', '예약 시각', '상태', '시도', '코치 승인', '메모'].map((h) => (
                  <th key={h} className="py-2 pr-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {outbox.map((m) => (
                <tr key={m.id} className="border-b border-border/50 align-top">
                  <td className="py-1.5 pr-3">{MESSAGE_KIND_LABELS[m.kind]}</td>
                  <td className="pr-3">{m.memberName}</td>
                  <td className="pr-3 tabular-nums">{new Date(m.scheduledAt).toLocaleString('ko-KR')}</td>
                  <td className="pr-3"><Tag tone={STATUS_TONE[m.status]}>{STATUS_LABEL[m.status]}</Tag></td>
                  <td className="pr-3">{m.attempts}/{m.maxAttempts}</td>
                  <td className="pr-3"><CheckRow label="" checked={m.approvedByCoach} onChange={(v) => setApprovedFor(m.id, v)} /></td>
                  <td className={cn('pr-3', m.lastError && 'text-red-300')}>
                    {m.lastError ?? ''}
                    {m.nextRetryAt && <div className="text-muted-foreground">다음 재시도 {new Date(m.nextRetryAt).toLocaleTimeString('ko-KR')}</div>}
                  </td>
                </tr>
              ))}
              {outbox.length === 0 && (
                <tr><td colSpan={7} className="py-4 text-center text-muted-foreground">큐가 비어 있습니다.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="알림톡 템플릿 변수 구조 (승인 대기)" description="카카오 승인 후 approvedTemplateId 를 연결하면 됩니다. 현재는 미연결 상태입니다.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                {['종류', '템플릿 키', '변수', '버튼', '승인 ID'].map((h) => (
                  <th key={h} className="py-2 pr-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MESSAGE_KINDS.map((k) => (
                <tr key={k} className="border-b border-border/50 align-top">
                  <td className="py-1.5 pr-3">{MESSAGE_KIND_LABELS[k]}</td>
                  <td className="pr-3">{KAKAO_TEMPLATE_SPECS[k].templateKey}</td>
                  <td className="pr-3 text-muted-foreground">{KAKAO_TEMPLATE_SPECS[k].variables.join(' ')}</td>
                  <td className="pr-3">{KAKAO_TEMPLATE_SPECS[k].buttons.join(' / ')}</td>
                  <td className="pr-3"><Tag>미연결</Tag></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}



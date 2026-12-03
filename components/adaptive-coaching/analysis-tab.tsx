'use client'

import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { addDays, formatDuration, formatPace, mondayOf } from '@/lib/adaptive-coaching/format'
import { buildSimpleMessage } from '@/lib/adaptive-coaching/messaging'
import { buildRunReport, type ReportKind } from '@/lib/adaptive-coaching/report'
import type { AcCtx } from './context'
import { queueMessage } from './outbox'
import { Field, MemberSelect, NativeSelect, Notice, Panel, SmallButton, StatCard, TextInput } from './shared'

const KIND_LABEL: Record<ReportKind, string> = { daily: '일간', weekly: '주간', monthly: '월간' }

export function AnalysisTab({ ctx }: { ctx: AcCtx }) {
  const { members, logs, today, outbox, setOutbox } = ctx
  const [memberId, setMemberId] = useState(members[0]?.id ?? '')
  const [kind, setKind] = useState<ReportKind>('weekly')
  const [anchor, setAnchor] = useState(today)
  const [note, setNote] = useState('')

  const member = members.find((m) => m.id === memberId)
  const report = useMemo(() => buildRunReport(logs, memberId, kind, anchor), [logs, memberId, kind, anchor])

  const weekly = useMemo(() => {
    const start = mondayOf(today)
    return Array.from({ length: 8 }, (_, i) => {
      const w = addDays(start, -7 * (7 - i))
      const r = buildRunReport(logs, memberId, 'weekly', w)
      return { week: w.slice(5), km: r.totalDistanceKm, sessions: r.sessions }
    })
  }, [logs, memberId, today])

  const memberLogs = logs.filter((l) => l.memberId === memberId).sort((a, b) => b.date.localeCompare(a.date))

  const queue = () => {
    if (!member) return
    const messageKind = kind === 'monthly' ? 'monthly_report' : 'weekly_report'
    const built = buildSimpleMessage({
      kind: messageKind,
      memberName: member.name,
      values: {
        '#{기간}': `${report.from} ~ ${report.to}`,
        '#{총거리}': `${report.totalDistanceKm}km`,
        '#{총시간}': `${report.totalMinutes}분`,
        '#{평균페이스}': report.avgPaceSecPerKm ? `${formatPace(report.avgPaceSecPerKm)}/km` : '데이터 없음',
        '#{훈련횟수}': `${report.sessions}회`,
      },
    })
    const res = queueMessage({
      outbox,
      kind: messageKind,
      memberId,
      memberName: member.name,
      dateKey: `${report.from}:${report.to}`,
      scheduledAt: new Date().toISOString(),
      built,
    })
    setOutbox(res.outbox)
    setNote(res.duplicate ? '같은 기간 리포트가 이미 큐에 있습니다.' : '카톡 미리보기 큐(초안)에 추가했습니다. 실제 발송되지 않습니다.')
  }

  return (
    <div className="space-y-4">
      <Panel
        title="훈련 결과 리포트"
        description="입력되지 않은 값은 0이 아니라 '—'(데이터 없음)로 표시합니다."
        actions={<SmallButton onClick={queue}>리포트 카톡 미리보기 추가</SmallButton>}
      >
        <div className="flex flex-wrap items-end gap-3">
          <Field label="회원"><MemberSelect members={members} value={memberId} onChange={setMemberId} /></Field>
          <Field label="리포트 종류">
            <NativeSelect
              value={kind}
              options={(['daily', 'weekly', 'monthly'] as const).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
              onChange={(v) => v && setKind(v)}
            />
          </Field>
          <Field label="기준일"><TextInput type="date" value={anchor} onChange={(v) => v && setAnchor(v)} /></Field>
        </div>
        <div className="text-xs text-muted-foreground">
          {KIND_LABEL[kind]} 리포트: {report.from} ~ {report.to}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          <StatCard label="총 훈련 거리" value={report.sessions ? `${report.totalDistanceKm}km` : '—'} />
          <StatCard label="총 훈련 시간" value={report.sessions ? formatDuration(report.totalMinutes * 60) : '—'} />
          <StatCard label="평균 페이스" value={report.avgPaceSecPerKm ? `${formatPace(report.avgPaceSecPerKm)}/km` : '—'} />
          <StatCard label="평균 심박수" value={report.avgHr ?? '—'} hint={report.avgHr ? 'bpm' : '심박 데이터 없음'} />
          <StatCard label="훈련 횟수" value={`${report.sessions}회`} />
          <StatCard label="수행률" value={report.completionRate == null ? '—' : `${Math.round(report.completionRate * 100)}%`} hint={`${report.sessions}/${report.plannedSessions}`} />
          <StatCard label="평균 RPE" value={report.avgRpe ?? '—'} />
        </div>
        {report.sessions === 0 && <Notice tone="warn">선택 기간에 완료된 훈련 기록이 없습니다.</Notice>}
      </Panel>

      <Panel title="최근 8주 주간 거리">
        <div className="h-56 w-full">
          <ResponsiveContainer>
            <BarChart data={weekly} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#a1a1aa' }} />
              <YAxis tick={{ fontSize: 11, fill: '#a1a1aa' }} />
              <Tooltip
                contentStyle={{ background: '#18181b', border: '1px solid #3f3f46', borderRadius: 8, fontSize: 12 }}
                formatter={(v: number) => [`${v}km`, '거리']}
              />
              <Bar dataKey="km" fill="#AAFF00" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      {note && <Notice>{note}</Notice>}

      <Panel title={`훈련 기록 (${memberLogs.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                {['날짜', '계획', '수행', '거리', '시간', '페이스', '심박', 'RPE', '피로', '통증'].map((h) => (
                  <th key={h} className="py-2 pr-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {memberLogs.slice(0, 30).map((l) => (
                <tr key={l.id} className="border-b border-border/50">
                  <td className="py-1.5 pr-3 tabular-nums">{l.date}</td>
                  <td className="pr-3">{l.planned}</td>
                  <td className="pr-3">{l.completed ? '완료' : '미수행'}</td>
                  <td className="pr-3">{l.distanceKm != null ? `${l.distanceKm}km` : '—'}</td>
                  <td className="pr-3">{l.durationMin != null ? `${l.durationMin}분` : '—'}</td>
                  <td className="pr-3">{l.avgPaceSecPerKm ? formatPace(l.avgPaceSecPerKm) : '—'}</td>
                  <td className="pr-3">{l.avgHr ?? '—'}</td>
                  <td className="pr-3">{l.rpe ?? '—'}</td>
                  <td className="pr-3">{l.fatigue ?? '—'}</td>
                  <td className="pr-3">{l.pain ? '있음' : '—'}</td>
                </tr>
              ))}
              {memberLogs.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-4 text-center text-muted-foreground">기록이 없습니다.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}

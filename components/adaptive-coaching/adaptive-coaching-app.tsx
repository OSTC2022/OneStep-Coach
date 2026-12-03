'use client'

import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  acSaveLogs,
  acSaveMembers,
  acSaveSchedules,
  acSaveSettings,
  acSaveTemplates,
  acSaveWeeklyTemplate,
  acUnregisterMember,
  type AcLoaded,
} from '@/lib/actions/adaptive-coaching'
import { DEFAULT_SETTINGS, cloneSettings, type AdminSettings } from '@/lib/adaptive-coaching/config'
import { buildOverview } from '@/lib/adaptive-coaching/health'
import { LIVE_SENDING_ENABLED, type OutboundMessage } from '@/lib/adaptive-coaching/messaging'
import { buildMockData } from '@/lib/adaptive-coaching/mock-data'
import type { WeeklyTemplate } from '@/lib/adaptive-coaching/schedule'
import type {
  MemberProfile,
  MemberWeeklySchedule,
  TrainingLog,
  WorkoutTemplate,
} from '@/lib/adaptive-coaching/types'
import { AnalysisTab } from './analysis-tab'
import type { AcCtx, ProposalDecision } from './context'
import { ConditionTab } from './condition-tab'
import { DashboardTab } from './dashboard-tab'
import { LibraryTab } from './library-tab'
import { MembersTab } from './members-tab'
import { MessagesTab } from './messages-tab'
import { PrescriptionTab } from './prescription-tab'
import { RaceTab } from './race-tab'
import { ScheduleTab } from './schedule-tab'
import { SettingsTab } from './settings-tab'
import { Notice, SmallButton, useDbSyncList, usePersistentState, type SyncStatus } from './shared'

const TABS = [
  { id: 'dashboard', label: '코칭 대시보드' },
  { id: 'members', label: '회원 관리' },
  { id: 'library', label: '훈련 프로그램' },
  { id: 'schedule', label: '주간 스케줄' },
  { id: 'prescription', label: '자동 훈련 처방' },
  { id: 'race', label: '대회 준비' },
  { id: 'condition', label: '회원 컨디션' },
  { id: 'analysis', label: '훈련 결과 분석' },
  { id: 'messages', label: '카카오톡 미리보기' },
  { id: 'settings', label: '처방 기준 설정' },
] as const

export type AcInitial =
  | { mode: 'db'; data: AcLoaded }
  | { mode: 'local'; reason: 'not_ready' | 'error'; message: string }

/** DB 모드면 서버에서 받은 값을 그대로 쓰고, 연습 모드면 localStorage 를 쓴다. */
function useModeState<T>(
  key: string,
  localSeed: T | (() => T),
  dbValue: T | undefined,
): [T, Dispatch<SetStateAction<T>>, () => void] {
  const isDb = dbValue !== undefined
  const persistent = usePersistentState<T>(key, localSeed, !isDb)
  const [dbState, setDbState] = useState<T>(dbValue as T)
  return isDb ? [dbState, setDbState, () => {}] : persistent
}

export function AdaptiveCoachingApp({ today, initial }: { today: string; initial: AcInitial }) {
  const db = initial.mode === 'db' ? initial.data : undefined
  const dbMode = db !== undefined
  const seed = useMemo(() => buildMockData(today), [today])

  const [settings, setSettings, resetSettings] = useModeState<AdminSettings>(
    'settings',
    () => cloneSettings(DEFAULT_SETTINGS),
    db ? (db.settings ?? cloneSettings(DEFAULT_SETTINGS)) : undefined,
  )
  const [members, setMembers, resetMembers] = useModeState<MemberProfile[]>('members', seed.members, db?.members)
  const [templates, setTemplates, resetTemplates] = useModeState<WorkoutTemplate[]>(
    'templates',
    seed.templates,
    db?.templates,
  )
  const [weeklyTemplate, setWeeklyTemplate, resetWeekly] = useModeState<WeeklyTemplate>(
    'weekly-template',
    seed.weeklyTemplate,
    db?.weeklyTemplate,
  )
  const [logs, setLogs, resetLogs] = useModeState<TrainingLog[]>('logs', seed.logs, db?.logs)
  const [schedules, setSchedules, resetSchedules] = useModeState<MemberWeeklySchedule[]>(
    'schedules',
    [],
    db?.schedules,
  )
  // 아래 둘은 두 모드 모두 이 브라우저에만 저장(연습용)
  const [previousSchedules, setPreviousSchedules, resetPrev] = usePersistentState<MemberWeeklySchedule[]>(
    'schedules-prev',
    [],
  )
  const [outbox, setOutbox, resetOutbox] = usePersistentState<OutboundMessage[]>('outbox', [])
  const [decisions, setDecisions, resetDecisions] = usePersistentState<ProposalDecision[]>('decisions', [])

  // ── DB 저장 동기화 ──
  const [status, setStatus] = useState<SyncStatus>({ state: 'idle' })
  const [retryTick, setRetryTick] = useState(0)

  const markMemberSaved = useDbSyncList<MemberProfile>({
    enabled: dbMode,
    items: members,
    initial: db?.members ?? [],
    keyOf: (m) => m.id,
    save: async (changed, removed) => {
      for (const id of removed) {
        const r = await acUnregisterMember(id)
        if (!r.ok) return r
      }
      return changed.length ? acSaveMembers(changed) : { ok: true }
    },
    onStatus: setStatus,
    retryTick,
  })
  useDbSyncList<WorkoutTemplate>({
    enabled: dbMode,
    items: templates,
    initial: db?.templates ?? [],
    keyOf: (t) => t.id,
    save: (changed, removed) => acSaveTemplates(changed, removed),
    onStatus: setStatus,
    retryTick,
  })
  useDbSyncList<WeeklyTemplate>({
    enabled: dbMode,
    items: useMemo(() => [weeklyTemplate], [weeklyTemplate]),
    initial: db ? [db.weeklyTemplate] : [],
    keyOf: (w) => w.id,
    save: (changed) => (changed[0] ? acSaveWeeklyTemplate(changed[0]) : Promise.resolve({ ok: true as const })),
    onStatus: setStatus,
    retryTick,
  })
  useDbSyncList<MemberWeeklySchedule>({
    enabled: dbMode,
    items: schedules,
    initial: db?.schedules ?? [],
    keyOf: (s) => `${s.memberId}:${s.weekStart}`,
    save: (changed) => acSaveSchedules(changed),
    onStatus: setStatus,
    retryTick,
  })
  useDbSyncList<TrainingLog>({
    enabled: dbMode,
    items: logs,
    initial: db?.logs ?? [],
    keyOf: (l) => l.id,
    save: (changed) => acSaveLogs(changed),
    onStatus: setStatus,
    retryTick,
  })
  useDbSyncList<AdminSettings>({
    enabled: dbMode,
    items: useMemo(() => [settings], [settings]),
    initial: db ? [db.settings ?? cloneSettings(DEFAULT_SETTINGS)] : [],
    keyOf: () => 'default',
    save: (changed) => (changed[0] ? acSaveSettings(changed[0]) : Promise.resolve({ ok: true as const })),
    onStatus: setStatus,
    retryTick,
  })

  const overviews = useMemo(
    () => members.map((m) => buildOverview(m, logs, settings, today)),
    [members, logs, settings, today],
  )

  const ctx: AcCtx = {
    today,
    dbMode,
    markMemberSaved,
    settings,
    setSettings,
    members,
    setMembers,
    templates,
    setTemplates,
    weeklyTemplate,
    setWeeklyTemplate,
    logs,
    setLogs,
    schedules,
    setSchedules,
    previousSchedules,
    setPreviousSchedules,
    outbox,
    setOutbox,
    decisions,
    setDecisions,
    overviews,
  }

  const resetAll = () => {
    if (!window.confirm('이 연습 페이지의 로컬 변경을 모두 지우고 가상 회원 초기값으로 되돌릴까요? (운영 데이터에는 영향 없음)')) {
      return
    }
    ;[resetSettings, resetMembers, resetTemplates, resetWeekly, resetLogs, resetSchedules, resetPrev, resetOutbox, resetDecisions].forEach(
      (fn) => fn(),
    )
    window.location.reload()
  }

  return (
    <div className="space-y-4 pt-12 lg:pt-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.25em] text-primary">ONE STEP</p>
          <h1 className="text-2xl font-bold lg:text-3xl">ADAPTIVE COACHING</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            회원 수준·컨디션·목표 대회에 맞춰 훈련을 자동 처방하는 규칙 기반 코칭 모듈 (관리자 전용)
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap justify-end gap-1.5 text-[11px]">
            {dbMode ? (
              <span className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-emerald-300">
                DB 연결 · 실제 회원
              </span>
            ) : (
              <span className="rounded-md border border-yellow-500/40 bg-yellow-500/10 px-2 py-1 text-yellow-200">
                연습 모드 · 가상 회원
              </span>
            )}
            <span
              className={
                LIVE_SENDING_ENABLED
                  ? 'rounded-md border border-red-500/50 bg-red-500/10 px-2 py-1 text-red-300'
                  : 'rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-emerald-300'
              }
            >
              실제 발송 {LIVE_SENDING_ENABLED ? 'ON' : 'OFF (Mock 전용)'}
            </span>
            {dbMode && status.state !== 'idle' && (
              <span
                className={
                  status.state === 'error'
                    ? 'rounded-md border border-red-500/50 bg-red-500/10 px-2 py-1 text-red-300'
                    : 'rounded-md border border-border bg-muted/40 px-2 py-1 text-muted-foreground'
                }
              >
                {status.state === 'saving' && '저장 중…'}
                {status.state === 'saved' && 'DB 저장됨'}
                {status.state === 'error' && `저장 실패: ${status.message ?? ''}`}
              </span>
            )}
          </div>
          <div className="flex gap-2">
            {dbMode && status.state === 'error' && (
              <SmallButton variant="primary" onClick={() => setRetryTick((n) => n + 1)}>
                다시 저장
              </SmallButton>
            )}
            {!dbMode && (
              <SmallButton variant="danger" onClick={resetAll}>
                가상 회원 초기값으로 되돌리기
              </SmallButton>
            )}
          </div>
        </div>
      </div>

      {initial.mode === 'local' && (
        <Notice tone={initial.reason === 'error' ? 'danger' : 'warn'}>
          {initial.reason === 'not_ready'
            ? '코칭용 DB 테이블이 아직 없어 연습 모드(가상 회원)로 동작 중입니다. supabase/add-adaptive-coaching.sql 을 Supabase SQL Editor 에서 실행하면 실제 회원 연결 모드로 바뀝니다.'
            : `DB 를 읽지 못해 연습 모드로 동작 중입니다: ${initial.message}`}
        </Notice>
      )}
      {dbMode && (
        <Notice>
          실제 회원 데이터에 연결된 모드입니다. 회원 이름·나이·키·몸무게는 기존 회원 정보를 그대로 가져오며 여기서 수정하지 않습니다.
          입력한 코칭 정보는 자동으로 DB에 저장됩니다. 카카오톡·문자는 발송되지 않습니다(미리보기/Mock 전용).
        </Notice>
      )}

      <Tabs defaultValue="dashboard" className="gap-4">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="h-auto w-max flex-nowrap gap-1 bg-muted/40 p-1">
            {TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="whitespace-nowrap px-3 py-1.5 text-sm">
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="dashboard">
          <DashboardTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="members">
          <MembersTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="library">
          <LibraryTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="schedule">
          <ScheduleTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="prescription">
          <PrescriptionTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="race">
          <RaceTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="condition">
          <ConditionTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="analysis">
          <AnalysisTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="messages">
          <MessagesTab ctx={ctx} />
        </TabsContent>
        <TabsContent value="settings">
          <SettingsTab ctx={ctx} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

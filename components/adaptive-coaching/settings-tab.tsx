'use client'

import { DEFAULT_SETTINGS, cloneSettings, type AdminSettings } from '@/lib/adaptive-coaching/config'
import {
  PACE_ZONE_KEYS,
  PACE_ZONE_LABELS,
  RECORD_LEVELS,
  TRAINING_PHASES,
  VOLUME_LEVELS,
  GOAL_EVENTS,
} from '@/lib/adaptive-coaching/types'
import type { AcCtx } from './context'
import { CheckRow, DurationInput, Field, NativeSelect, NumInput, Notice, Panel, SmallButton } from './shared'

export function SettingsTab({ ctx }: { ctx: AcCtx }) {
  const { settings, setSettings } = ctx
  const edit = (fn: (s: AdminSettings) => void) =>
    setSettings((prev) => {
      const next = cloneSettings(prev)
      fn(next)
      return next
    })

  const levels = RECORD_LEVELS.filter((l) => l !== 'STARTER')

  return (
    <div className="space-y-4">
      <Notice tone="warn">
        아래 기본값은 기능 테스트용 초기값입니다. 실제 회원에게 적용하기 전에 코치진이 검토·조정해야 합니다.
        변경 내용은 이 브라우저(localStorage)에만 저장되며 서버·DB에는 저장되지 않습니다.
      </Notice>

      <Panel
        title="페이스 계산 방식"
        actions={<SmallButton variant="danger" onClick={() => setSettings(cloneSettings(DEFAULT_SETTINGS))}>기본값으로 복원</SmallButton>}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="기본 방식">
            <NativeSelect
              value={settings.paceMethod}
              options={[
                { value: 'onestep', label: '원스텝 배수 방식 (5K 환산 페이스 × 배수)' },
                { value: 'fitness_index', label: '체력지수 방식 (VDOT 유사, 공식 VDOT 아님)' },
              ]}
              onChange={(v) => v && edit((s) => { s.paceMethod = v })}
            />
          </Field>
          <Field label="전체 페이스 보정(초/km)" hint="계산된 모든 구간에 더해집니다">
            <NumInput value={settings.paceAdjustSecPerKm} step={1} onChange={(v) => edit((s) => { s.paceAdjustSecPerKm = v ?? 0 })} />
          </Field>
        </div>
      </Panel>

      <Panel title="기록 수준 분류 기준 (5K 환산 기록 — 이 시간 미만이면 해당 수준)" description="형식 mm:ss. 위 기준보다 느리면 BEGINNER/STARTER 로 분류됩니다.">
        {(['M', 'F'] as const).map((g) => (
          <div key={g} className="space-y-1">
            <div className="text-xs font-semibold">{g === 'M' ? '남성' : '여성'}</div>
            <div className="grid gap-3 sm:grid-cols-4">
              {levels.map((l) => (
                <Field key={l} label={`${l} 미만`}>
                  <DurationInput value={settings.classification.record[g][l]} onChange={(v) => v && edit((s) => { s.classification.record[g][l] = v })} />
                </Field>
              ))}
            </div>
          </div>
        ))}
      </Panel>

      <Panel title="훈련량 수준 분류 (최근 4주 주간 평균 km 이상)">
        <div className="grid gap-3 sm:grid-cols-5">
          <Field label="HIGH VOLUME 이상"><NumInput value={settings.classification.volume.high} onChange={(v) => edit((s) => { s.classification.volume.high = v ?? 0 })} /></Field>
          <Field label="MEDIUM VOLUME 이상"><NumInput value={settings.classification.volume.medium} onChange={(v) => edit((s) => { s.classification.volume.medium = v ?? 0 })} /></Field>
          <Field label="LOW VOLUME 이상"><NumInput value={settings.classification.volume.low} onChange={(v) => edit((s) => { s.classification.volume.low = v ?? 0 })} /></Field>
          <Field label="기록 유효기간(일)"><NumInput value={settings.classification.staleRecordDays} onChange={(v) => edit((s) => { s.classification.staleRecordDays = v ?? 0 })} /></Field>
          <Field label="RETURN TO RUN 공백(일)"><NumInput value={settings.classification.returnToRunAbsenceDays} onChange={(v) => edit((s) => { s.classification.returnToRunAbsenceDays = v ?? 0 })} /></Field>
        </div>
      </Panel>

      {(
        [
          ['onestepZones', '원스텝 방식 구간 (5K 페이스 대비 배수, 작을수록 빠름)'],
          ['fitnessZones', '체력지수 방식 구간 (최대 능력 대비 강도 비율)'],
        ] as const
      ).map(([key, title]) => (
        <Panel key={key} title={title}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-1.5 font-medium">구간</th>
                  <th className="font-medium">최소</th>
                  <th className="font-medium">최대</th>
                </tr>
              </thead>
              <tbody>
                {PACE_ZONE_KEYS.map((z) => (
                  <tr key={z} className="border-b border-border/50">
                    <td className="py-1 pr-3">{PACE_ZONE_LABELS[z]}</td>
                    <td className="pr-2"><NumInput value={settings[key][z].min} step={0.01} onChange={(v) => edit((s) => { s[key][z].min = v ?? 0 })} /></td>
                    <td><NumInput value={settings[key][z].max} step={0.01} onChange={(v) => edit((s) => { s[key][z].max = v ?? 0 })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}

      <Panel title="수준별 처방 규칙">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-1.5 font-medium">수준</th>
                <th className="font-medium">반복 횟수 배수</th>
                <th className="font-medium">반복 거리 상한(m)</th>
                <th className="font-medium">총 거리 배수</th>
                <th className="font-medium">런/워크 방식</th>
                <th className="font-medium">회복 비율</th>
              </tr>
            </thead>
            <tbody>
              {RECORD_LEVELS.map((l) => (
                <tr key={l} className="border-b border-border/50">
                  <td className="py-1 pr-3 font-medium">{l}</td>
                  <td className="pr-2"><NumInput value={settings.levelRules[l].repsScale} step={0.05} onChange={(v) => edit((s) => { s.levelRules[l].repsScale = v ?? 1 })} /></td>
                  <td className="pr-2"><NumInput value={settings.levelRules[l].repDistanceCapM} onChange={(v) => edit((s) => { s.levelRules[l].repDistanceCapM = v })} placeholder="제한 없음" /></td>
                  <td className="pr-2"><NumInput value={settings.levelRules[l].volumeScale} step={0.05} onChange={(v) => edit((s) => { s.levelRules[l].volumeScale = v ?? 1 })} /></td>
                  <td className="pr-2">
                    <CheckRow label="사용" checked={settings.levelRules[l].mode === 'run_walk'} onChange={(on) => edit((s) => { s.levelRules[l].mode = on ? 'run_walk' : 'normal' })} />
                  </td>
                  <td><NumInput value={settings.recoveryRatio[l]} step={0.05} onChange={(v) => edit((s) => { s.recoveryRatio[l] = v ?? 1 })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="훈련량 계수">
          <div className="grid gap-3 sm:grid-cols-2">
            {VOLUME_LEVELS.map((v) => (
              <Field key={v} label={v}><NumInput value={settings.volumeFactor[v]} step={0.05} onChange={(n) => edit((s) => { s.volumeFactor[v] = n ?? 1 })} /></Field>
            ))}
          </div>
        </Panel>
        <Panel title="훈련 주기 계수">
          <div className="grid gap-3 sm:grid-cols-4">
            {TRAINING_PHASES.map((p) => (
              <Field key={p} label={p}><NumInput value={settings.phaseFactor[p]} step={0.05} onChange={(n) => edit((s) => { s.phaseFactor[p] = n ?? 1 })} /></Field>
            ))}
          </div>
        </Panel>
      </div>

      <Panel title="안전 기준">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="연속 고강도 허용(일)"><NumInput value={settings.safety.maxConsecutiveHard} onChange={(v) => edit((s) => { s.safety.maxConsecutiveHard = v ?? 1 })} /></Field>
          <Field label="피로도 회복 전환(≥)"><NumInput value={settings.safety.fatigueRecoveryThreshold} onChange={(v) => edit((s) => { s.safety.fatigueRecoveryThreshold = v ?? 7 })} /></Field>
          <Field label="피로도 휴식 권장(≥)"><NumInput value={settings.safety.fatigueRestThreshold} onChange={(v) => edit((s) => { s.safety.fatigueRestThreshold = v ?? 9 })} /></Field>
          <Field label="주간 거리 급증 배수"><NumInput value={settings.safety.weeklySpikeRatio} step={0.05} onChange={(v) => edit((s) => { s.safety.weeklySpikeRatio = v ?? 1.3 })} /></Field>
          <Field label="주간 고강도 한도(회)"><NumInput value={settings.safety.hardPerWeekLimit} onChange={(v) => edit((s) => { s.safety.hardPerWeekLimit = v ?? 3 })} /></Field>
          <Field label="롱런 증가 배수"><NumInput value={settings.safety.longRunGrowthRatio} step={0.05} onChange={(v) => edit((s) => { s.safety.longRunGrowthRatio = v ?? 1.15 })} /></Field>
          <div className="flex items-end pb-1">
            <CheckRow label="통증 시 고강도 차단" checked={settings.safety.blockHardOnPain} onChange={(v) => edit((s) => { s.safety.blockHardOnPain = v })} />
          </div>
        </div>
      </Panel>

      <Panel title="대회 준비 기준" description="지원 준비 기간: 4/8/10/12/16/20주. 종목별 최소 준비 기간·주간 거리는 무리한 계획 판단에 쓰입니다.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-1.5 font-medium">종목</th>
                <th className="font-medium">권장 최소 준비(주)</th>
                <th className="font-medium">권장 최소 주간 거리(km)</th>
              </tr>
            </thead>
            <tbody>
              {GOAL_EVENTS.filter((e) => e !== 'FITNESS' && e !== 'WEIGHT MANAGEMENT').map((e) => (
                <tr key={e} className="border-b border-border/50">
                  <td className="py-1 pr-3">{e}</td>
                  <td className="pr-2"><NumInput value={settings.race.minWeeksByEvent[e]} onChange={(v) => edit((s) => { s.race.minWeeksByEvent[e] = v ?? 0 })} /></td>
                  <td><NumInput value={settings.race.minWeeklyKmByEvent[e]} onChange={(v) => edit((s) => { s.race.minWeeklyKmByEvent[e] = v ?? 0 })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="주당 허용 개선율(%)"><NumInput value={settings.race.improvementPctPerWeek} step={0.1} onChange={(v) => edit((s) => { s.race.improvementPctPerWeek = v ?? 0 })} /></Field>
          <Field label="최대 개선율(%)"><NumInput value={settings.race.maxImprovementPct} step={0.5} onChange={(v) => edit((s) => { s.race.maxImprovementPct = v ?? 0 })} /></Field>
        </div>
      </Panel>
    </div>
  )
}

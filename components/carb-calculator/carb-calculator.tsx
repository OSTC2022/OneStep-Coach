'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  CARB_DISCLAIMER,
  CARB_DIET_MODES,
  CARB_HEIGHT_MAX_CM,
  CARB_HEIGHT_MIN_CM,
  CARB_INTENSITIES,
  CARB_MEAL_NOTE,
  CARB_MEAL_PLANS,
  CARB_RUN_TIMES,
  carbStorageKey,
  CARB_WEIGHT_MAX_KG,
  CARB_WEIGHT_MIN_KG,
  DEFAULT_CARB_SETTINGS,
  bmiReferenceLabel,
  calculateBmi,
  carbCoefficient,
  LONG_DISTANCE_BMI,
  longDistanceBmiStatus,
  carbFoodGuideRange,
  carbGramRange,
  clampCarbWeight,
  dietModeFromLegacy,
  dietModeLabel,
  estimateDailyTargetKcal,
  formatCarbHeight,
  formatCarbResultText,
  intensityLabel,
  intensityShortLabel,
  mealPlanLabel,
  mealPortions,
  parseCarbHeight,
  parseTargetWeight,
  proteinGramRange,
  runTimeLabel,
  settingsFromSearchParams,
  settingsToSearchParams,
  type CarbDietMode,
  type CarbIntensityId,
  type CarbMealPlan,
  type CarbRunTime,
  type CarbSettings,
} from '@/lib/carb-calculator'
import { saveMemberProfileHeight, saveMemberTargetWeight } from '@/lib/actions/member-body-records'
import { NutritionCoachChat } from '@/components/carb-calculator/nutrition-coach-chat'
import { cn } from '@/lib/utils'

type CarbCalculatorProps = {
  className?: string
  embedded?: boolean
  memberId?: string | null
  profileHeightCm?: number | null
  syncedWeightKg?: number | null
  weightSyncKey?: number
  syncedTargetWeightKg?: number | null
  afterCoach?: ReactNode
  recordDisabled?: boolean
  onRecord?: (input: {
    weightKg: number
    targetWeightKg: number | null
    heightCm: number | null
  }) => Promise<{ error?: string } | void>
}

function normalizeSettings(raw: Partial<CarbSettings> | null | undefined): CarbSettings {
  const dietMode = dietModeFromLegacy(Boolean(raw?.diet), raw?.dietMode)
  return {
    ...DEFAULT_CARB_SETTINGS,
    ...raw,
    weightKg: clampCarbWeight(Number(raw?.weightKg ?? DEFAULT_CARB_SETTINGS.weightKg)),
    dietMode,
    diet: dietMode !== 'maintain',
    heightCm: raw?.heightCm != null ? parseCarbHeight(String(raw.heightCm)) : null,
    targetWeightKg:
      raw?.targetWeightKg != null ? parseTargetWeight(String(raw.targetWeightKg)) : null,
  }
}

function readStoredSettings(memberId?: string | null): CarbSettings | null {
  try {
    const raw = localStorage.getItem(carbStorageKey(memberId))
    if (!raw) return null
    return normalizeSettings(JSON.parse(raw) as Partial<CarbSettings>)
  } catch {
    return null
  }
}

async function copyText(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value)
    return
  }
  const area = document.createElement('textarea')
  area.value = value
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.left = '-9999px'
  document.body.appendChild(area)
  area.select()
  document.execCommand('copy')
  document.body.removeChild(area)
}

const optionClass = (selected: boolean) =>
  cn(
    'flex min-h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition-colors whitespace-nowrap sm:px-2.5 sm:text-xs',
    selected
      ? 'border-primary/60 bg-primary/15 text-primary shadow-[0_0_16px_-8px] shadow-primary/70'
      : 'border-border/80 bg-black/40 text-foreground/90 hover:border-primary/35',
  )

const compactInputClass =
  'h-9 w-full rounded-md border border-border/80 bg-black/40 px-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary/70'

export function CarbCalculator({
  className,
  embedded = false,
  memberId = null,
  profileHeightCm = null,
  syncedWeightKg = null,
  weightSyncKey = 0,
  syncedTargetWeightKg = null,
  afterCoach = null,
  recordDisabled = false,
  onRecord,
}: CarbCalculatorProps) {
  const [settings, setSettings] = useState<CarbSettings>(DEFAULT_CARB_SETTINGS)
  const [heightInput, setHeightInput] = useState('')
  const [weightInput, setWeightInput] = useState(DEFAULT_CARB_SETTINGS.weightKg.toFixed(1))
  const [targetInput, setTargetInput] = useState('')
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const [recording, setRecording] = useState(false)
  const [compact, setCompact] = useState(false)
  const savedHeightRef = useRef<number | null>(null)
  const savedTargetRef = useRef<number | null>(null)
  const appliedSyncKeyRef = useRef<number | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const fromUrl = settingsFromSearchParams(params)
    const next = normalizeSettings(fromUrl ?? readStoredSettings(memberId) ?? DEFAULT_CARB_SETTINGS)
    const profileHeight =
      profileHeightCm != null ? parseCarbHeight(String(profileHeightCm)) : null
    if (!params.has('h') && profileHeight != null) {
      next.heightCm = profileHeight
    }
    if (!params.has('tw') && syncedTargetWeightKg != null && next.targetWeightKg == null) {
      next.targetWeightKg = parseTargetWeight(String(syncedTargetWeightKg))
    }
    savedHeightRef.current = next.heightCm
    savedTargetRef.current = next.targetWeightKg
    setSettings(next)
    setHeightInput(next.heightCm != null ? formatCarbHeight(next.heightCm) : '')
    setWeightInput(next.weightKg.toFixed(1))
    setTargetInput(next.targetWeightKg != null ? next.targetWeightKg.toFixed(1) : '')
    setReady(true)
  }, [memberId, profileHeightCm, syncedTargetWeightKg])

  useEffect(() => {
    if (!ready || weightSyncKey <= 0) return
    if (appliedSyncKeyRef.current === weightSyncKey) return
    appliedSyncKeyRef.current = weightSyncKey
    const nextWeight = syncedWeightKg != null ? clampCarbWeight(syncedWeightKg) : null
    const nextTarget =
      syncedTargetWeightKg != null ? parseTargetWeight(String(syncedTargetWeightKg)) : null
    setSettings((current) => ({
      ...current,
      weightKg: nextWeight ?? current.weightKg,
      targetWeightKg: nextTarget,
    }))
    if (nextWeight != null) setWeightInput(nextWeight.toFixed(1))
    setTargetInput(nextTarget != null ? nextTarget.toFixed(1) : '')
    savedTargetRef.current = nextTarget
  }, [ready, syncedWeightKg, syncedTargetWeightKg, weightSyncKey])

  useEffect(() => {
    const storageId = `onestep-diet-coach-compact:${memberId ?? 'guest'}`
    try {
      setCompact(localStorage.getItem(storageId) === '1')
    } catch {
      setCompact(false)
    }
    if (!memberId) return
    let cancelled = false
    void fetch(`/api/nutrition-chat?prefs=1&memberId=${encodeURIComponent(memberId)}`)
      .then((response) => response.json().catch(() => null))
      .then(
        (payload: { compactMode?: boolean; missingColumn?: boolean; saveError?: string | null } | null) => {
          if (cancelled || !payload || payload.saveError || payload.missingColumn) return
          setCompact(Boolean(payload.compactMode))
        },
      )
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [memberId])

  async function changeCompact(next: boolean) {
    setCompact(next)
    try {
      localStorage.setItem(`onestep-diet-coach-compact:${memberId ?? 'guest'}`, next ? '1' : '0')
    } catch {
      // 사생활 모드에서는 기기 저장을 건너뛴다.
    }
    if (!memberId) return
    try {
      const response = await fetch('/api/nutrition-chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, compactMode: next }),
      })
      const payload = (await response.json().catch(() => null)) as {
        saveError?: string | null
        missingColumn?: boolean
      } | null
      if (payload?.saveError && !payload.missingColumn) toast.error(payload.saveError)
    } catch {
      // 서버 저장에 실패해도 이 기기의 localStorage 설정으로 계속 동작한다.
    }
  }

  useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(carbStorageKey(memberId), JSON.stringify(settings))
    } catch {
      // 사생활 모드 등에서는 저장을 건너뛴다.
    }
  }, [ready, memberId, settings])

  useEffect(() => {
    if (!ready || !memberId || settings.heightCm == null) return
    if (savedHeightRef.current === settings.heightCm) return
    const height = settings.heightCm
    const timer = window.setTimeout(() => {
      void saveMemberProfileHeight(memberId, height).then((result) => {
        if (!result.error) savedHeightRef.current = height
      })
    }, 600)
    return () => window.clearTimeout(timer)
  }, [ready, memberId, settings.heightCm])

  useEffect(() => {
    if (!ready || !memberId || onRecord) return
    if (savedTargetRef.current === settings.targetWeightKg) return
    const target = settings.targetWeightKg
    const timer = window.setTimeout(() => {
      void saveMemberTargetWeight(memberId, target).then((result) => {
        if (!result.error) savedTargetRef.current = target
      })
    }, 600)
    return () => window.clearTimeout(timer)
  }, [ready, memberId, onRecord, settings.targetWeightKg])

  const coefficient = carbCoefficient(settings.intensity, settings.dietMode)
  const carbs = carbGramRange(settings.weightKg, settings.intensity, settings.dietMode)
  const protein = proteinGramRange(settings.weightKg, settings.dietMode)
  const dailyTargetKcal = estimateDailyTargetKcal(
    settings.weightKg,
    settings.heightCm,
    settings.intensity,
    settings.dietMode,
    settings.targetWeightKg,
  )
  const portions = useMemo(
    () =>
      mealPortions(
        settings.weightKg,
        settings.intensity,
        settings.dietMode,
        settings.runTime,
        settings.meals,
      ),
    [settings],
  )
  const bmi =
    settings.heightCm != null ? calculateBmi(settings.weightKg, settings.heightCm) : null
  const heightInvalid = heightInput.trim() !== '' && parseCarbHeight(heightInput) == null

  function patch(partial: Partial<CarbSettings>) {
    setSettings((current) => {
      const next = { ...current, ...partial }
      if (partial.dietMode) {
        next.diet = partial.dietMode !== 'maintain'
      }
      return next
    })
  }

  function shareUrl() {
    const params = settingsToSearchParams(settings)
    return `${window.location.origin}/carb-calculator?${params.toString()}`
  }

  async function handleCopyResult() {
    try {
      await copyText(formatCarbResultText(settings))
      toast.success('결과를 복사했습니다.')
    } catch {
      toast.error('결과를 복사하지 못했습니다.')
    }
  }

  async function handleCopyLink() {
    try {
      await copyText(shareUrl())
      toast.success('공유 링크를 복사했습니다. 링크에 체중이 포함됩니다.')
    } catch {
      toast.error('공유 링크를 복사하지 못했습니다.')
    }
  }

  function handleSave() {
    try {
      localStorage.setItem(carbStorageKey(memberId), JSON.stringify(settings))
      toast.success('이 기기에 저장했습니다. 서버에는 저장되지 않습니다.')
    } catch {
      toast.error('이 기기 저장에 실패했습니다.')
    }
  }

  async function handleRecord() {
    const parsedWeight = Number(weightInput)
    if (!weightInput.trim() || !Number.isFinite(parsedWeight)) {
      toast.error('오늘 체중을 입력해 주세요. 예: 74.0')
      return
    }
    const weightKg = clampCarbWeight(parsedWeight)
    if (Math.abs(weightKg - parsedWeight) > 0.05) {
      toast.error(`오늘 체중은 ${CARB_WEIGHT_MIN_KG}–${CARB_WEIGHT_MAX_KG}kg로 입력해 주세요.`)
      return
    }

    const trimmedTarget = targetInput.trim()
    const parsedTarget = trimmedTarget ? Number(trimmedTarget) : null
    if (trimmedTarget && (parsedTarget == null || !Number.isFinite(parsedTarget))) {
      toast.error('목표 체중을 올바르게 입력해 주세요.')
      return
    }
    const targetWeightKg = parsedTarget != null ? parseTargetWeight(trimmedTarget) : null
    if (parsedTarget != null && (targetWeightKg == null || Math.abs(targetWeightKg - parsedTarget) > 0.05)) {
      toast.error(`목표 체중은 ${CARB_WEIGHT_MIN_KG}–${CARB_WEIGHT_MAX_KG}kg로 입력해 주세요.`)
      return
    }

    const heightCm = heightInput.trim() ? parseCarbHeight(heightInput) : settings.heightCm
    if (heightInput.trim() && heightCm == null) {
      toast.error(`키는 ${CARB_HEIGHT_MIN_CM}–${CARB_HEIGHT_MAX_CM}cm로 입력해 주세요.`)
      return
    }

    const nextSettings = {
      ...settings,
      weightKg,
      targetWeightKg,
      heightCm: heightCm ?? settings.heightCm,
    }
    setSettings(nextSettings)
    setWeightInput(weightKg.toFixed(1))
    setTargetInput(targetWeightKg != null ? targetWeightKg.toFixed(1) : '')

    try {
      localStorage.setItem(carbStorageKey(memberId), JSON.stringify(nextSettings))
    } catch {
      // 사생활 모드에서는 기기 저장을 건너뛴다.
    }

    if (!onRecord) return
    setRecording(true)
    const result = await onRecord({
      weightKg,
      targetWeightKg,
      heightCm: nextSettings.heightCm,
    })
    setRecording(false)
    if (result?.error) {
      toast.error(result.error)
      return
    }
    savedTargetRef.current = targetWeightKg
    if (nextSettings.heightCm != null) savedHeightRef.current = nextSettings.heightCm
    toast.success('오늘 체중과 목표를 저장했습니다.')
  }

  return (
    <section
      className={cn(
        'mx-auto w-full min-w-0 text-foreground',
        embedded
          ? 'max-w-none p-2 sm:p-3'
          : 'max-w-5xl rounded-xl border border-primary/35 bg-zinc-950/90 p-4 shadow-[0_0_28px_-16px] shadow-primary/50 sm:p-6',
        className,
      )}
      aria-label="체중관리"
    >
      {compact ? null : (
        <>
      <p className="text-[11px] font-semibold tracking-[0.16em] text-primary">
        ONE STEP TRAINING CENTER
      </p>
      <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground">체중관리</h2>
        </>
      )}

      {compact ? (
        <p className="text-sm font-semibold text-foreground">
          {settings.weightKg.toFixed(1)}kg
          {settings.targetWeightKg != null ? ` → ${settings.targetWeightKg.toFixed(1)}kg` : ''}
          {` · ${dietModeLabel(settings.dietMode)}`}
        </p>
      ) : (
      <div className="mt-3 rounded-xl border border-primary/25 bg-black/30 p-2.5 sm:p-3">
        <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[6.5rem] flex-1 flex-col gap-1 text-[11px] text-muted-foreground sm:min-w-[8rem] sm:flex-row sm:items-center sm:gap-1.5">
              <span className="shrink-0">키(cm)</span>
              <input
                id="carb-height"
                aria-label="키(cm)"
                inputMode="numeric"
                type="text"
                value={heightInput}
                placeholder="170"
                onChange={(event) => {
                  const cleaned = event.target.value.replace(/[^\d.]/g, '')
                  const [whole, ...rest] = cleaned.split('.')
                  const next =
                    cleaned.includes('.')
                      ? `${whole.slice(0, 3)}.${rest.join('').slice(0, 1)}`
                      : whole.slice(0, 3)
                  setHeightInput(next)
                  patch({ heightCm: parseCarbHeight(next) })
                }}
                className={compactInputClass}
                aria-invalid={heightInvalid}
              />
            </label>
            <label className="flex min-w-[7.5rem] flex-1 flex-col gap-1 text-[11px] text-muted-foreground sm:min-w-[9.5rem] sm:flex-row sm:items-center sm:gap-1.5">
              <span className="shrink-0">오늘 체중(kg)</span>
              <input
                aria-label="오늘 체중(kg)"
                inputMode="decimal"
                value={weightInput}
                onChange={(event) => {
                  const cleaned = event.target.value.replace(',', '.').replace(/[^\d.]/g, '')
                  const [whole, ...rest] = cleaned.split('.')
                  const next = cleaned.includes('.')
                    ? `${whole.slice(0, 3)}.${rest.join('').slice(0, 1)}`
                    : whole.slice(0, 3)
                  setWeightInput(next)
                  if (next.endsWith('.')) return
                  const parsed = Number(next)
                  if (next && Number.isFinite(parsed)) patch({ weightKg: clampCarbWeight(parsed) })
                }}
                onBlur={() => {
                  const parsed = Number(weightInput)
                  const next = Number.isFinite(parsed) ? clampCarbWeight(parsed) : settings.weightKg
                  patch({ weightKg: next })
                  setWeightInput(next.toFixed(1))
                }}
                className={compactInputClass}
              />
            </label>
            <label className="flex min-w-[6.5rem] flex-1 flex-col gap-1 text-[11px] text-muted-foreground sm:min-w-[8rem] sm:flex-row sm:items-center sm:gap-1.5">
              <span className="shrink-0">목표(kg)</span>
              <input
                aria-label="목표 체중"
                inputMode="decimal"
                value={targetInput}
                placeholder="선택"
                onChange={(event) => {
                  const cleaned = event.target.value.replace(',', '.').replace(/[^\d.]/g, '')
                  const [whole, ...rest] = cleaned.split('.')
                  const next = cleaned.includes('.')
                    ? `${whole.slice(0, 3)}.${rest.join('').slice(0, 1)}`
                    : whole.slice(0, 3)
                  setTargetInput(next)
                  if (!next) {
                    patch({ targetWeightKg: null })
                    return
                  }
                  if (next.endsWith('.')) return
                  patch({ targetWeightKg: parseTargetWeight(next) })
                }}
                onBlur={() => {
                  if (!targetInput.trim()) {
                    patch({ targetWeightKg: null })
                    setTargetInput('')
                    return
                  }
                  const next = parseTargetWeight(targetInput)
                  patch({ targetWeightKg: next })
                  setTargetInput(next != null ? next.toFixed(1) : '')
                }}
                className={compactInputClass}
              />
            </label>

          {onRecord ? (
            <button
              type="button"
              className="h-9 shrink-0 whitespace-nowrap rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-60"
              disabled={recordDisabled || recording}
              onClick={() => void handleRecord()}
            >
              {recording ? '저장 중' : '저장/기록'}
            </button>
          ) : null}
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {CARB_DIET_MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.hint}
                className={optionClass(settings.dietMode === item.id)}
                onClick={() => patch({ dietMode: item.id satisfies CarbDietMode })}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {CARB_INTENSITIES.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.label}
                className={optionClass(settings.intensity === item.id)}
                onClick={() => patch({ intensity: item.id satisfies CarbIntensityId })}
              >
                {intensityShortLabel(item.id)}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          오늘 목표 약 {dailyTargetKcal}kcal · 탄수 {carbs.min}–{carbs.max}g · 단백질 {protein.min}–
          {protein.max}g
          {bmi != null ? ` · BMI ${bmi.toFixed(1)}` : ''}
          {heightInvalid ? ` · 키는 ${CARB_HEIGHT_MIN_CM}–${CARB_HEIGHT_MAX_CM}cm` : ''}
        </p>
      </div>
      )}

      <NutritionCoachChat
        memberId={memberId}
        compact={compact}
        onCompactChange={(next) => void changeCompact(next)}
        profile={{
          heightCm: settings.heightCm,
          weightKg: settings.weightKg,
          targetWeightKg: settings.targetWeightKg,
          bmi,
          intensity: settings.intensity,
          intensityLabel: intensityShortLabel(settings.intensity),
          trainingIntensity: settings.intensity,
          diet: settings.diet,
          dietMode: settings.dietMode,
          dietModeLabel: dietModeLabel(settings.dietMode),
          runTime: settings.runTime,
          runTimeLabel: runTimeLabel(settings.runTime),
          meals: settings.meals,
          mealsLabel: mealPlanLabel(settings.meals),
          dailyTargetKcal,
          carbTargetMinG: carbs.min,
          carbTargetMaxG: carbs.max,
          proteinMinG: protein.min,
          proteinMaxG: protein.max,
        }}
      />

      {compact ? null : afterCoach}

      {compact ? null : (
      <div className="mt-4 rounded-xl border border-primary/20 bg-black/20">
        <button
          type="button"
          className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm font-medium text-foreground"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((open) => !open)}
        >
          <span>탄수·단백질 상세 계산</span>
          <span className="text-xs text-muted-foreground">{detailsOpen ? '접기' : '펼치기'}</span>
        </button>
        {detailsOpen ? (
          <div className="space-y-4 border-t border-white/10 px-3 py-3">
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="carb-weight" className="text-sm font-medium text-foreground">
                  체중 슬라이더
                </label>
                <span className="text-sm font-semibold tabular-nums text-primary">
                  {settings.weightKg.toFixed(1)}kg
                </span>
              </div>
              <input
                id="carb-weight"
                type="range"
                min={CARB_WEIGHT_MIN_KG}
                max={CARB_WEIGHT_MAX_KG}
                step={0.1}
                value={settings.weightKg}
                onChange={(event) => {
                  const next = clampCarbWeight(Number(event.target.value))
                  patch({ weightKg: next })
                  setWeightInput(next.toFixed(1))
                }}
                className="mt-2 h-11 w-full accent-primary"
              />
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-foreground">러닝 시간대</legend>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {CARB_RUN_TIMES.map((item) => {
                  const selected = settings.runTime === item.id
                  return (
                    <label key={item.id} className={cn(optionClass(selected), 'justify-center px-2')}>
                      <input
                        type="radio"
                        name="carb-run-time"
                        value={item.id}
                        checked={selected}
                        onChange={() => patch({ runTime: item.id satisfies CarbRunTime })}
                        className="h-4 w-4 accent-primary"
                      />
                      {item.label}
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-medium text-foreground">식사 횟수</legend>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {CARB_MEAL_PLANS.map((item) => {
                  const selected = settings.meals === item.id
                  return (
                    <label key={item.id} className={cn(optionClass(selected), 'justify-center px-2')}>
                      <input
                        type="radio"
                        name="carb-meals"
                        value={item.id}
                        checked={selected}
                        onChange={() => patch({ meals: item.id satisfies CarbMealPlan })}
                        className="h-4 w-4 accent-primary"
                      />
                      {item.label}
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <div className="rounded-xl border border-primary/25 bg-primary/5 p-4" aria-live="polite">
              <p className="text-xs font-medium text-primary/80">적용 기준</p>
              <p className="mt-1 text-sm font-medium text-foreground">
                {dietModeLabel(settings.dietMode)}
                <span className="mt-0.5 block font-normal text-muted-foreground">
                  {intensityLabel(settings.intensity)} · 오늘 약 {dailyTargetKcal}kcal
                </span>
              </p>
              <p className="mt-3 text-2xl font-semibold tabular-nums tracking-tight text-primary">
                {carbs.min}–{carbs.max}
                <span className="ml-1 text-sm font-medium text-primary/70">g/일</span>
              </p>
              <p className="mt-1 inline-flex rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                {carbFoodGuideRange(carbs.min, carbs.max)}
              </p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                밥 1공기(햇반 210g) ≈ 탄수 68g · 바나나 1개 ≈ 25g · 식빵 1장 ≈ 15g
              </p>
              <p className="mt-1 text-sm text-foreground/80">
                탄수화물 {coefficient.min}–{coefficient.max} g/kg/일
              </p>
              <p className="mt-1 text-sm text-foreground/80">
                단백질 참고 {protein.min}–{protein.max} g/일
              </p>
              {bmi != null && settings.heightCm != null ? (
                <p className="mt-2 text-sm text-foreground/80">
                  BMI {bmi.toFixed(1)} · {bmiReferenceLabel(bmi)} (참고, 계산에 미사용)
                </p>
              ) : null}
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                장거리 적합 BMI {LONG_DISTANCE_BMI.min}–{LONG_DISTANCE_BMI.max}
                {bmi != null
                  ? longDistanceBmiStatus(bmi) === 'within'
                    ? ' · 이 범위 안'
                    : longDistanceBmiStatus(bmi) === 'below'
                      ? ' · 이 범위보다 낮음'
                      : ' · 이 범위보다 높음'
                  : ''}
              </p>

              <h3 className="mt-4 text-sm font-medium text-foreground">끼니별 탄수화물</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {runTimeLabel(settings.runTime)} 러닝 · {mealPlanLabel(settings.meals)}
              </p>
              <ul className="mt-2 space-y-2">
                {portions.map((slot) => (
                  <li
                    key={slot.id}
                    className="rounded-lg border border-primary/15 bg-black/20 px-3 py-2 text-sm text-foreground"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0">
                        {slot.label}
                        <span className="ml-1 text-xs text-primary/70">{slot.ratio}%</span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {slot.minGrams}–{slot.maxGrams}g
                      </span>
                    </div>
                    <p className="mt-1 inline-flex rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      {carbFoodGuideRange(slot.minGrams, slot.maxGrams)}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{CARB_MEAL_NOTE}</p>
              <p className="mt-3 text-xs leading-relaxed text-foreground/75">{CARB_DISCLAIMER}</p>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => void handleCopyResult()}
                className="min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"
              >
                결과 복사
              </button>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="min-h-11 rounded-lg border border-primary/35 bg-black/30 px-3 text-sm font-medium text-foreground hover:bg-primary/10"
              >
                공유 링크
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-11 rounded-lg border border-primary/35 bg-black/30 px-3 text-sm font-medium text-foreground hover:bg-primary/10"
              >
                설정 저장
              </button>
            </div>
          </div>
        ) : null}
      </div>
      )}
    </section>
  )
}

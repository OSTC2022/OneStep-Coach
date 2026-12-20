'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  buildTodaySummary,
  sanitizeNutritionTodayItems,
  toNutritionCoachApiProfile,
  type NutritionChatProfile,
  type NutritionTodayItem,
} from '@/lib/nutrition-chat'

type ChatBubble = {
  id: string
  role: 'user' | 'assistant'
  content: string
}

const QUICK_QUESTIONS = [
  '남은 탄단지로 메뉴 추천',
  '남은 탄단지로 배달음식 추천',
  '오늘 식단 평가 & 간식 추천',
] as const

function kstTodayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function storageKey(memberId?: string | null) {
  return `onestep-nutrition-chat:${memberId ?? 'guest'}:${kstTodayKey()}`
}

function guestTodayKey() {
  return `onestep-nutrition-today:guest:${kstTodayKey()}`
}

function welcomeMessage(): ChatBubble {
  return {
    id: 'welcome',
    role: 'assistant',
    content:
      '오늘 드신 음식을 편하게 적어 주세요. 탄수화물·단백질을 가늠하고, 남은 목표에 맞춰 다음 끼니를 같이 볼게요.',
  }
}

function gaugePercent(current: number, target: number) {
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0) return 0
  return Math.max(0, Math.min(100, (current / target) * 100))
}

function IntakeGauge({
  label,
  currentLabel,
  targetLabel,
  remainLabel,
  percent,
  tone,
  badge,
  animate,
}: {
  label: string
  currentLabel: string
  targetLabel: string
  remainLabel: string
  percent: number
  tone: 'lime' | 'orange' | 'red'
  badge?: string
  animate: boolean
}) {
  const barClass =
    tone === 'red' ? 'bg-red-500' : tone === 'orange' ? 'bg-orange-400' : 'bg-[#a3e635]'
  const textClass =
    tone === 'red' ? 'text-red-400' : tone === 'orange' ? 'text-orange-300' : 'text-[#d9f99d]'

  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-black/25 px-2.5 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
        {badge ? <span className={cn('text-[10px] font-semibold', textClass)}>{badge}</span> : null}
      </div>
      <p className={cn('mt-0.5 text-xs font-semibold tabular-nums sm:text-sm', textClass)}>
        {currentLabel}
        <span className="font-medium text-muted-foreground"> / {targetLabel}</span>
      </p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className={cn('h-full rounded-full transition-all duration-500', barClass)}
          style={{ width: `${animate ? percent : 0}%` }}
        />
      </div>
      <p className="mt-1 text-[10px] text-muted-foreground">{remainLabel}</p>
    </div>
  )
}

function summaryQuery(memberId: string | null | undefined, profile: NutritionChatProfile) {
  const apiProfile = toNutritionCoachApiProfile(profile)
  const params = new URLSearchParams({
    weightKg: String(apiProfile.weightKg),
    dietMode: apiProfile.dietMode,
    activityLevel: apiProfile.activityLevel,
    targetKcal: String(apiProfile.targetKcal),
    targetCarbMin: String(apiProfile.targetCarbMin),
    targetCarbMax: String(apiProfile.targetCarbMax),
    targetProteinMin: String(apiProfile.targetProteinMin),
    targetProteinMax: String(apiProfile.targetProteinMax),
  })
  if (apiProfile.heightCm != null) params.set('heightCm', String(apiProfile.heightCm))
  if (apiProfile.targetWeightKg != null) params.set('targetWeightKg', String(apiProfile.targetWeightKg))
  if (memberId) params.set('memberId', memberId)
  return params.toString()
}

export function NutritionCoachChat({
  memberId = null,
  profile,
  compact = false,
  onCompactChange,
}: {
  memberId?: string | null
  profile: NutritionChatProfile
  compact?: boolean
  onCompactChange?: (compact: boolean) => void
}) {
  const [messages, setMessages] = useState<ChatBubble[]>([welcomeMessage()])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [ready, setReady] = useState(false)
  const [todayItems, setTodayItems] = useState<NutritionTodayItem[]>([])
  const [todayReady, setTodayReady] = useState(false)
  const [itemsOpen, setItemsOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [barsReady, setBarsReady] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const apiProfile = useMemo(() => toNutritionCoachApiProfile(profile), [profile])
  const summaryKey = summaryQuery(memberId, profile)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey(memberId))
      if (raw) {
        const parsed = JSON.parse(raw) as ChatBubble[]
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed)
        }
      }
    } catch {
      // 저장소를 쓸 수 없으면 오늘 대화만 유지한다.
    }
    setReady(true)
  }, [memberId])

  useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(storageKey(memberId), JSON.stringify(messages))
    } catch {
      // 사생활 모드에서는 저장을 건너뛴다.
    }
  }, [ready, memberId, messages])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, pending])

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setBarsReady(true))
    return () => window.cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    if (!memberId) {
      try {
        setTodayItems(sanitizeNutritionTodayItems(JSON.parse(localStorage.getItem(guestTodayKey()) ?? '[]')))
      } catch {
        setTodayItems([])
      }
      setTodayReady(true)
      return
    }
    let cancelled = false
    setTodayReady(false)
    void fetch(`/api/nutrition-chat?${summaryKey}`)
      .then((response) => response.json().catch(() => null))
      .then((payload: { todayItems?: NutritionTodayItem[] } | null) => {
        if (cancelled) return
        setTodayItems(Array.isArray(payload?.todayItems) ? payload.todayItems : [])
        setTodayReady(true)
      })
      .catch(() => {
        if (!cancelled) {
          setTodayItems([])
          setTodayReady(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [memberId, summaryKey])

  useEffect(() => {
    if (memberId || !todayReady) return
    try {
      localStorage.setItem(guestTodayKey(), JSON.stringify(todayItems))
    } catch {
      // 사생활 모드에서는 화면 게이지만 유지한다.
    }
  }, [memberId, todayItems, todayReady])

  const liveSummary = buildTodaySummary(apiProfile, todayItems)
  const calorieRatio = liveSummary.targetKcal > 0 ? liveSummary.consumedKcal / liveSummary.targetKcal : 0
  const carbRatio =
    liveSummary.targetCarbMax > 0 ? liveSummary.consumedCarbG / liveSummary.targetCarbMax : 0
  const proteinMet = liveSummary.consumedProteinG >= liveSummary.targetProteinMin
  const calorieTone = calorieRatio > 1 ? 'red' : calorieRatio >= 0.85 ? 'orange' : 'lime'
  const carbTone = carbRatio > 1 ? 'red' : carbRatio >= 0.85 ? 'orange' : 'lime'
  const proteinTone = proteinMet ? 'lime' : 'orange'

  async function sendMessage(text: string) {
    const content = text.trim()
    if (!content || pending) return

    const userMessage: ChatBubble = {
      id: `user-${Date.now()}`,
      role: 'user',
      content,
    }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setDraft('')
    setPending(true)

    const history = nextMessages
      .filter((message) => message.id !== 'welcome' && message.id !== userMessage.id)
      .slice(-10)
      .map((message) => ({ role: message.role, content: message.content }))

    try {
      const response = await fetch('/api/nutrition-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: content,
          history,
          profile: toNutritionCoachApiProfile(profile),
          memberId,
          todayItems,
        }),
      })
      const payload = (await response.json().catch(() => null)) as {
        reply?: string
        todayItems?: NutritionTodayItem[]
        saveError?: string | null
      } | null
      if (Array.isArray(payload?.todayItems)) setTodayItems(payload.todayItems)
      if (payload?.saveError && memberId) toast.error(payload.saveError)
      const reply =
        payload?.reply?.trim() ||
        '지금은 답을 가져오지 못했어요. 잠시 후 다시 물어봐 주세요.'
      setMessages((current) => [
        ...current,
        { id: `assistant-${Date.now()}`, role: 'assistant', content: reply },
      ])
    } catch {
      setMessages((current) => [
        ...current,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: '연결이 잠시 불안정해요. 오늘 목표 탄수화물을 기준으로 다음 끼니를 가볍게 맞춰 보세요.',
        },
      ])
    } finally {
      setPending(false)
    }
  }

  async function deleteItem(id: string) {
    if (deletingId) return
    if (!memberId) {
      setTodayItems((current) => current.filter((item) => item.id !== id))
      return
    }
    setDeletingId(id)
    try {
      const response = await fetch('/api/nutrition-chat', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          memberId,
          profile: toNutritionCoachApiProfile(profile),
        }),
      })
      const payload = (await response.json().catch(() => null)) as {
        todayItems?: NutritionTodayItem[]
        error?: string
      } | null
      if (Array.isArray(payload?.todayItems)) setTodayItems(payload.todayItems)
    } finally {
      setDeletingId(null)
    }
  }

  function resetChat() {
    const next = [welcomeMessage()]
    setMessages(next)
    setDraft('')
    try {
      localStorage.removeItem(storageKey(memberId))
    } catch {
      // 초기화만 화면에 반영한다.
    }
  }

  return (
    <section
      className="mt-3 rounded-xl border border-[#a3e635]/30 bg-black/35 p-3 sm:p-4"
      aria-label="AI 다이어트 코치"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#a3e635]">
            AI DIET COACH
          </p>
          <h3 className="mt-1 text-base font-semibold text-foreground">
            AI 다이어트 코치 · 실시간 피드백
          </h3>
          {compact ? null : (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              오늘 먹은 음식을 적으면 목표 탄수화물·단백질에 맞춰 바로 피드백합니다.
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onCompactChange?.(!compact)}
            className="rounded-lg border border-[#a3e635]/30 px-2.5 py-1.5 text-xs font-medium text-[#a3e635] hover:bg-[#a3e635]/10"
          >
            {compact ? '전체 보기' : '간략히 보기'}
          </button>
          <button
            type="button"
            onClick={resetChat}
            className="rounded-lg border border-[#a3e635]/30 px-2.5 py-1.5 text-xs font-medium text-[#a3e635] hover:bg-[#a3e635]/10"
          >
            새 대화
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-[#a3e635]/20 bg-[#a3e635]/5 px-3 py-2">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-[11px] font-medium text-foreground">오늘 섭취</p>
          <button
            type="button"
            onClick={() => setItemsOpen((open) => !open)}
            className="shrink-0 text-[11px] font-medium text-[#a3e635] hover:underline"
            aria-expanded={itemsOpen}
          >
            오늘 식단 {liveSummary.itemCount}건 {itemsOpen ? '▴' : '▾'}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          <IntakeGauge
            label="칼로리"
            currentLabel={liveSummary.consumedKcal.toLocaleString('ko-KR')}
            targetLabel={`${liveSummary.targetKcal.toLocaleString('ko-KR')} kcal`}
            remainLabel={
              liveSummary.remainKcal >= 0
                ? `${liveSummary.remainKcal.toLocaleString('ko-KR')}kcal 남음`
                : `${Math.abs(liveSummary.remainKcal).toLocaleString('ko-KR')}kcal 초과`
            }
            percent={gaugePercent(liveSummary.consumedKcal, liveSummary.targetKcal)}
            tone={calorieTone}
            badge={calorieRatio > 1 ? '초과' : undefined}
            animate={barsReady}
          />
          <IntakeGauge
            label="탄수화물"
            currentLabel={`${liveSummary.consumedCarbG}`}
            targetLabel={`${liveSummary.targetCarbMax}g`}
            remainLabel={
              liveSummary.consumedCarbG > liveSummary.targetCarbMax
                ? `${Math.round((liveSummary.consumedCarbG - liveSummary.targetCarbMax) * 10) / 10}g 초과`
                : `${liveSummary.remainCarbMax}g 남음`
            }
            percent={gaugePercent(liveSummary.consumedCarbG, liveSummary.targetCarbMax)}
            tone={carbTone}
            badge={carbRatio > 1 ? '초과' : undefined}
            animate={barsReady}
          />
          <IntakeGauge
            label="단백질"
            currentLabel={`${liveSummary.consumedProteinG}`}
            targetLabel={`${liveSummary.targetProteinMin}g`}
            remainLabel={
              proteinMet
                ? '최소 목표 달성'
                : `${liveSummary.remainProteinMin}g 남음`
            }
            percent={gaugePercent(liveSummary.consumedProteinG, liveSummary.targetProteinMin)}
            tone={proteinTone}
            badge={proteinMet ? '달성' : undefined}
            animate={barsReady}
          />
        </div>
        {itemsOpen ? (
          <ul className="mt-2 space-y-1.5">
            {todayItems.length === 0 ? (
              <li className="text-[11px] text-muted-foreground">오늘 저장된 음식이 없습니다.</li>
            ) : (
              todayItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-foreground"
                >
                  <span className="min-w-0">
                    {item.mealName}
                    <span className="ml-1 text-muted-foreground">
                      {item.kcal}kcal · 탄 {item.carbG}g · 단 {item.proteinG}g
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => void deleteItem(item.id)}
                    className="shrink-0 text-[#a3e635] hover:underline disabled:opacity-50"
                  >
                    삭제
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>

      <div
        ref={listRef}
        className={cn(
          'mt-3 flex flex-col gap-2 overflow-y-auto rounded-lg border border-white/10 bg-zinc-950/70 p-3',
          compact ? 'h-[clamp(20rem,calc(100dvh-28rem),36rem)] max-h-[36rem]' : 'max-h-72',
        )}
      >
        {messages.map((message) => (
          <div
            key={message.id}
            className={cn('flex', message.role === 'user' ? 'justify-end' : 'justify-start')}
          >
            <p
              className={cn(
                'max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm leading-relaxed',
                message.role === 'user'
                  ? 'rounded-br-md bg-[#a3e635] text-[#0A0F14]'
                  : 'rounded-bl-md border border-[#a3e635]/20 bg-[#a3e635]/10 text-foreground',
              )}
            >
              {message.content}
            </p>
          </div>
        ))}
        {pending ? (
          <div className="flex items-center gap-2 text-xs text-[#a3e635]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            코치가 살펴보는 중…
          </div>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {QUICK_QUESTIONS.map((question) => (
          <button
            key={question}
            type="button"
            disabled={pending}
            onClick={() => void sendMessage(question)}
            className="rounded-full border border-[#a3e635]/30 bg-[#a3e635]/5 px-3 py-1.5 text-left text-[11px] font-medium text-[#d9f99d] hover:bg-[#a3e635]/15 disabled:opacity-60"
          >
            {question}
          </button>
        ))}
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void sendMessage(draft)
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="예: 점심에 김치찌개랑 밥 한 공기"
          className="h-11 min-w-0 flex-1 rounded-lg border border-border/80 bg-black/40 px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-[#a3e635]/70"
          aria-label="식단 코치에게 보낼 내용"
        />
        <button
          type="submit"
          disabled={pending || !draft.trim()}
          className="inline-flex h-11 items-center gap-1 rounded-lg bg-[#a3e635] px-3 text-sm font-semibold text-[#0A0F14] disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          전송
        </button>
      </form>
    </section>
  )
}

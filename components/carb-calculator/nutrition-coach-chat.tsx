'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Send } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  buildTodaySummary,
  formatTodaySummaryLine,
  toNutritionCoachApiProfile,
  type NutritionChatProfile,
  type NutritionTodayItem,
  type NutritionTodaySummary,
} from '@/lib/nutrition-chat'

type ChatBubble = {
  id: string
  role: 'user' | 'assistant'
  content: string
}

const QUICK_QUESTIONS = [
  '방금 먹은 거 기록하기',
  '오늘 남은 탄수화물 기준으로 저녁 추천해줘',
  '다이어트 중인데 간식 뭐 먹지?',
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

function welcomeMessage(): ChatBubble {
  return {
    id: 'welcome',
    role: 'assistant',
    content:
      '오늘 드신 음식을 편하게 적어 주세요. 탄수화물·단백질을 가늠하고, 남은 목표에 맞춰 다음 끼니를 같이 볼게요.',
  }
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
}: {
  memberId?: string | null
  profile: NutritionChatProfile
}) {
  const [messages, setMessages] = useState<ChatBubble[]>([welcomeMessage()])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [ready, setReady] = useState(false)
  const [todayItems, setTodayItems] = useState<NutritionTodayItem[]>([])
  const [todaySummary, setTodaySummary] = useState<NutritionTodaySummary | null>(null)
  const [itemsOpen, setItemsOpen] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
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
    let cancelled = false
    void fetch(`/api/nutrition-chat?${summaryKey}`)
      .then((response) => response.json().catch(() => null))
      .then((payload: { todaySummary?: NutritionTodaySummary; todayItems?: NutritionTodayItem[] } | null) => {
        if (cancelled || !payload?.todaySummary) return
        setTodayItems(Array.isArray(payload.todayItems) ? payload.todayItems : [])
        setTodaySummary(payload.todaySummary)
      })
      .catch(() => {
        if (!cancelled) {
          setTodayItems([])
          setTodaySummary(buildTodaySummary(apiProfile, []))
        }
      })
    return () => {
      cancelled = true
    }
  }, [summaryKey, apiProfile])

  const liveSummary = todaySummary
    ? buildTodaySummary(apiProfile, todayItems)
    : buildTodaySummary(apiProfile, todayItems)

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
        }),
      })
      const payload = (await response.json().catch(() => null)) as {
        reply?: string
        todaySummary?: NutritionTodaySummary
        todayItems?: NutritionTodayItem[]
      } | null
      if (payload?.todaySummary) setTodaySummary(payload.todaySummary)
      if (Array.isArray(payload?.todayItems)) setTodayItems(payload.todayItems)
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
        todaySummary?: NutritionTodaySummary
        todayItems?: NutritionTodayItem[]
        error?: string
      } | null
      if (payload?.todaySummary) setTodaySummary(payload.todaySummary)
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
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            오늘 먹은 음식을 적으면 목표 탄수화물·단백질에 맞춰 바로 피드백합니다.
          </p>
        </div>
        <button
          type="button"
          onClick={resetChat}
          className="shrink-0 rounded-lg border border-[#a3e635]/30 px-2.5 py-1.5 text-xs font-medium text-[#a3e635] hover:bg-[#a3e635]/10"
        >
          새 대화
        </button>
      </div>

      <div className="mt-3 rounded-lg border border-[#a3e635]/20 bg-[#a3e635]/5 px-3 py-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 text-[11px] leading-relaxed text-foreground sm:text-xs">
            {formatTodaySummaryLine(liveSummary)}
          </p>
          <button
            type="button"
            onClick={() => setItemsOpen((open) => !open)}
            className="shrink-0 text-[11px] font-medium text-[#a3e635] hover:underline"
            aria-expanded={itemsOpen}
          >
            오늘 식단 {liveSummary.itemCount}건 {itemsOpen ? '▴' : '▾'}
          </button>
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
        className="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto rounded-lg border border-white/10 bg-zinc-950/70 p-3"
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

import { NextResponse } from 'next/server'
import {
  buildNutritionCoachSystemPrompt,
  buildRuleBasedNutritionReply,
  buildTodaySummary,
  cleanNutritionCoachReply,
  kstDateDaysAgo,
  kstTodayKey,
  hasConfirmedFoodQuantity,
  looksLikeCorrection,
  looksLikeFoodIntake,
  parseNutritionLogJson,
  parseNutritionLogTag,
  parseNutritionLogUpdateJson,
  parseNutritionLogUpdateTag,
  sanitizeNutritionCoachProfile,
  sanitizeNutritionMessages,
  sanitizeNutritionTodayItems,
  type NutritionChatMessage,
  type NutritionCoachProfile,
  type NutritionLogDraft,
  type NutritionLogUpdateDraft,
  type NutritionTodayItem,
  type NutritionTodaySummary,
} from '@/lib/nutrition-chat'
import {
  deleteMemberNutritionLog,
  insertMemberNutritionLogs,
  loadDietCoachCompactMode,
  loadMemberNutritionLogs,
  emptyNutritionTodayRun,
  loadTodayRunSummary,
  resolveNutritionMemberId,
  type NutritionTodayRun,
  saveDietCoachCompactMode,
  updateMemberNutritionLog,
  type NutritionLogItem,
} from '@/lib/nutrition-memory'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-3.5-flash'] as const
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_MODEL = 'llama-3.3-70b-versatile'

type GeminiPart = {
  text?: unknown
  thought?: boolean
  thoughtSignature?: unknown
}

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[]
    }
  }>
  error?: {
    code?: number
    status?: string
    message?: string
  }
}

type GroqResponse = {
  choices?: Array<{
    message?: { content?: string }
  }>
  error?: { message?: string }
}

type CoachContext = {
  memberId: string | null
  profile: NutritionCoachProfile
  todayItems: NutritionTodayItem[]
  recentLogs: NutritionLogItem[]
  summary: NutritionTodaySummary
  todayRun: NutritionTodayRun
}

function parseGeminiKeys(): string[] {
  return process.env.GEMINI_API_KEY?.split(',').map((key) => key.trim()).filter(Boolean) ?? []
}

function rotateKeys(keys: string[]): string[] {
  if (keys.length <= 1) return keys
  const start = Math.floor(Math.random() * keys.length)
  return [...keys.slice(start), ...keys.slice(0, start)]
}

function isQuotaError(status: number, payload: GeminiResponse | null): boolean {
  if (status === 429) return true
  const text = `${payload?.error?.status ?? ''} ${payload?.error?.message ?? ''}`.toLowerCase()
  return text.includes('resource_exhausted') || text.includes('quota') || text.includes('rate limit')
}

function geminiGenerateUrl(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
}

function extractGeminiText(payload: GeminiResponse | null): string | null {
  const parts = payload?.candidates?.[0]?.content?.parts
  if (!Array.isArray(parts)) return null
  const text = parts
    .filter((part) => typeof part.text === 'string')
    .map((part) => part.text as string)
    .join('')
    .trim()
  return text || null
}

function isMissingModel(status: number, payload: GeminiResponse | null): boolean {
  if (status === 404) return true
  const text = `${payload?.error?.status ?? ''} ${payload?.error?.message ?? ''}`.toLowerCase()
  return text.includes('not_found') || text.includes('not found')
}

async function callGemini(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: NutritionChatMessage[],
): Promise<{ ok: true; text: string } | { ok: false; retry: boolean; quota: boolean; missingModel: boolean }> {
  try {
    const response = await fetch(geminiGenerateUrl(model), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: messages.map((message) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: message.content }],
        })),
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 700,
        },
      }),
    })

    const payload = (await response.json().catch(() => null)) as GeminiResponse | null
    const text = extractGeminiText(payload)
    if (response.ok && text) return { ok: true, text }

    return {
      ok: false,
      retry: !response.ok,
      quota: isQuotaError(response.status, payload),
      missingModel: isMissingModel(response.status, payload),
    }
  } catch {
    return { ok: false, retry: true, quota: false, missingModel: false }
  }
}

async function callGroq(
  apiKey: string,
  systemPrompt: string,
  messages: NutritionChatMessage[],
): Promise<string | null> {
  try {
    const response = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0.3,
        max_tokens: 700,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map((message) => ({ role: message.role, content: message.content })),
        ],
      }),
    })
    const payload = (await response.json().catch(() => null)) as GroqResponse | null
    const text = payload?.choices?.[0]?.message?.content?.trim()
    return response.ok && text ? text : null
  } catch {
    return null
  }
}

async function generateCoachText(
  systemPrompt: string,
  messages: NutritionChatMessage[],
): Promise<{ text: string; source: 'gemini' | 'groq' } | { text: null; reason: 'missing-key' | 'quota' | 'unavailable' }> {
  const geminiKeys = rotateKeys(parseGeminiKeys())
  const groqKey = process.env.GROQ_API_KEY?.trim() || ''
  let sawQuota = false
  let sawGemini = geminiKeys.length > 0

  const unavailableModels = new Set<string>()

  for (const apiKey of geminiKeys) {
    for (const model of GEMINI_MODELS) {
      if (unavailableModels.has(model)) continue
      const result = await callGemini(apiKey, model, systemPrompt, messages)
      if (result.ok) return { text: result.text, source: 'gemini' }
      if (result.quota) sawQuota = true
      if (result.missingModel) unavailableModels.add(model)
    }
  }

  if (groqKey) {
    const groqText = await callGroq(groqKey, systemPrompt, messages)
    if (groqText) return { text: groqText, source: 'groq' }
  }

  if (!sawGemini && !groqKey) return { text: null, reason: 'missing-key' }
  return { text: null, reason: sawQuota ? 'quota' : 'unavailable' }
}

function toTodayItems(logs: NutritionLogItem[]): NutritionTodayItem[] {
  const today = kstTodayKey()
  return logs
    .filter((log) => log.logDate === today)
    .map((log) => ({
      id: log.id,
      mealName: log.mealName,
      kcal: log.kcal,
      carbG: log.carbG,
      proteinG: log.proteinG,
      fatG: log.fatG,
    }))
}

function profileFromSearch(url: URL): NutritionCoachProfile | null {
  return sanitizeNutritionCoachProfile({
    heightCm: url.searchParams.get('heightCm'),
    weightKg: url.searchParams.get('weightKg'),
    targetWeightKg: url.searchParams.get('targetWeightKg'),
    dietMode: url.searchParams.get('dietMode'),
    activityLevel: url.searchParams.get('activityLevel'),
    targetKcal: url.searchParams.get('targetKcal'),
    targetCarbMin: url.searchParams.get('targetCarbMin'),
    targetCarbMax: url.searchParams.get('targetCarbMax'),
    targetProteinMin: url.searchParams.get('targetProteinMin'),
    targetProteinMax: url.searchParams.get('targetProteinMax'),
  })
}

async function loadCoachContext(
  memberId: string | null,
  profile: NutritionCoachProfile,
  guestItems: NutritionTodayItem[] = [],
): Promise<CoachContext> {
  if (!memberId) {
    const summary = buildTodaySummary(profile, guestItems)
    return {
      memberId,
      profile,
      todayItems: guestItems,
      recentLogs: [],
      summary,
      todayRun: emptyNutritionTodayRun(),
    }
  }

  const [loaded, run] = await Promise.all([
    loadMemberNutritionLogs(memberId, kstDateDaysAgo(2)),
    loadTodayRunSummary(memberId),
  ])
  const todayItems = toTodayItems(loaded.logs)
  return {
    memberId,
    profile,
    todayItems,
    recentLogs: loaded.logs,
    summary: buildTodaySummary(profile, todayItems),
    todayRun: run,
  }
}

function alreadyLogged(todayItems: NutritionTodayItem[], name: string): boolean {
  const normalized = name.replace(/\s+/g, '').toLowerCase()
  return todayItems.some((item) => item.mealName.replace(/\s+/g, '').toLowerCase() === normalized)
}

async function persistLogs(
  context: CoachContext,
  drafts: NutritionLogDraft[],
): Promise<{
  todayItems: NutritionTodayItem[]
  summary: NutritionTodaySummary
  loggedItems: NutritionTodayItem[]
  saveError?: string
}> {
  const fresh = drafts.filter((draft) => !alreadyLogged(context.todayItems, draft.name))
  if (fresh.length === 0) {
    return { todayItems: context.todayItems, summary: context.summary, loggedItems: [] }
  }

  const optimistic = fresh.map((draft, index) => ({
    id: `pending-${Date.now()}-${index}`,
    mealName: draft.name,
    kcal: draft.kcal,
    carbG: draft.carb_g,
    proteinG: draft.protein_g,
    fatG: draft.fat_g,
  }))

  if (!context.memberId) {
    const todayItems = [...context.todayItems, ...optimistic]
    return {
      todayItems,
      summary: buildTodaySummary(context.profile, todayItems),
      loggedItems: optimistic,
      saveError: '로그인한 회원 식단만 서버에 저장됩니다.',
    }
  }

  const inserted = await insertMemberNutritionLogs(
    context.memberId,
    fresh.map((draft) => ({
      mealName: draft.name,
      kcal: draft.kcal,
      carbG: draft.carb_g,
      proteinG: draft.protein_g,
      fatG: draft.fat_g,
    })),
  )
  if (inserted.items.length === 0) {
    const todayItems = [...context.todayItems, ...optimistic]
    return {
      todayItems,
      summary: buildTodaySummary(context.profile, todayItems),
      loggedItems: optimistic,
      saveError: inserted.error || '식단 기록을 저장하지 못했습니다.',
    }
  }

  const reloaded = await loadCoachContext(context.memberId, context.profile)
  const loggedIds = new Set(context.todayItems.map((item) => item.id))
  return {
    todayItems: reloaded.todayItems,
    summary: reloaded.summary,
    loggedItems: reloaded.todayItems.filter((item) => !loggedIds.has(item.id)),
    saveError: inserted.error,
  }
}

function jsonState(
  reply: string,
  summary: NutritionTodaySummary,
  todayItems: NutritionTodayItem[],
  loggedItems: NutritionTodayItem[],
  source?: string,
  saveError?: string,
  updatedItems: NutritionTodayItem[] = [],
) {
  return NextResponse.json({
    reply,
    todaySummary: summary,
    todayItems,
    loggedItems,
    updatedItems,
    source,
    saveError: saveError ?? null,
  })
}

function normalizeFoodKey(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase()
}

function pickUpdateTarget(todayItems: NutritionTodayItem[], target: string): NutritionTodayItem | null {
  if (todayItems.length === 0) return null
  const key = normalizeFoodKey(target)
  if (key) {
    const exact = todayItems.find((item) => normalizeFoodKey(item.mealName) === key)
    if (exact) return exact
    const partial = [...todayItems]
      .reverse()
      .find((item) => {
        const name = normalizeFoodKey(item.mealName)
        return name.includes(key) || key.includes(name)
      })
    if (partial) return partial
  }
  return todayItems[todayItems.length - 1] ?? null
}

/**
 * 직전 기록 정정: 새 항목을 추가하지 않고 오늘 기록 중 대상 항목을 수정한다.
 */
async function persistUpdates(
  context: CoachContext,
  updates: NutritionLogUpdateDraft[],
): Promise<{
  todayItems: NutritionTodayItem[]
  summary: NutritionTodaySummary
  updatedItems: NutritionTodayItem[]
  saveError?: string
}> {
  let todayItems = context.todayItems
  let summary = context.summary
  let saveError: string | undefined
  const updatedItems: NutritionTodayItem[] = []

  for (const update of updates) {
    const target = pickUpdateTarget(todayItems, update.target)
    if (!target) continue
    const fields = {
      mealName: update.name || target.mealName,
      kcal: Math.round(update.kcal),
      carbG: update.carb_g,
      proteinG: update.protein_g,
      fatG: update.fat_g,
    }
    if (!context.memberId) {
      todayItems = todayItems.map((item) => (item.id === target.id ? { ...item, ...fields } : item))
      summary = buildTodaySummary(context.profile, todayItems)
      const next = todayItems.find((item) => item.id === target.id)
      if (next) updatedItems.push(next)
      continue
    }
    const ok = await updateMemberNutritionLog(context.memberId, target.id, fields)
    if (!ok) {
      saveError = '식단 기록을 수정하지 못했습니다.'
      continue
    }
    updatedItems.push({ id: target.id, ...fields })
  }

  if (context.memberId && updatedItems.length > 0) {
    const reloaded = await loadCoachContext(context.memberId, context.profile)
    todayItems = reloaded.todayItems
    summary = reloaded.summary
  }

  return { todayItems, summary, updatedItems, saveError }
}

function correctionExtractionPrompt(todayItems: NutritionTodayItem[]): string {
  const items =
    todayItems.length > 0
      ? todayItems
          .map(
            (item, index) =>
              `${index + 1}. ${item.mealName} — ${item.kcal}kcal, 탄수 ${item.carbG}g, 단백질 ${item.proteinG}g, 지방 ${item.fatG}g`,
          )
          .join('\n')
      : '없음'
  return [
    '사용자가 방금 직전 식단 기록을 정정했다. 새 항목을 추가하지 말고, 아래 오늘 기록 중 정정 대상 항목을 찾아 수정 후 전체 값으로 바꿔라.',
    '오늘 기록:',
    items,
    '형식: [{"target":"정정 대상 기존 항목명","name":"수정 후 항목명","kcal":0,"carb_g":0,"protein_g":0,"fat_g":0}]',
    '정정 대상이 없거나 불명확하면 [] 만 출력하라. 설명 문장은 쓰지 마라.',
  ].join('\n')
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  if (url.searchParams.get('prefs') === '1') {
    const memberId = await resolveNutritionMemberId(url.searchParams.get('memberId'))
    if (!memberId) return NextResponse.json({ compactMode: false })
    const loaded = await loadDietCoachCompactMode(memberId)
    return NextResponse.json({
      compactMode: loaded.compactMode,
      missingColumn: loaded.missingColumn === true,
      saveError: loaded.error ?? null,
    })
  }
  const profile = profileFromSearch(url)
  if (!profile) {
    return NextResponse.json({ error: '계산기 정보가 필요합니다.' }, { status: 400 })
  }
  const memberId = await resolveNutritionMemberId(url.searchParams.get('memberId'))
  const context = await loadCoachContext(memberId, profile)
  return NextResponse.json({
    todaySummary: context.summary,
    todayItems: context.todayItems,
    loggedItems: [],
  })
}

export async function PATCH(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '설정을 읽지 못했습니다.' }, { status: 400 })
  }
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const memberId = await resolveNutritionMemberId(
    typeof record.memberId === 'string' ? record.memberId : null,
  )
  if (!memberId) {
    return NextResponse.json({ error: '로그인한 회원만 간략히 보기를 저장할 수 있습니다.' }, { status: 403 })
  }
  const saved = await saveDietCoachCompactMode(memberId, record.compactMode === true)
  if (saved.error) {
    return NextResponse.json({ compactMode: record.compactMode === true, saveError: saved.error }, { status: 200 })
  }
  return NextResponse.json({ compactMode: record.compactMode === true, saveError: null })
}

export async function DELETE(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '삭제할 기록을 읽지 못했습니다.' }, { status: 400 })
  }
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const profile = sanitizeNutritionCoachProfile(record.profile ?? record)
  const logId = typeof record.id === 'string' ? record.id.trim() : ''
  if (!profile || !logId) {
    return NextResponse.json({ error: '삭제할 기록과 계산기 정보가 필요합니다.' }, { status: 400 })
  }

  const memberId = await resolveNutritionMemberId(
    typeof record.memberId === 'string' ? record.memberId : null,
  )
  if (!memberId) {
    return NextResponse.json({ error: '로그인한 회원만 식단 기록을 삭제할 수 있습니다.' }, { status: 403 })
  }

  const deleted = await deleteMemberNutritionLog(memberId, logId)
  if (!deleted) {
    return NextResponse.json({ error: '식단 기록을 삭제하지 못했습니다.' }, { status: 400 })
  }
  const context = await loadCoachContext(memberId, profile)
  return NextResponse.json({
    todaySummary: context.summary,
    todayItems: context.todayItems,
    loggedItems: [],
  })
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({
      reply: '대화 내용을 읽지 못했어요. 먹은 음식을 다시 입력해 주세요.',
      todaySummary: null,
      todayItems: [],
      loggedItems: [],
    })
  }

  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const history = sanitizeNutritionMessages(record.history ?? record.messages)
  const currentMessage = typeof record.message === 'string' ? record.message.trim().slice(0, 1000) : ''
  const messages =
    currentMessage && history.at(-1)?.content !== currentMessage
      ? [...history, { role: 'user' as const, content: currentMessage }].slice(-11)
      : history
  const profile = sanitizeNutritionCoachProfile(record.profile ?? record)
  const lastUser = currentMessage || [...messages].reverse().find((message) => message.role === 'user')?.content

  if (!profile || !lastUser) {
    return NextResponse.json({
      reply: '계산기 정보와 먹은 음식을 함께 보내 주세요.',
      todaySummary: null,
      todayItems: [],
      loggedItems: [],
    })
  }

  const memberId = await resolveNutritionMemberId(
    typeof record.memberId === 'string' ? record.memberId : null,
  )
  const context = await loadCoachContext(
    memberId,
    profile,
    memberId ? [] : sanitizeNutritionTodayItems(record.todayItems),
  )
  const systemPrompt = buildNutritionCoachSystemPrompt(profile, {
    todayItems: context.todayItems,
    recentLogs: context.recentLogs,
    summary: context.summary,
    todayRun: context.todayRun,
  })

  const correction = looksLikeCorrection(lastUser)
  const generated = await generateCoachText(systemPrompt, messages)
  const fallback =
    generated.text == null
      ? buildRuleBasedNutritionReply(lastUser, profile, generated.reason, context.summary, context.todayRun, {
          todayItems: context.todayItems,
        })
      : null
  const rawReply = generated.text ?? fallback?.reply ?? ''
  let drafts: NutritionLogDraft[] = generated.text ? parseNutritionLogTag(generated.text) : (fallback?.logs ?? [])
  let updates: NutritionLogUpdateDraft[] = generated.text
    ? parseNutritionLogUpdateTag(generated.text)
    : (fallback?.updates ?? [])

  // 정정 메시지는 새 기록으로 중복 추가하지 않고 기존 기록만 수정한다.
  if (correction && updates.length === 0 && generated.text) {
    const corrected = await generateCoachText(correctionExtractionPrompt(context.todayItems), [
      { role: 'user', content: lastUser },
    ])
    if (corrected.text) updates = parseNutritionLogUpdateJson(corrected.text)
  }
  if (correction || updates.length > 0) {
    drafts = []
  }

  if (!correction && updates.length === 0 && drafts.length === 0 && looksLikeFoodIntake(lastUser)) {
    const extracted = await generateCoachText(
      [
        '사용자 문장에서 실제로 먹은 음식만 JSON 배열로 추출하라.',
        '형식: [{"name":"음식명 수량","kcal":0,"carb_g":0,"protein_g":0,"fat_g":0}]',
        '닭가슴살 22g은 단백질 22g 제품 기준으로, 계란 흰자 6개는 약 100kcal·단백질 21g으로 계산하라.',
        '추천 질문이거나 먹은 음식이 없으면 [] 만 출력하라. 수량이나 종류가 불명확하면 [] 만 출력하라. 설명 문장은 쓰지 마라.',
      ].join('\n'),
      [{ role: 'user', content: lastUser }],
    )
    drafts = extracted.text ? parseNutritionLogJson(extracted.text) : []
    if (drafts.length === 0 && hasConfirmedFoodQuantity(lastUser)) {
      drafts = buildRuleBasedNutritionReply(
        lastUser,
        profile,
        generated.text == null ? generated.reason : 'unavailable',
        context.summary,
        context.todayRun,
        { todayItems: context.todayItems },
      ).logs
    }
  }

  let persisted: {
    todayItems: NutritionTodayItem[]
    summary: NutritionTodaySummary
    loggedItems: NutritionTodayItem[]
    saveError?: string
  }
  let updatedItems: NutritionTodayItem[] = []
  if (updates.length > 0) {
    const updated = await persistUpdates(context, updates)
    persisted = {
      todayItems: updated.todayItems,
      summary: updated.summary,
      loggedItems: [],
      saveError: updated.saveError,
    }
    updatedItems = updated.updatedItems
  } else if (correction) {
    persisted = { todayItems: context.todayItems, summary: context.summary, loggedItems: [] }
  } else {
    persisted = await persistLogs(context, drafts)
  }

  const previousReplies = messages
    .filter((message) => message.role === 'assistant')
    .slice(-2)
    .map((message) => message.content)
  const reply =
    cleanNutritionCoachReply(rawReply, previousReplies) ||
    '방금 내용을 정리하지 못했어요. 드신 음식이랑 양을 한 번만 더 알려 주세요.'

  return jsonState(
    reply,
    persisted.summary,
    persisted.todayItems,
    persisted.loggedItems,
    generated.text ? generated.source : 'fallback',
    persisted.saveError,
    updatedItems,
  )
}

import { NextResponse } from 'next/server'
import {
  applyNutritionMemoryUpdate,
  buildNutritionCoachSystemPrompt,
  buildRuleBasedNutritionReply,
  sanitizeNutritionMemory,
  sanitizeNutritionMessages,
  sanitizeNutritionProfile,
  splitNutritionCoachReply,
  type NutritionChatMessage,
  type NutritionChatProfile,
  type NutritionMemoryState,
} from '@/lib/nutrition-chat'
import {
  loadMemberNutritionMemory,
  resolveNutritionMemberId,
  saveMemberNutritionMemory,
} from '@/lib/nutrition-memory'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const GEMINI_MODEL = 'gemini-2.5-flash'
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const GROQ_MODEL = 'llama-3.3-70b-versatile'

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>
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

function extractGeminiText(payload: GeminiResponse | null): string | null {
  const text = payload?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text?.trim() ?? '')
    .filter(Boolean)
    .join('\n')
    .trim()
  return text || null
}

async function callGemini(
  apiKey: string,
  systemPrompt: string,
  messages: NutritionChatMessage[],
): Promise<{ ok: true; text: string } | { ok: false; retry: boolean; quota: boolean }> {
  try {
    const response = await fetch(GEMINI_URL, {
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
          temperature: 0.8,
          maxOutputTokens: 900,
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
    }
  } catch {
    return { ok: false, retry: true, quota: false }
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
        temperature: 0.8,
        max_tokens: 900,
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

  for (const apiKey of geminiKeys) {
    const result = await callGemini(apiKey, systemPrompt, messages)
    if (result.ok) return { text: result.text, source: 'gemini' }
    if (result.quota) sawQuota = true
  }

  if (groqKey) {
    const groqText = await callGroq(groqKey, systemPrompt, messages)
    if (groqText) return { text: groqText, source: 'groq' }
  }

  if (!sawGemini && !groqKey) return { text: null, reason: 'missing-key' }
  return { text: null, reason: sawQuota ? 'quota' : 'unavailable' }
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({
      reply: '대화 내용을 읽지 못했어요. 먹은 음식을 다시 입력해 주세요.',
      source: 'fallback',
    })
  }

  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const messages = sanitizeNutritionMessages(record.messages)
  const profile = sanitizeNutritionProfile({
    ...record,
    ...(record.profile && typeof record.profile === 'object'
      ? (record.profile as Record<string, unknown>)
      : {}),
  })
  const lastUser = [...messages].reverse().find((message) => message.role === 'user')
  const guestMemory = sanitizeNutritionMemory(record.memory)

  if (!profile || !lastUser) {
    return NextResponse.json({
      reply: '계산기 정보와 먹은 음식을 함께 보내 주세요.',
      source: 'fallback',
    })
  }

  const memberId = await resolveNutritionMemberId(
    typeof record.memberId === 'string' ? record.memberId : null,
  )
  const loaded = memberId ? await loadMemberNutritionMemory(memberId) : { ready: false, memory: guestMemory }
  const memory: NutritionMemoryState = loaded.ready ? loaded.memory : guestMemory
  const systemPrompt = buildNutritionCoachSystemPrompt(profile, memory)

  const generated = await generateCoachText(systemPrompt, messages)
  const parsed = generated.text
    ? splitNutritionCoachReply(generated.text)
    : buildRuleBasedNutritionReply(lastUser.content, profile, generated.reason, memory)

  const reply =
    parsed.reply ||
    '방금 내용을 정리하지 못했어요. 드신 음식이랑 양을 한 번만 더 알려 주세요.'
  const nextMemory = applyNutritionMemoryUpdate(memory, parsed.memory)

  if (memberId && loaded.ready && parsed.memory) {
    await saveMemberNutritionMemory(memberId, parsed.memory)
  }

  return NextResponse.json({
    reply,
    source: generated.text ? generated.source : 'fallback',
    memory: nextMemory,
  })
}

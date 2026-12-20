import { NextResponse } from 'next/server'
import {
  buildNutritionCoachSystemPrompt,
  buildRuleBasedNutritionReply,
  sanitizeNutritionMessages,
  sanitizeNutritionProfile,
} from '@/lib/nutrition-chat'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const GEMINI_MODEL = 'gemini-2.5-flash'
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`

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
  const profile = sanitizeNutritionProfile(record.profile)
  const lastUser = [...messages].reverse().find((message) => message.role === 'user')

  if (!profile || !lastUser) {
    return NextResponse.json({
      reply: '계산기 정보와 먹은 음식을 함께 보내 주세요.',
      source: 'fallback',
    })
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    return NextResponse.json({
      reply: buildRuleBasedNutritionReply(lastUser.content, profile, 'missing-key'),
      source: 'fallback',
    })
  }

  try {
    const response = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildNutritionCoachSystemPrompt(profile) }],
        },
        contents: messages.map((message) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: message.content }],
        })),
        generationConfig: {
          temperature: 0.6,
          maxOutputTokens: 700,
        },
      }),
    })

    const payload = (await response.json().catch(() => null)) as GeminiResponse | null
    const reply = extractGeminiText(payload)

    if (!response.ok || !reply) {
      const reason = isQuotaError(response.status, payload) ? 'quota' : 'unavailable'
      return NextResponse.json({
        reply: buildRuleBasedNutritionReply(lastUser.content, profile, reason),
        source: 'fallback',
      })
    }

    return NextResponse.json({ reply, source: 'gemini' })
  } catch {
    return NextResponse.json({
      reply: buildRuleBasedNutritionReply(lastUser.content, profile, 'unavailable'),
      source: 'fallback',
    })
  }
}

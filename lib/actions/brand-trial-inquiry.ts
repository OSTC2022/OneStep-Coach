'use server'

import { PROGRAMS } from '@/lib/brand-site/content'
import {
  buildTrialKakaoMessage,
  getBrandKakaoChatUrl,
} from '@/lib/brand-site/kakao-inquiry'
import { normalizeKrPhone } from '@/lib/brand-site/solapi-sms'

export type BrandTrialInquiryInput = {
  name: string
  phone: string
  age?: string
  sport?: string
  programId: string
  preferredDates?: string[]
  preferredTime?: string
  message?: string
  consent: boolean
}

export type BrandTrialInquiryResult =
  | {
      ok: true
      channel: 'kakao'
      chatUrl: string
      draftMessage: string
    }
  | {
      ok: false
      error: string
    }

const PROGRAM_IDS = new Set(PROGRAMS.map((p) => p.id))

/** IP/폰 기준 간단 쿨다운 (서버리스에서는 인스턴스 단위 best-effort) */
const recentByKey = new Map<string, number>()
const COOLDOWN_MS = 60_000

export async function submitBrandTrialInquiry(
  input: BrandTrialInquiryInput,
): Promise<BrandTrialInquiryResult> {
  const name = input.name?.trim() ?? ''
  const phoneRaw = input.phone?.trim() ?? ''
  const phone = normalizeKrPhone(phoneRaw)
  const age = input.age?.trim() || undefined
  const sport = input.sport?.trim() || undefined
  const programId = input.programId?.trim() ?? ''
  const preferredDates =
    input.preferredDates
      ?.map((value) => value.trim())
      .filter(Boolean)
      .slice(0, 5) ?? []
  const preferredTime = input.preferredTime?.trim() || undefined
  const message = input.message?.trim() || undefined

  if (!name || name.length > 40) {
    return { ok: false, error: '이름을 올바르게 입력해 주세요.' }
  }
  if (phone.length < 10 || phone.length > 11) {
    return { ok: false, error: '연락처를 올바르게 입력해 주세요.' }
  }
  if (age && age.length > 20) {
    return { ok: false, error: '나이(만)를 올바르게 입력해 주세요.' }
  }
  if (sport && sport.length > 60) {
    return { ok: false, error: '현재 종목을 올바르게 입력해 주세요.' }
  }
  if (!PROGRAM_IDS.has(programId as (typeof PROGRAMS)[number]['id'])) {
    return { ok: false, error: '관심 프로그램을 선택해 주세요.' }
  }
  if (!input.consent) {
    return { ok: false, error: '개인정보 수집 및 이용에 동의해 주세요.' }
  }
  if (preferredTime && preferredTime.length > 80) {
    return { ok: false, error: '희망 수업 시간이 너무 깁니다.' }
  }
  if (message && message.length > 500) {
    return { ok: false, error: '상담 내용은 500자 이내로 작성해 주세요.' }
  }

  const cooldownKey = phone
  const last = recentByKey.get(cooldownKey) ?? 0
  if (Date.now() - last < COOLDOWN_MS) {
    return {
      ok: false,
      error: '잠시 후 다시 신청해 주세요. (1분 이내 중복 신청 제한)',
    }
  }

  const chatUrl = getBrandKakaoChatUrl()
  if (!chatUrl) {
    return {
      ok: false,
      error: '카카오톡 채널이 설정되지 않았습니다. 잠시 후 다시 시도해 주세요.',
    }
  }

  const programLabel =
    PROGRAMS.find((p) => p.id === programId)?.nameKo ?? programId

  const draftMessage = buildTrialKakaoMessage({
    name,
    phone: phoneRaw,
    age,
    sport,
    programLabel,
    preferredDates,
    preferredTime,
    message,
  })

  recentByKey.set(cooldownKey, Date.now())
  return {
    ok: true,
    channel: 'kakao',
    chatUrl,
    draftMessage,
  }
}

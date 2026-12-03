'use server'

import { PROGRAMS } from '@/lib/brand-site/content'
import {
  isSolapiKakaoConfigured,
  sendSolapiKakaoBookingNotify,
} from '@/lib/brand-site/solapi-kakao'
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
  | { ok: true; channel: 'kakao' }
  | { ok: false; error: string }

const PROGRAM_IDS = new Set(PROGRAMS.map((p) => p.id))

/** 체험 신청 → 관리자에게 예약 알림 카톡(ATA) 1통. 채널 이동 없음. */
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
  if (message && message.length > 500) {
    return { ok: false, error: '상담 내용은 500자 이내로 작성해 주세요.' }
  }

  if (!isSolapiKakaoConfigured()) {
    return {
      ok: false,
      error: '신청 알림 설정이 없습니다. 잠시 후 다시 시도하거나 전화로 문의해 주세요.',
    }
  }

  const programLabel =
    PROGRAMS.find((p) => p.id === programId)?.nameKo ?? programId

  // 관리자에게 예약 알림 카톡 1통 (수신 번호는 BRAND_INQUIRY_SMS_TO)
  const when =
    preferredDates.length > 0 ? preferredDates.join(', ') : '희망 일시 미정'
  const result = await sendSolapiKakaoBookingNotify({
    when: `${when} / ${programLabel}`,
    name,
    ageLabel: [age, sport ? `종목 ${sport}` : null, message ? `문의: ${message}` : null]
      .filter(Boolean)
      .join(' · ') || '-',
    phone: phoneRaw,
  })

  if (!result.ok) {
    console.error('[brand-trial] notify failed:', result.error)
    return {
      ok: false,
      error: '신청 접수 중 알림 전송에 실패했습니다. 잠시 후 다시 시도하거나 전화로 문의해 주세요.',
    }
  }

  return { ok: true, channel: 'kakao' }
}

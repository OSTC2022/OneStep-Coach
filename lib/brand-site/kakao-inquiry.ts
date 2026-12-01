import {
  buildKakaoChannelChatUrl,
  resolveKakaoLink,
  toKakaoChannelChatUrl,
} from '@/lib/sns-links'
import { KAKAO_CHANNEL_DEFAULT_ID } from '@/lib/center-contact'

/** 브랜드 홈·체험 신청용 카카오 채널 (환경변수 우선) */
export function getBrandKakaoChannelValue(): string {
  return (
    process.env.NEXT_PUBLIC_BRAND_KAKAO_CHANNEL?.trim() ||
    KAKAO_CHANNEL_DEFAULT_ID
  )
}

/**
 * 채널 1:1 채팅 URL.
 * - pf.kakao.com / _xxxxx → 표준 채널
 * - onesteptc 같은 검색 슬러그 → pf.kakao.com/{slug}/chat 시도
 */
export function getBrandKakaoChatUrl(): string | null {
  const value = getBrandKakaoChannelValue()
  if (!value) return null

  const link = resolveKakaoLink(value)
  if (link.kind === 'channel_friend') {
    return toKakaoChannelChatUrl(link.href)
  }
  if (link.kind === 'external') {
    if (/pf\.kakao\.com/i.test(link.href) || /open\.kakao\.com/i.test(link.href)) {
      return toKakaoChannelChatUrl(link.href)
    }
    return link.href
  }

  // 개인 ID로 분류돼도 브랜드 기본값·명시 env는 채널 채팅으로 연다
  if (/^[A-Za-z0-9_-]+$/.test(value)) {
    return buildKakaoChannelChatUrl(value)
  }
  return null
}

export type TrialInquiryDraft = {
  name: string
  phone: string
  age?: string
  sport?: string
  programLabel: string
  preferredDates?: string[]
  preferredTime?: string
  message?: string
}

/** 카톡에 붙여넣을 신청 문구 */
export function buildTrialKakaoMessage(draft: TrialInquiryDraft): string {
  const lines = [
    '[ONE STEP 체험 수업 신청]',
    `이름: ${draft.name}`,
    `연락처: ${draft.phone}`,
  ]
  if (draft.age?.trim()) lines.push(`나이(만): ${draft.age.trim()}`)
  if (draft.sport?.trim()) lines.push(`현재 종목: ${draft.sport.trim()}`)
  lines.push(`관심 프로그램: ${draft.programLabel}`)
  if (draft.preferredDates?.length) {
    lines.push(`희망 일시: ${draft.preferredDates.join(', ')}`)
  }
  if (draft.preferredTime?.trim()) {
    lines.push(`희망 시간: ${draft.preferredTime.trim()}`)
  }
  if (draft.message?.trim()) {
    lines.push(`상담 내용: ${draft.message.trim()}`)
  }
  lines.push('', '홈페이지에서 신청했습니다.')
  return lines.join('\n')
}

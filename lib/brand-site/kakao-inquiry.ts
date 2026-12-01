import {
  buildKakaoChannelChatUrl,
  buildKakaoChannelFriendUrl,
  extractChannelPublicId,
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

function resolveChannelPublicId(value: string): string | null {
  const fromUrl = extractChannelPublicId(value)
  if (fromUrl) return fromUrl
  if (/^_[A-Za-z0-9_-]+$/.test(value.trim())) return value.trim()
  return null
}

/** 채널 홈 URL — PC 브라우저에서도 열림 */
export function getBrandKakaoChannelHomeUrl(): string | null {
  const value = getBrandKakaoChannelValue()
  if (!value) return null
  const id = resolveChannelPublicId(value)
  if (id) return `https://pf.kakao.com/${id}`
  const link = resolveKakaoLink(value)
  if (link.kind === 'channel_friend') {
    return link.href.replace(/\/friend\/?$/i, '')
  }
  if (link.kind === 'external' && /pf\.kakao\.com/i.test(link.href)) {
    return link.href.replace(/\/(chat|friend)\/?$/i, '')
  }
  return null
}

/**
 * 채널 1:1 채팅 URL.
 * 모바일 카톡 앱에서는 잘 열리지만, PC 웹에서는 '페이지 없음'이 자주 납니다.
 */
export function getBrandKakaoChatUrl(): string | null {
  const value = getBrandKakaoChannelValue()
  if (!value) return null

  const id = resolveChannelPublicId(value)
  if (id) return buildKakaoChannelChatUrl(id)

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

  if (/^[A-Za-z0-9_-]+$/.test(value)) {
    return buildKakaoChannelChatUrl(value)
  }
  return null
}

/** 친구 추가 URL */
export function getBrandKakaoFriendUrl(): string | null {
  const value = getBrandKakaoChannelValue()
  if (!value) return null
  const id = resolveChannelPublicId(value)
  if (id) return buildKakaoChannelFriendUrl(id)
  return getBrandKakaoChannelHomeUrl()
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

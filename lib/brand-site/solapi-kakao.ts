import { createHmac, randomBytes } from 'crypto'
import {
  normalizeKrPhone,
  type SolapiSendResult,
} from '@/lib/brand-site/solapi-sms'
import { resolveSolapiUrl } from '@/lib/brand-site/solapi-endpoint'

function buildAuthorizationHeader(apiKey: string, apiSecret: string): string {
  const date = new Date().toISOString()
  const salt = randomBytes(16).toString('hex')
  const signature = createHmac('sha256', apiSecret)
    .update(date + salt)
    .digest('hex')
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`
}

function getSolapiAuth() {
  const apiKey = process.env.SOLAPI_API_KEY?.trim()
  const apiSecret = process.env.SOLAPI_API_SECRET?.trim()
  if (!apiKey || !apiSecret) return null
  return {
    apiKey,
    apiSecret,
    header: buildAuthorizationHeader(apiKey, apiSecret),
  }
}

/** 알림톡/친구톡 발송에 필요한 Solapi·채널 설정 */
export function isSolapiKakaoChannelReady(): boolean {
  return Boolean(
    process.env.SOLAPI_API_KEY?.trim() &&
      process.env.SOLAPI_API_SECRET?.trim() &&
      process.env.SOLAPI_KAKAO_PF_ID?.trim(),
  )
}

/** 예약 링크 알림용 (수신 번호 BRAND_INQUIRY_SMS_TO) */
export function isSolapiKakaoConfigured(): boolean {
  return (
    isSolapiKakaoChannelReady() &&
    Boolean(process.env.BRAND_INQUIRY_SMS_TO?.trim())
  )
}

function resolveBookingTemplateId(override?: string): string | null {
  return (
    override?.trim() ||
    process.env.SOLAPI_KAKAO_BOOKING_TEMPLATE_ID?.trim() ||
    null
  )
}

/**
 * 예약자 본인에게 보내는 예약 완료 알림톡 템플릿.
 *  · SOLAPI_KAKAO_BOOKER_TEMPLATE_ID 가 있으면 전용 템플릿
 *  · 없으면 기존 예약 알림 템플릿(SOLAPI_KAKAO_BOOKING_TEMPLATE_ID)을 같은 변수로 재사용한다.
 *    (두 템플릿 모두 #{일시} #{이름} #{신청자} #{나이} #{연락처} 변수를 받는다)
 */
export function resolveBookingBookerTemplateId(): string | null {
  return (
    process.env.SOLAPI_KAKAO_BOOKER_TEMPLATE_ID?.trim() ||
    process.env.SOLAPI_KAKAO_BOOKING_TEMPLATE_ID?.trim() ||
    null
  )
}

/** 예약자 전용 템플릿이 따로 설정돼 있는지 */
export function hasDedicatedBookingBookerTemplate(): boolean {
  return Boolean(process.env.SOLAPI_KAKAO_BOOKER_TEMPLATE_ID?.trim())
}

async function assertAlimtalkTemplateReady(
  templateId: string,
): Promise<SolapiSendResult | null> {
  const auth = getSolapiAuth()
  if (!auth) {
    return { ok: false, error: 'Solapi API Key가 없습니다.' }
  }

  try {
    const endpoint = resolveSolapiUrl(
      `/kakao/v2/templates/${encodeURIComponent(templateId)}`,
    )
    const response = await fetch(endpoint.url, {
      headers: { Authorization: auth.header, ...endpoint.headers },
    })
    const raw = await response.text()
    let parsed: { status?: string; name?: string; errorMessage?: string } = {}
    try {
      parsed = raw ? (JSON.parse(raw) as typeof parsed) : {}
    } catch {
      /* ignore */
    }

    if (!response.ok) {
      return {
        ok: false,
        error: `알림톡 템플릿을 확인할 수 없습니다. (${parsed.errorMessage || response.status})`,
      }
    }

    const status = (parsed.status || '').toUpperCase()
    if (status === 'APPROVED') return null

    if (status === 'INSPECTING' || status === 'PENDING') {
      return {
        ok: false,
        error:
          '알림톡 템플릿이 아직 검수 중입니다. Solapi에서 승인(APPROVED)되면 다시 보내 주세요.',
      }
    }
    if (status === 'REJECTED') {
      return {
        ok: false,
        error: '알림톡 템플릿이 반려되었습니다. Solapi에서 템플릿을 수정·재검수해 주세요.',
      }
    }
    return {
      ok: false,
      error: `알림톡 템플릿 상태가 발송 불가입니다. (현재: ${status || '알 수 없음'})`,
    }
  } catch (error) {
    console.error('[solapi-kakao] template check:', error)
    return {
      ok: false,
      error: '알림톡 템플릿 상태 확인 중 오류가 발생했습니다.',
    }
  }
}

export type BookingKakaoNotifyPayload = {
  /** 예: 12/5(토) 11:00 */
  when: string
  name: string
  ageLabel: string
  phone: string
  /** 없으면 센터 수신 번호(BRAND_INQUIRY_SMS_TO) */
  toPhone?: string
}

async function sendSolapiKakaoMessage(input: {
  to: string
  variables: Record<string, string>
  friendText: string
  templateId?: string
}): Promise<SolapiSendResult> {
  const auth = getSolapiAuth()
  const pfId = process.env.SOLAPI_KAKAO_PF_ID?.trim()
  const from = normalizeKrPhone(process.env.SOLAPI_FROM ?? '')
  const to = normalizeKrPhone(input.to)

  if (!auth || !pfId) {
    return {
      ok: false,
      error: '카카오톡 발송 설정이 없습니다. (SOLAPI_KAKAO_PF_ID)',
    }
  }
  if (to.length < 10) {
    return { ok: false, error: '수신 번호 형식이 올바르지 않습니다.' }
  }

  const templateId = resolveBookingTemplateId(input.templateId)
  if (!templateId) {
    return {
      ok: false,
      error:
        '알림톡 템플릿 ID가 없습니다. SOLAPI_KAKAO_BOOKING_TEMPLATE_ID 를 설정해 주세요.',
    }
  }

  const notReady = await assertAlimtalkTemplateReady(templateId)
  if (notReady) return notReady

  const message: Record<string, unknown> = {
    to,
    ...(from ? { from } : {}),
    type: 'ATA',
    text: input.friendText,
    kakaoOptions: {
      pfId,
      templateId,
      variables: input.variables,
      disableSms: true,
    },
  }

  try {
    const endpoint = resolveSolapiUrl('/messages/v4/send')
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: auth.header,
        ...endpoint.headers,
      },
      body: JSON.stringify({ message }),
    })

    const raw = await response.text()
    let parsed: { groupId?: string; errorCode?: string; errorMessage?: string } =
      {}
    try {
      parsed = raw ? (JSON.parse(raw) as typeof parsed) : {}
    } catch {
      /* ignore */
    }

    if (!response.ok) {
      const detail =
        parsed.errorMessage ||
        parsed.errorCode ||
        raw.slice(0, 200) ||
        `HTTP ${response.status}`
      console.error('[solapi-kakao]', response.status, detail)

      if (/보낼 수 없는 메시지 타입|Forbidden/i.test(detail)) {
        return {
          ok: false,
          error:
            '카카오톡 발송 실패: Solapi API Key에 알림톡(ATA) 발송 권한이 없거나, 템플릿이 아직 승인되지 않았습니다. 콘솔에서 키 권한(message:send-ata)과 템플릿 APPROVED 상태를 확인해 주세요.',
        }
      }

      return { ok: false, error: `카카오톡 발송 실패: ${detail}` }
    }

    return { ok: true, groupId: parsed.groupId }
  } catch (error) {
    console.error('[solapi-kakao]', error)
    return {
      ok: false,
      error: '카카오톡 발송 중 네트워크 오류가 발생했습니다.',
    }
  }
}

/**
 * 예약 링크 신청 → 센터 담당자 카카오톡 알림
 */
export async function sendSolapiKakaoBookingNotify(
  payload: BookingKakaoNotifyPayload,
): Promise<SolapiSendResult> {
  const to = payload.toPhone?.trim() || process.env.BRAND_INQUIRY_SMS_TO?.trim()
  if (!to) {
    return { ok: false, error: '수신 번호(BRAND_INQUIRY_SMS_TO)가 없습니다.' }
  }

  const age = payload.ageLabel || '-'
  const variables: Record<string, string> = {
    '#{일시}': payload.when,
    '#{신청자}': payload.name,
    '#{이름}': payload.name,
    '#{나이}': age,
    '#{연락처}': payload.phone,
  }

  const friendText = [
    '[ONE STEP] 예약 링크 신청',
    `일시: ${payload.when}`,
    `신청자: ${payload.name}`,
    `나이: ${age}`,
    `연락처: ${payload.phone}`,
    '캘린더에 등록되었습니다.',
  ].join('\n')

  return sendSolapiKakaoMessage({ to, variables, friendText })
}

/**
 * 예약 완료 → 예약자 본인 카카오톡 (자신이 예약한 날짜·시간·이름)
 *  · 전용 템플릿(SOLAPI_KAKAO_BOOKER_TEMPLATE_ID)이 있으면 그것을, 없으면 예약 알림 템플릿을 재사용한다.
 */
export async function sendSolapiKakaoBookerNotify(payload: {
  /** 예: 12/29(화) 11:00, 12/30(수) 14:00 */
  when: string
  name: string
  phone: string
}): Promise<SolapiSendResult> {
  const to = normalizeKrPhone(payload.phone)
  if (to.length < 10) {
    return { ok: false, error: '예약자 연락처 형식이 올바르지 않습니다.' }
  }

  const templateId = resolveBookingBookerTemplateId()
  if (!templateId) {
    return {
      ok: false,
      error:
        '알림톡 템플릿 ID가 없습니다. SOLAPI_KAKAO_BOOKER_TEMPLATE_ID(또는 SOLAPI_KAKAO_BOOKING_TEMPLATE_ID)를 설정해 주세요.',
    }
  }

  // 센터·강사 알림 템플릿과 같은 변수 이름을 모두 채워 둔다 — 어떤 템플릿이든 #{일시} #{이름} #{신청자} 를 받는다
  const variables: Record<string, string> = {
    '#{일시}': payload.when,
    '#{이름}': payload.name,
    '#{신청자}': payload.name,
    '#{나이}': '-',
    '#{연락처}': payload.phone,
  }

  // 대체문자(로그·미리보기)용 — 실제 발송 본문은 승인된 템플릿이 우선한다
  const friendText = [
    '[ONE STEP] 예약 완료 안내',
    `${payload.name}님, 예약이 완료되었습니다.`,
    `일시: ${payload.when}`,
    `이름: ${payload.name}`,
  ].join('\n')

  const result = await sendSolapiKakaoMessage({
    to,
    variables,
    friendText,
    templateId,
  })
  if (result.ok) {
    console.info('[solapi-kakao] 예약자 완료 알림 발송', {
      template: hasDedicatedBookingBookerTemplate()
        ? 'SOLAPI_KAKAO_BOOKER_TEMPLATE_ID'
        : 'SOLAPI_KAKAO_BOOKING_TEMPLATE_ID(재사용)',
    })
  }
  return result
}

/** 템플릿 ID 를 직접 지정해 알림톡 1건 발송 (레슨 리포트 등 신규 기능용) */
export async function sendSolapiKakaoTemplateMessage(input: {
  to: string
  templateId: string
  variables: Record<string, string>
  /** 템플릿 본문과 같은 대체 텍스트(로그용) */
  text: string
}): Promise<SolapiSendResult> {
  return sendSolapiKakaoMessage({
    to: input.to,
    variables: input.variables,
    friendText: input.text,
    templateId: input.templateId,
  })
}

/** 알림톡 템플릿 상태 조회 (읽기 전용) */
export async function getSolapiKakaoTemplateStatus(templateId: string): Promise<{
  ok: boolean
  status?: string
  name?: string
  error?: string
}> {
  const auth = getSolapiAuth()
  if (!auth) return { ok: false, error: 'Solapi API Key가 없습니다.' }
  try {
    const endpoint = resolveSolapiUrl(
      `/kakao/v2/templates/${encodeURIComponent(templateId)}`,
    )
    const response = await fetch(endpoint.url, {
      headers: { Authorization: auth.header, ...endpoint.headers },
    })
    const parsed = (await response.json().catch(() => ({}))) as {
      status?: string
      name?: string
      errorMessage?: string
    }
    if (!response.ok) {
      return { ok: false, error: parsed.errorMessage || `HTTP ${response.status}` }
    }
    return { ok: true, status: (parsed.status || '').toUpperCase(), name: parsed.name }
  } catch {
    return { ok: false, error: '템플릿 상태 확인 중 네트워크 오류가 발생했습니다.' }
  }
}

export type CoachDayKakaoNotifyPayload = {
  toPhone: string
  /** 예: 12/5(토) */
  dateLabel: string
  instructorName: string
  /** 수업 목록 한 줄 요약 */
  /** 타임별로 줄바꿈 정리된 수업 목록 */
  lessonSummary: string
  lessonCount?: number
  shareUrl?: string
}

/**
 * 강사 일일 수업 목록 → 강사 휴대폰으로 알림톡
 *
 * SOLAPI_KAKAO_COACH_DAY_TEMPLATE_ID 가 있으면 전용 템플릿
 * (#{강사} #{일시} #{건수} #{일정}) 으로, 없으면 예약 템플릿 변수에 끼워 보낸다.
 */
export async function sendSolapiKakaoCoachDayNotify(
  payload: CoachDayKakaoNotifyPayload,
): Promise<SolapiSendResult> {
  const summary = payload.lessonSummary
  const count = `${payload.lessonCount ?? 0}건`
  const dedicatedId = process.env.SOLAPI_KAKAO_COACH_DAY_TEMPLATE_ID?.trim()

  const variables: Record<string, string> = dedicatedId
    ? {
        '#{강사}': payload.instructorName,
        '#{일시}': payload.dateLabel,
        '#{건수}': count,
        '#{일정}': summary,
      }
    : {
        '#{일시}': payload.dateLabel,
        '#{신청자}': payload.instructorName,
        '#{이름}': payload.instructorName,
        '#{나이}': '-',
        '#{연락처}': `\n${summary}`,
      }

  const friendText = [
    '[ONE STEP] 당일 수업 일정 안내',
    `${payload.instructorName} 강사님 · ${payload.dateLabel} (${count})`,
    summary,
    payload.shareUrl ? `링크: ${payload.shareUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  return sendSolapiKakaoMessage({
    to: payload.toPhone,
    variables,
    friendText,
    templateId: dedicatedId || undefined,
  })
}
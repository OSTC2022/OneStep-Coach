import { createHmac, randomBytes } from 'crypto'
import { resolveSolapiUrl } from '@/lib/brand-site/solapi-endpoint'

export function normalizeKrPhone(value: string): string {
  return value.replace(/\D/g, '')
}

export function isSolapiSmsConfigured(): boolean {
  return Boolean(
    process.env.SOLAPI_API_KEY?.trim() &&
      process.env.SOLAPI_API_SECRET?.trim() &&
      process.env.SOLAPI_FROM?.trim() &&
      process.env.BRAND_INQUIRY_SMS_TO?.trim(),
  )
}

function buildAuthorizationHeader(apiKey: string, apiSecret: string): string {
  const date = new Date().toISOString()
  const salt = randomBytes(16).toString('hex')
  const signature = createHmac('sha256', apiSecret)
    .update(date + salt)
    .digest('hex')
  return `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`
}

export type SolapiSendResult =
  | { ok: true; groupId?: string }
  | { ok: false; error: string }

/** Solapi 단일 SMS/LMS 발송 */
export async function sendSolapiSms(text: string): Promise<SolapiSendResult> {
  const apiKey = process.env.SOLAPI_API_KEY?.trim()
  const apiSecret = process.env.SOLAPI_API_SECRET?.trim()
  const from = normalizeKrPhone(process.env.SOLAPI_FROM ?? '')
  const to = normalizeKrPhone(process.env.BRAND_INQUIRY_SMS_TO ?? '')

  if (!apiKey || !apiSecret || !from || !to) {
    return {
      ok: false,
      error: '문자 발송 설정이 완료되지 않았습니다. (Solapi 환경변수)',
    }
  }

  if (from.length < 8 || to.length < 10) {
    return { ok: false, error: '발신·수신 번호 형식이 올바르지 않습니다.' }
  }

  const bodyText = text.slice(0, 1000)

  try {
    const endpoint = resolveSolapiUrl('/messages/v4/send')
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: buildAuthorizationHeader(apiKey, apiSecret),
        ...endpoint.headers,
      },
      body: JSON.stringify({
        message: {
          to,
          from,
          text: bodyText,
          autoTypeDetect: true,
        },
      }),
    })

    const raw = await response.text()
    let parsed: { groupId?: string; errorCode?: string; errorMessage?: string } = {}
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
      console.error('[solapi-sms]', response.status, detail)
      return { ok: false, error: `문자 발송 실패: ${detail}` }
    }

    return { ok: true, groupId: parsed.groupId }
  } catch (error) {
    console.error('[solapi-sms]', error)
    return {
      ok: false,
      error: '문자 발송 중 네트워크 오류가 발생했습니다.',
    }
  }
}

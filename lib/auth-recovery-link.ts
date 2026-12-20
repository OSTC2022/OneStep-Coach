import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createAuthEmailClient } from '@/lib/supabase/auth-email-client'
import {
  getAppSmtpConfig,
  sendPasswordResetEmailViaSmtp,
} from '@/lib/mail/password-reset-mailer'
import { extractPasswordSetupRelayUrl } from '@/lib/password-setup-link'
import { isInternalAuthEmail } from '@/lib/auth-email'

export function extractAuthActionLink(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const props = record.properties
  if (props && typeof props === 'object') {
    const link = (props as Record<string, unknown>).action_link
    if (typeof link === 'string' && link.length > 0) return link
  }
  const direct = record.action_link
  if (typeof direct === 'string' && direct.length > 0) return direct
  return null
}

export function formatRecoveryEmailError(message?: string): string {
  const lower = message?.toLowerCase() ?? ''
  if (lower.includes('rate limit') || lower.includes('too many') || lower.includes('over_email_send_rate_limit')) {
    return '현재 메일 발송 한도에 도달했습니다. 잠시 후 다시 시도하거나 센터에 임시 비밀번호 발급을 요청해주세요.'
  }
  if (lower.includes('invalid') && lower.includes('redirect')) {
    return (
      'Redirect URL이 Supabase에 등록되지 않았습니다. Authentication → URL Configuration에 ' +
      '/auth/callback/hash 를 추가해주세요.'
    )
  }
  if (
    lower.includes('application-specific password required') ||
    lower.includes('invalidsecondfactor') ||
    lower.includes('534')
  ) {
    return (
      'Gmail 앱 비밀번호가 필요합니다. myaccount.google.com/apppasswords 에서 ' +
      '16자리 앱 비밀번호를 새로 만들고 SMTP_PASS에 넣으세요. (Gmail 로그인 비밀번호는 사용 불가)'
    )
  }
  if (
    lower.includes('badcredentials') ||
    lower.includes('username and password not accepted') ||
    lower.includes('535')
  ) {
    return (
      'Gmail 로그인이 거부되었습니다. SMTP_PASS에 앱 비밀번호 16자리(영문만)를 넣었는지 확인하세요.'
    )
  }
  if (
    lower.includes('error sending recovery email') ||
    lower.includes('sending recovery') ||
    lower.includes('smtp') ||
    lower.includes('authentication failed') ||
    lower.includes('invalid login')
  ) {
    return (
      '메일 발송에 실패했습니다. .env.local의 Gmail SMTP 설정을 확인해주세요. ' +
      '(SMTP_USER=전체이메일, SMTP_PASS=Gmail 앱 비밀번호 16자리)'
    )
  }
  if (lower.includes('smtp env not configured')) {
    return (
      '메일 발송 설정이 없습니다. Vercel(또는 .env.local)에 SMTP_HOST, SMTP_USER, SMTP_PASS를 설정하거나 Supabase Dashboard → Authentication → SMTP를 설정해주세요.'
    )
  }
  if (message) {
    return `메일 발송에 실패했습니다. (${message})`
  }
  return '메일 발송에 실패했습니다. Supabase SMTP 설정을 확인해주세요.'
}

export async function findAuthUserByEmail(
  email: string,
): Promise<{ id: string; email: string } | null> {
  try {
    const admin = createServiceRoleClient()
    let page = 1

    while (page <= 10) {
      const { data, error } = await admin.auth.admin.listUsers({
        page,
        perPage: 200,
      })
      if (error || !data.users.length) break

      const found = data.users.find(
        (user) => user.email?.toLowerCase() === email.toLowerCase(),
      )
      if (found?.email) {
        return { id: found.id, email: found.email }
      }

      if (!data.nextPage) break
      page = data.nextPage
    }
  } catch {
    return null
  }

  return null
}

export async function generatePasswordRecoveryLink(
  email: string,
): Promise<string | null> {
  try {
    const admin = createServiceRoleClient()

    const { data, error } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
    })
    if (!error) {
      const link = extractPasswordSetupRelayUrl(data, 'recovery')
      if (link) return link
    }
  } catch {
    return null
  }

  return null
}

async function sendPasswordResetEmailViaResend(
  to: string,
  resetLink: string,
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  if (!apiKey) return { sent: false, error: 'RESEND_API_KEY not configured' }

  const from =
    process.env.RESEND_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    'OneStep Coach <beth.t@example.com>'

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: '[OneStep Coach] 비밀번호 재설정',
        text: [
          '비밀번호 재설정을 요청하셨습니다.',
          '아래 링크를 눌러 새 비밀번호를 설정해주세요.',
          '',
          resetLink,
          '',
          '본인이 요청하지 않았다면 이 메일을 무시하세요.',
        ].join('\n'),
        html: `<p>비밀번호 재설정을 요청하셨습니다.</p><p><a href="${resetLink}">비밀번호 재설정하기</a></p><p>${resetLink}</p>`,
      }),
    })
    if (!response.ok) {
      const body = await response.text().catch(() => '')
      return { sent: false, error: body || `Resend ${response.status}` }
    }
    return { sent: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { sent: false, error: message }
  }
}

export async function sendPasswordRecoveryEmail(
  authEmail: string,
  deliverTo?: string,
): Promise<{ sent: boolean; error?: string; via?: 'resend' | 'app-smtp' | 'supabase' }> {
  const recipient = (deliverTo || authEmail).trim().toLowerCase()
  const resetLink = await generatePasswordRecoveryLink(authEmail)

  if (resetLink && process.env.RESEND_API_KEY?.trim()) {
    const resendResult = await sendPasswordResetEmailViaResend(recipient, resetLink)
    if (resendResult.sent) {
      return { sent: true, via: 'resend' }
    }
    console.warn('[auth-recovery] Resend failed, trying next mailer:', resendResult.error)
  }

  const smtpConfig = getAppSmtpConfig()
  if (smtpConfig && resetLink) {
    const smtpResult = await sendPasswordResetEmailViaSmtp(recipient, resetLink)
    if (smtpResult.sent) {
      return { sent: true, via: 'app-smtp' }
    }
    console.warn(
      '[auth-recovery] app SMTP failed, falling back to Supabase email:',
      smtpResult.error,
    )
  }

  if (isInternalAuthEmail(authEmail) || authEmail.toLowerCase().endsWith('.local')) {
    return {
      sent: false,
      error:
        '메일 발송에 실패했습니다. 센터에 임시 비밀번호 발급을 요청해주세요.',
    }
  }

  try {
    const anon = createAuthEmailClient()
    const { error } = await anon.auth.resetPasswordForEmail(authEmail, {
      redirectTo: 'https://onesteptc.com/auth/set-password',
    })
    if (!error) {
      return { sent: true, via: 'supabase' }
    }
    return { sent: false, error: error.message }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { sent: false, error: message }
  }
}

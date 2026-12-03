import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { sendSolapiKakaoTemplateMessage } from '@/lib/brand-site/solapi-kakao'
import {
  buildLessonReviewVariables,
  isTransientSendError,
  NOTIFY_INLINE_BACKOFF_MS,
  NOTIFY_INLINE_RETRIES,
  NOTIFY_MAX_ATTEMPTS,
  NOTIFY_STALE_SENDING_MS,
  pickRecipientPhone,
  renderLessonReviewPreview,
  resolveSendMode,
  type SendMode,
} from './messaging'
import type { LessonReportData, NotifyStatus } from './types'

export type DeliveryOutcome = {
  reviewMemberId: string
  /** already = 이미 발송됨(중복 방지), busy = 다른 요청이 처리 중 */
  status: NotifyStatus | 'already' | 'busy' | 'not_found' | 'limit'
  mode?: SendMode
  error?: string
}

export function getSendModeFromEnv() {
  return resolveSendMode({
    liveFlag: process.env.LESSON_REVIEW_LIVE_SEND_ENABLED?.trim() === 'true',
    templateId: process.env.SOLAPI_KAKAO_LESSON_REVIEW_TEMPLATE_ID,
  })
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

type ReviewMemberForSend = {
  id: string
  member_id: string
  notify_status: NotifyStatus
  notify_attempts: number
  notify_claimed_at: string | null
  report: LessonReportData
  lesson_date: string
}

/**
 * 회원 1명에게 리포트 알림톡을 발송(또는 모의 발송)한다.
 * - 'sending' 락을 낙관적으로 선점 → 같은 레슨 중복 발송 방지
 * - 이미 'sent' 이면 다시 보내지 않는다 (실제 발송은 정확히 1번)
 * - 일시 오류만 인라인 재시도, 총 시도 횟수는 NOTIFY_MAX_ATTEMPTS 로 제한
 */
export async function deliverReviewMember(
  db: SupabaseClient,
  reviewMemberId: string,
  options?: { userId?: string | null },
): Promise<DeliveryOutcome> {
  const { mode } = getSendModeFromEnv()
  const templateId = process.env.SOLAPI_KAKAO_LESSON_REVIEW_TEMPLATE_ID?.trim() || null

  const { data: row, error: rowError } = await db
    .from('lesson_review_members')
    .select('id, member_id, notify_status, notify_attempts, notify_claimed_at, report, lesson_date')
    .eq('id', reviewMemberId)
    .maybeSingle()
  if (rowError || !row) {
    return { reviewMemberId, status: 'not_found', error: rowError?.message }
  }
  const current = row as ReviewMemberForSend

  const claimable: NotifyStatus[] = ['pending', 'failed', 'skipped']
  if (mode === 'live') claimable.push('mock_sent') // 모의 → 실제 전환 시 한 번 실제 발송
  const staleBefore = Date.now() - NOTIFY_STALE_SENDING_MS
  const staleSending =
    current.notify_status === 'sending' &&
    current.notify_claimed_at != null &&
    new Date(current.notify_claimed_at).getTime() < staleBefore
  if (!claimable.includes(current.notify_status) && !staleSending) {
    return {
      reviewMemberId,
      status: current.notify_status === 'sending' ? 'busy' : 'already',
      mode,
    }
  }
  if (current.notify_attempts >= NOTIFY_MAX_ATTEMPTS) {
    return {
      reviewMemberId,
      status: 'limit',
      error: `최대 재시도 횟수(${NOTIFY_MAX_ATTEMPTS}회)를 넘었습니다. 원인을 확인한 뒤 관리자에게 문의하세요.`,
    }
  }

  // ── 락 선점 (상태·시도 횟수가 그대로일 때만 성공)
  const nowIso = new Date().toISOString()
  const attemptNo = current.notify_attempts + 1
  const { data: claimed } = await db
    .from('lesson_review_members')
    .update({
      notify_status: 'sending',
      notify_claimed_at: nowIso,
      notify_attempts: attemptNo,
      updated_at: nowIso,
    })
    .eq('id', reviewMemberId)
    .eq('notify_status', current.notify_status)
    .eq('notify_attempts', current.notify_attempts)
    .select('id')
    .maybeSingle()
  if (!claimed) return { reviewMemberId, status: 'busy', mode }

  const finish = async (
    status: NotifyStatus,
    extra: { error?: string; groupId?: string | null },
  ): Promise<DeliveryOutcome> => {
    const doneIso = new Date().toISOString()
    await db
      .from('lesson_review_members')
      .update({
        notify_status: status,
        notify_mode: mode,
        notify_last_error: extra.error ?? null,
        notify_sent_at: status === 'sent' || status === 'mock_sent' ? doneIso : null,
        notify_claimed_at: null,
        updated_at: doneIso,
      })
      .eq('id', reviewMemberId)
    await db.from('lesson_review_notifications').insert({
      review_member_id: reviewMemberId,
      attempt_no: attemptNo,
      mode,
      status: status === 'sent' || status === 'mock_sent' ? 'success' : 'failed',
      template_id: templateId,
      solapi_group_id: extra.groupId ?? null,
      error_message: extra.error ?? null,
      created_by: options?.userId ?? null,
    })
    return { reviewMemberId, status, mode, error: extra.error }
  }

  // ── 수신자
  const { data: member } = await db
    .from('members')
    .select('name, age, phone, parent_phone')
    .eq('id', current.member_id)
    .maybeSingle()
  if (!member) return finish('failed', { error: '회원 정보를 찾을 수 없습니다.' })

  const phone = pickRecipientPhone({
    age: member.age,
    phone: member.phone,
    parentPhone: member.parent_phone,
  })
  if (!phone) return finish('skipped', { error: '수신 가능한 연락처가 없습니다.' })

  const messageInput = {
    memberName: member.name as string,
    lessonDate: current.lesson_date,
    trainingLabel: current.report.trainingType.label,
    reportId: current.id,
  }

  // ── 모의 발송: 외부 호출 없음
  if (mode === 'mock') {
    return finish('mock_sent', { groupId: null })
  }

  // ── 실제 발송
  const variables = buildLessonReviewVariables(messageInput)
  const text = renderLessonReviewPreview(messageInput)
  let lastError = ''
  for (let tryIndex = 0; tryIndex <= NOTIFY_INLINE_RETRIES; tryIndex += 1) {
    const result = await sendSolapiKakaoTemplateMessage({
      to: phone,
      templateId: templateId!,
      variables,
      text,
    })
    if (result.ok) return finish('sent', { groupId: result.groupId ?? null })
    lastError = result.error ?? '알 수 없는 오류'
    if (!isTransientSendError(lastError) || tryIndex === NOTIFY_INLINE_RETRIES) break
    await sleep(NOTIFY_INLINE_BACKOFF_MS[tryIndex] ?? 1500)
  }
  return finish('failed', { error: lastError })
}

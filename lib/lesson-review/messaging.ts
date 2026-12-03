/**
 * 레슨 리포트 알림톡 — 문구·변수·발송 모드 결정 (순수 모듈)
 *
 * 실제 발송은 server-only `sender.ts` 가 담당한다.
 * 승인된 템플릿 ID + 명시적 플래그가 없으면 항상 '모의 발송'이다.
 */
import { format, parseISO } from 'date-fns'
import { ko } from 'date-fns/locale'

/** Solapi 에 등록할 알림톡 템플릿 본문 (변수 4개) — 미리보기·문서와 동일 */
export const LESSON_REVIEW_TEMPLATE_BODY = [
  '[ONE STEP] 레슨 복습 안내',
  '',
  '#{회원명}님, 오늘 레슨 복습 리포트가 등록되었습니다.',
  '',
  '■ 레슨 일자: #{레슨일자}',
  '■ 오늘 훈련: #{훈련유형}',
  '',
  '다음 레슨 전까지 자율 훈련을 확인하고 완료 체크해 주세요.',
].join('\n')

export const LESSON_REVIEW_TEMPLATE_VARIABLES = [
  '#{회원명}',
  '#{레슨일자}',
  '#{훈련유형}',
  '#{리포트ID}',
] as const

/** 알림톡 하단 버튼 URL (템플릿 등록 시 `#{리포트ID}` 를 경로에 사용) */
export const LESSON_REVIEW_BUTTON_PATH = '/dashboard/my/lessons/'

export type LessonReviewMessageInput = {
  memberName: string
  lessonDate: string
  trainingLabel: string
  reportId: string
}

export function formatLessonDateLabel(lessonDate: string): string {
  try {
    return format(parseISO(lessonDate), 'M/d(EEE)', { locale: ko })
  } catch {
    return lessonDate
  }
}

export function buildLessonReviewVariables(
  input: LessonReviewMessageInput,
): Record<string, string> {
  return {
    '#{회원명}': input.memberName,
    '#{레슨일자}': formatLessonDateLabel(input.lessonDate),
    '#{훈련유형}': input.trainingLabel,
    '#{리포트ID}': input.reportId,
  }
}

/** 변수를 치환한 메시지 미리보기 */
export function renderLessonReviewPreview(input: LessonReviewMessageInput): string {
  const variables = buildLessonReviewVariables(input)
  let text = LESSON_REVIEW_TEMPLATE_BODY
  for (const [key, value] of Object.entries(variables)) {
    text = text.split(key).join(value)
  }
  return text
}

/** 같은 레슨·같은 회원에 대해 항상 같은 키 → 중복 발송 방지 */
export function buildNotifyIdempotencyKey(reviewMemberId: string): string {
  return `lesson-review:${reviewMemberId}`
}

export type SendMode = 'live' | 'mock'

export type SendModeInput = {
  /** 환경변수 LESSON_REVIEW_LIVE_SEND_ENABLED === 'true' */
  liveFlag: boolean
  /** 환경변수 SOLAPI_KAKAO_LESSON_REVIEW_TEMPLATE_ID (승인된 템플릿) */
  templateId: string | null | undefined
}

export function resolveSendMode(input: SendModeInput): {
  mode: SendMode
  reason: string
} {
  if (!input.liveFlag) {
    return { mode: 'mock', reason: '실제 발송 스위치(LESSON_REVIEW_LIVE_SEND_ENABLED)가 꺼져 있어 모의 발송합니다.' }
  }
  if (!input.templateId?.trim()) {
    return {
      mode: 'mock',
      reason: '승인된 템플릿 ID(SOLAPI_KAKAO_LESSON_REVIEW_TEMPLATE_ID)가 없어 모의 발송합니다.',
    }
  }
  return { mode: 'live', reason: '실제 발송 가능 상태입니다.' }
}

/** 재시도 정책 */
export const NOTIFY_MAX_ATTEMPTS = 5
export const NOTIFY_INLINE_RETRIES = 2
export const NOTIFY_INLINE_BACKOFF_MS = [600, 1800]
/** 'sending' 상태로 이 시간 이상 멈춰 있으면 다시 발송 가능 */
export const NOTIFY_STALE_SENDING_MS = 5 * 60 * 1000

/** 네트워크/일시 오류만 재시도 대상. 설정·번호·템플릿 오류는 즉시 실패 처리 */
export function isTransientSendError(message: string | undefined): boolean {
  if (!message) return false
  return /네트워크|network|timeout|timed out|ECONN|fetch failed|5\d\d|일시/i.test(message)
}

/** 수신 번호 선택: 미성년(19세 미만)은 보호자 번호 우선 */
export function pickRecipientPhone(input: {
  age: number | null | undefined
  phone: string | null | undefined
  parentPhone: string | null | undefined
}): string | null {
  const digits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '')
  const phone = digits(input.phone)
  const parent = digits(input.parentPhone)
  const valid = (value: string) => value.length >= 10 && value.length <= 11
  const minor = input.age != null && input.age < 19
  const ordered = minor ? [parent, phone] : [phone, parent]
  return ordered.find(valid) ?? null
}

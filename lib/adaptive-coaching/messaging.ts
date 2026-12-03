/**
 * 카카오톡 자동 코칭 연동 "준비" 계층.
 *
 * ⚠ 이 파일은 SOLAPI / Fly.io / 네트워크를 전혀 사용하지 않는다.
 *   실제 발송은 LIVE_SENDING_ENABLED 가 false 인 동안 어떤 경로로도 실행되지 않으며,
 *   Mock Provider 가 가상의 결과만 만든다.
 */
import { formatPaceRange } from './format'
import { summarizeWorkout } from './engine'
import type { PersonalWorkout } from './types'

/** 하드 가드: 향후 관리자 승인 + 별도 설정으로만 true 가 될 수 있다. 지금은 항상 false. */
export const LIVE_SENDING_ENABLED = false as boolean

export function assertLiveSendingAllowed(): never {
  throw new Error(
    '실제 발송은 비활성화되어 있습니다. (관리자 승인 및 별도 설정 후에만 활성화할 수 있습니다)',
  )
}

export const MESSAGE_KINDS = [
  'weekly_schedule',
  'daily_workout',
  'result_request',
  'weekly_report',
  'monthly_report',
  'race_dday',
  'race_checklist',
  'race_pace_strategy',
  'post_race_recovery',
  'coach_approved',
] as const
export type MessageKind = (typeof MESSAGE_KINDS)[number]

export const MESSAGE_KIND_LABELS: Record<MessageKind, string> = {
  weekly_schedule: '주간 훈련 스케줄',
  daily_workout: '오늘의 훈련 프로그램',
  result_request: '훈련 결과 등록 요청',
  weekly_report: '주간 러닝 리포트',
  monthly_report: '월간 러닝 리포트',
  race_dday: '대회 D-DAY 안내',
  race_checklist: '대회 준비물',
  race_pace_strategy: '대회 페이스 전략',
  post_race_recovery: '대회 이후 회복 안내',
  coach_approved: '코치 승인 완료 안내',
}

/**
 * 승인된 알림톡 템플릿에 연결할 변수 구조.
 * approvedTemplateId 는 승인 후 관리자가 채운다(지금은 null → 연결 전).
 */
export const KAKAO_TEMPLATE_SPECS: Record<
  MessageKind,
  { templateKey: string; variables: string[]; buttons: string[]; approvedTemplateId: string | null }
> = {
  weekly_schedule: {
    templateKey: 'AC_WEEKLY_SCHEDULE',
    variables: ['#{회원명}', '#{주차}', '#{주간일정}'],
    buttons: ['주간 스케줄 보기'],
    approvedTemplateId: null,
  },
  daily_workout: {
    templateKey: 'AC_DAILY_WORKOUT',
    variables: ['#{회원명}', '#{오늘의훈련}', '#{목표페이스}', '#{반복횟수}', '#{회복시간}', '#{코치코멘트}'],
    buttons: ['훈련 상세보기', '훈련 결과 등록', '컨디션 등록'],
    approvedTemplateId: null,
  },
  result_request: {
    templateKey: 'AC_RESULT_REQUEST',
    variables: ['#{회원명}', '#{훈련명}'],
    buttons: ['훈련 결과 등록'],
    approvedTemplateId: null,
  },
  weekly_report: {
    templateKey: 'AC_WEEKLY_REPORT',
    variables: ['#{회원명}', '#{기간}', '#{총거리}', '#{총시간}', '#{평균페이스}', '#{훈련횟수}'],
    buttons: ['리포트 보기'],
    approvedTemplateId: null,
  },
  monthly_report: {
    templateKey: 'AC_MONTHLY_REPORT',
    variables: ['#{회원명}', '#{기간}', '#{총거리}', '#{총시간}', '#{평균페이스}', '#{훈련횟수}'],
    buttons: ['리포트 보기'],
    approvedTemplateId: null,
  },
  race_dday: {
    templateKey: 'AC_RACE_DDAY',
    variables: ['#{회원명}', '#{대회명}', '#{D-DAY}', '#{대회일}'],
    buttons: ['대회 준비 보기'],
    approvedTemplateId: null,
  },
  race_checklist: {
    templateKey: 'AC_RACE_CHECKLIST',
    variables: ['#{회원명}', '#{대회명}', '#{준비물}'],
    buttons: ['체크리스트 보기'],
    approvedTemplateId: null,
  },
  race_pace_strategy: {
    templateKey: 'AC_RACE_PACE',
    variables: ['#{회원명}', '#{대회명}', '#{목표기록}', '#{레이스페이스}'],
    buttons: ['페이스 전략 보기'],
    approvedTemplateId: null,
  },
  post_race_recovery: {
    templateKey: 'AC_POST_RACE',
    variables: ['#{회원명}', '#{대회명}', '#{회복안내}'],
    buttons: ['회복 프로그램 보기'],
    approvedTemplateId: null,
  },
  coach_approved: {
    templateKey: 'AC_COACH_APPROVED',
    variables: ['#{회원명}', '#{주차}'],
    buttons: ['스케줄 보기'],
    approvedTemplateId: null,
  },
}

export type MessageStatus =
  | 'draft'
  | 'scheduled'
  | 'sent_mock'
  | 'retry_pending'
  | 'failed'
  | 'blocked'

export type OutboundMessage = {
  id: string
  kind: MessageKind
  memberId: string
  memberName: string
  /** ISO 문자열 */
  scheduledAt: string
  /** 같은 키는 한 번만 큐에 들어간다 */
  idempotencyKey: string
  title: string
  body: string
  buttons: string[]
  variables: Record<string, string>
  status: MessageStatus
  attempts: number
  maxAttempts: number
  lastError?: string
  nextRetryAt?: string
  approvedByCoach: boolean
}

export type SendResult =
  | { ok: true; providerMessageId: string }
  | { ok: false; error: string; retryable: boolean }

export interface MessageProvider {
  readonly name: string
  send(message: OutboundMessage): SendResult
}

/** 네트워크 없이 가상의 발송 결과만 만드는 Provider */
export class MockMessageProvider implements MessageProvider {
  readonly name = 'mock'
  private counter = 0
  constructor(private readonly options: { failMemberIds?: Set<string>; permanentFailIds?: Set<string> } = {}) {}

  send(message: OutboundMessage): SendResult {
    if (LIVE_SENDING_ENABLED) assertLiveSendingAllowed()
    if (this.options.permanentFailIds?.has(message.memberId)) {
      return { ok: false, error: '[mock] 수신 불가 번호', retryable: false }
    }
    if (this.options.failMemberIds?.has(message.memberId) && message.attempts < 1) {
      return { ok: false, error: '[mock] 일시적 전송 오류', retryable: true }
    }
    this.counter += 1
    return { ok: true, providerMessageId: `mock-${this.counter}` }
  }
}

export function buildIdempotencyKey(kind: MessageKind, memberId: string, dateKey: string): string {
  return `${kind}:${memberId}:${dateKey}`
}

/** 중복 방지: 같은 idempotencyKey 는 큐에 추가하지 않는다 */
export function enqueueMessage(
  outbox: OutboundMessage[],
  message: OutboundMessage,
): { outbox: OutboundMessage[]; duplicate: boolean } {
  if (outbox.some((m) => m.idempotencyKey === message.idempotencyKey)) {
    return { outbox, duplicate: true }
  }
  return { outbox: [...outbox, message], duplicate: false }
}

const RETRY_BASE_MIN = 5

/**
 * 예약 시각이 지난 '승인된' 메시지를 Mock Provider 로 처리한다.
 * 실패 시 재시도(지수 백오프) → 최대 시도 초과 시 failed.
 */
export function dispatchMock(
  outbox: OutboundMessage[],
  provider: MessageProvider,
  now: Date,
): OutboundMessage[] {
  return outbox.map((m) => {
    const due =
      (m.status === 'scheduled' && new Date(m.scheduledAt) <= now) ||
      (m.status === 'retry_pending' && m.nextRetryAt && new Date(m.nextRetryAt) <= now)
    if (!due) return m
    if (!m.approvedByCoach) {
      return { ...m, status: 'blocked', lastError: '코치 승인 전이라 발송을 보류했습니다.' }
    }
    const result = provider.send(m)
    const attempts = m.attempts + 1
    if (result.ok) {
      return { ...m, attempts, status: 'sent_mock', lastError: undefined, nextRetryAt: undefined }
    }
    if (!result.retryable || attempts >= m.maxAttempts) {
      return { ...m, attempts, status: 'failed', lastError: result.error, nextRetryAt: undefined }
    }
    const next = new Date(now.getTime() + RETRY_BASE_MIN * 2 ** (attempts - 1) * 60000)
    return {
      ...m,
      attempts,
      status: 'retry_pending',
      lastError: result.error,
      nextRetryAt: next.toISOString(),
    }
  })
}

export function buildDailyMessage(input: {
  memberName: string
  workout: PersonalWorkout
}): Pick<OutboundMessage, 'title' | 'body' | 'buttons' | 'variables'> {
  const { memberName, workout } = input
  const title = 'ONE STEP DAILY COACHING'
  const pace = workout.paceRange ? formatPaceRange(workout.paceRange) : '—'
  const reps = workout.reps ? `${workout.reps}회` : '—'
  const recovery = workout.recoverySec ? `${workout.recoverySec}초` : '—'
  const workoutLabel =
    workout.repDistanceM && workout.type === 'INTERVAL'
      ? `${workout.repDistanceM}m INTERVAL`
      : workout.name
  const lines = [
    title,
    '',
    `회원명: ${memberName}`,
    '',
    `오늘의 훈련: ${workoutLabel}`,
    '',
    `목표 페이스: ${pace}`,
    '',
    `반복 횟수: ${reps}`,
    '',
    `회복 시간: ${recovery}`,
    '',
    `코치 코멘트: ${workout.coachComment}`,
  ]
  return {
    title,
    body: lines.join('\n'),
    buttons: [...KAKAO_TEMPLATE_SPECS.daily_workout.buttons],
    variables: {
      '#{회원명}': memberName,
      '#{오늘의훈련}': workoutLabel,
      '#{목표페이스}': pace,
      '#{반복횟수}': reps,
      '#{회복시간}': recovery,
      '#{코치코멘트}': workout.coachComment,
    },
  }
}

export function buildSimpleMessage(input: {
  kind: Exclude<MessageKind, 'daily_workout'>
  memberName: string
  values: Record<string, string>
}): Pick<OutboundMessage, 'title' | 'body' | 'buttons' | 'variables'> {
  const spec = KAKAO_TEMPLATE_SPECS[input.kind]
  const variables: Record<string, string> = { '#{회원명}': input.memberName }
  for (const key of spec.variables) {
    if (key === '#{회원명}') continue
    variables[key] = input.values[key] ?? '—'
  }
  const title = `ONE STEP · ${MESSAGE_KIND_LABELS[input.kind]}`
  const body = [title, '', ...Object.entries(variables).map(([k, v]) => `${k.replace(/[#{}]/g, '')}: ${v}`)].join('\n')
  return { title, body, buttons: [...spec.buttons], variables }
}

export function summarizeForMessage(w: PersonalWorkout): string {
  return `${w.name} · ${summarizeWorkout(w)}`
}

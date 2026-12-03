import {
  buildIdempotencyKey,
  enqueueMessage,
  type MessageKind,
  type OutboundMessage,
} from '@/lib/adaptive-coaching/messaging'

type Built = Pick<OutboundMessage, 'title' | 'body' | 'buttons' | 'variables'>

/** Mock 발송 큐에 메시지 추가 (중복 방지 포함). 실제 발송은 일어나지 않는다. */
export function queueMessage(args: {
  outbox: OutboundMessage[]
  kind: MessageKind
  memberId: string
  memberName: string
  dateKey: string
  scheduledAt: string
  built: Built
  approvedByCoach?: boolean
  status?: OutboundMessage['status']
}): { outbox: OutboundMessage[]; duplicate: boolean } {
  const message: OutboundMessage = {
    id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    kind: args.kind,
    memberId: args.memberId,
    memberName: args.memberName,
    scheduledAt: args.scheduledAt,
    idempotencyKey: buildIdempotencyKey(args.kind, args.memberId, args.dateKey),
    ...args.built,
    status: args.status ?? 'draft',
    attempts: 0,
    maxAttempts: 3,
    approvedByCoach: args.approvedByCoach ?? false,
  }
  return enqueueMessage(args.outbox, message)
}

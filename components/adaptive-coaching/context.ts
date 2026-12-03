import type { Dispatch, SetStateAction } from 'react'
import type { AdminSettings } from '@/lib/adaptive-coaching/config'
import type { MemberOverview } from '@/lib/adaptive-coaching/health'
import type { OutboundMessage } from '@/lib/adaptive-coaching/messaging'
import type { WeeklyTemplate } from '@/lib/adaptive-coaching/schedule'
import type {
  MemberProfile,
  MemberWeeklySchedule,
  TrainingLog,
  WorkoutTemplate,
} from '@/lib/adaptive-coaching/types'

export type ProposalDecision = {
  memberId: string
  status: string
  decision: 'approved' | 'rejected'
  decidedAt: string
  reasons: string[]
}

export type AcCtx = {
  today: string
  /** true 면 실제 회원/DB 연결 모드, false 면 가상 회원 연습 모드 */
  dbMode: boolean
  /** DB 모드에서 서버가 이미 만든 회원을 저장 대기 없이 등록 처리 */
  markMemberSaved: (m: import('@/lib/adaptive-coaching/types').MemberProfile) => void
  settings: AdminSettings
  setSettings: Dispatch<SetStateAction<AdminSettings>>
  members: MemberProfile[]
  setMembers: Dispatch<SetStateAction<MemberProfile[]>>
  templates: WorkoutTemplate[]
  setTemplates: Dispatch<SetStateAction<WorkoutTemplate[]>>
  weeklyTemplate: WeeklyTemplate
  setWeeklyTemplate: Dispatch<SetStateAction<WeeklyTemplate>>
  logs: TrainingLog[]
  setLogs: Dispatch<SetStateAction<TrainingLog[]>>
  /** key = `${memberId}:${weekStart}` */
  schedules: MemberWeeklySchedule[]
  setSchedules: Dispatch<SetStateAction<MemberWeeklySchedule[]>>
  /** 직전 초안(변경 비교용) */
  previousSchedules: MemberWeeklySchedule[]
  setPreviousSchedules: Dispatch<SetStateAction<MemberWeeklySchedule[]>>
  outbox: OutboundMessage[]
  setOutbox: Dispatch<SetStateAction<OutboundMessage[]>>
  decisions: ProposalDecision[]
  setDecisions: Dispatch<SetStateAction<ProposalDecision[]>>
  overviews: MemberOverview[]
}


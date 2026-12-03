import 'server-only'

import {
  isSolapiKakaoChannelReady,
  sendSolapiKakaoBookingNotify,
} from '@/lib/brand-site/solapi-kakao'
import { normalizeKrPhone } from '@/lib/brand-site/solapi-sms'
import { extractMemberNameFromCalendarLabel } from '@/lib/member-utils'
import { createServiceRoleClient } from '@/lib/supabase/admin'

/**
 * 웹앱에서 강사를 이 이름들로 저장하면 해당 강사에게 카톡으로 알린다.
 * 솔라피 포인트 절약을 위해 이교직은 자동 카톡 알림에서 제외했다. (필요하면 여기에 다시 추가)
 */
const NOTIFY_INSTRUCTOR_NAMES = new Set(['장지용'])

export function isKakaoNotifyInstructorName(name: string | null | undefined): boolean {
  return NOTIFY_INSTRUCTOR_NAMES.has(name?.trim() ?? '')
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

function todayKst(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
}

function formatWhen(lessonDate: string, startTime?: string | null, recurring?: boolean) {
  const d = new Date(`${lessonDate}T00:00:00`)
  const date = Number.isNaN(d.getTime())
    ? lessonDate
    : `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAYS[d.getDay()]})`
  const time = startTime ? ` ${startTime.slice(0, 5)}` : ''
  return `${date}${time}${recurring ? ' (반복 일정)' : ''}`
}

/**
 * 수업의 담당 강사가 '장지용'으로 저장됐을 때 장지용에게 카톡을 보낸다.
 * 실패해도 저장에는 영향을 주지 않는다. (호출부에서 after() 안에서 부른다)
 */
export async function notifyLessonAssignedToInstructor(input: {
  instructorId: string | null | undefined
  lessonDate: string | null | undefined
  startTime?: string | null
  memberId?: string | null
  title?: string | null
  /** 저장한 사람(로그인 계정). 장지용 본인이 저장한 경우는 보내지 않는다. */
  actorUserId?: string | null
  recurring?: boolean
}): Promise<void> {
  try {
    if (!input.instructorId || !input.lessonDate) return
    if (!isSolapiKakaoChannelReady()) return

    // 지난 수업 기록을 고치는 경우는 알리지 않는다. (반복 일정은 시작일이 과거여도 알림)
    if (!input.recurring && input.lessonDate < todayKst()) return

    const admin = createServiceRoleClient()
    const { data: instructor } = await admin
      .from('instructors')
      .select('id, name, phone, user_id')
      .eq('id', input.instructorId)
      .maybeSingle()

    if (!instructor || !isKakaoNotifyInstructorName(instructor.name)) return
    if (input.actorUserId && instructor.user_id && instructor.user_id === input.actorUserId) {
      return
    }

    const coachPhone = normalizeKrPhone(instructor.phone ?? '')
    if (coachPhone.length < 10) {
      console.warn(`notifyLessonAssignedToInstructor: ${instructor.name} 강사 연락처가 없습니다.`)
      return
    }

    let name = input.title ? extractMemberNameFromCalendarLabel(input.title) : ''
    let phone = '-'
    if (input.memberId) {
      const { data: member } = await admin
        .from('members')
        .select('name, phone')
        .eq('id', input.memberId)
        .maybeSingle()
      if (member?.name) name = member.name
      if (member?.phone) phone = member.phone
    }

    const result = await sendSolapiKakaoBookingNotify({
      when: formatWhen(input.lessonDate, input.startTime, input.recurring),
      name: name || '-',
      ageLabel: '-',
      phone,
      toPhone: coachPhone,
    })
    if (!result.ok) {
      console.error('notifyLessonAssignedToInstructor kakao:', result.error)
    }
  } catch (error) {
    console.error('notifyLessonAssignedToInstructor:', error)
  }
}

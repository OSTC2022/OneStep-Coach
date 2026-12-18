'use server'

import { requireRole } from '@/lib/actions/auth'
import { fetchExpandedCalendarLessons } from '@/lib/actions/calendar-lessons-range'
import { getKstDateKey, shiftDateKey, toKstDateKey } from '@/lib/date'
import { inferAftercareTone, resolveAftercareSportLabel } from '@/lib/lesson-aftercare/compose'
import type { AftercareTone } from '@/lib/lesson-aftercare/chips'
import { normalizeLessonType } from '@/lib/lesson-types'
import { formatMarathonDayLabel } from '@/lib/running-league/marathon-schedule'
import { createStaffDataClient } from '@/lib/supabase/staff-data-client'

export type AftercareMemberContext = {
  memberId: string
  memberName: string
  sportLabel: string
  age: number | null
  tone: AftercareTone
  lessonId: string | null
  lessonDate: string
  nextLessonLabel: string | null
  raceLabel: string | null
  recentMessages: Array<{ id: string; message: string; createdAt: string }>
  historyReady: boolean
}

export type AftercareMemberOption = {
  id: string
  name: string
  sport: string | null
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function asUuidOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)
    ? trimmed
    : null
}

function isMissingTable(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /could not find the table|does not exist/i.test(error.message ?? '')
  )
}

function formatLessonWhen(dateKey: string, startTime: string | null): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] ?? ''
  const time = startTime?.slice(0, 5)
  return time ? `${month}월 ${day}일(${weekday}) ${time}` : `${month}월 ${day}일(${weekday})`
}

function ageFromBirthDate(birthDate: string | null | undefined, todayKey: string): number | null {
  const birth = toKstDateKey(birthDate)
  if (!birth) return null
  let age = Number(todayKey.slice(0, 4)) - Number(birth.slice(0, 4))
  if (todayKey.slice(5) < birth.slice(5)) age -= 1
  return Number.isFinite(age) ? age : null
}

function sportFromMember(sport: string | null | undefined, lessonType: string | null | undefined) {
  return resolveAftercareSportLabel(sport, lessonType ? normalizeLessonType(lessonType) : null)
}

export async function listAftercareMembers(): Promise<AftercareMemberOption[]> {
  await requireRole(['admin', 'instructor'])
  const supabase = await createStaffDataClient()
  let query = supabase
    .from('members')
    .select('id, name, sport')
    .eq('is_active', true)
    .is('deleted_at', null)
    .order('name', { ascending: true })
    .limit(500)

  let { data, error } = await query
  if (error && /deleted_at/i.test(error.message ?? '')) {
    const retry = await supabase
      .from('members')
      .select('id, name, sport')
      .eq('is_active', true)
      .order('name', { ascending: true })
      .limit(500)
    data = retry.data
    error = retry.error
  }

  if (error) {
    console.error('listAftercareMembers', error)
    return []
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name ?? '').trim() || '회원',
    sport: (row.sport as string | null) ?? null,
  }))
}

export async function getAftercareMemberContext(input: {
  memberId: string
  lessonId?: string | null
  lessonDate?: string | null
  lessonType?: string | null
  startTime?: string | null
}): Promise<{ ok: true; context: AftercareMemberContext } | { ok: false; error: string }> {
  await requireRole(['admin', 'instructor'])
  const memberId = input.memberId.trim()
  if (!memberId) return { ok: false, error: '회원을 선택해 주세요.' }

  const supabase = await createStaffDataClient()
  const { data: member, error: memberError } = await supabase
    .from('members')
    .select('id, name, sport, age, birth_date')
    .eq('id', memberId)
    .maybeSingle()

  if (memberError || !member) {
    return { ok: false, error: '회원 정보를 불러오지 못했습니다.' }
  }

  const today = getKstDateKey()
  const lessonDate = toKstDateKey(input.lessonDate) ?? today
  const memberName = String(member.name ?? '').trim() || '회원'
  const sportLabel = sportFromMember(member.sport as string | null, input.lessonType)
  const parsedAge = Number(member.age)
  const age =
    Number.isFinite(parsedAge) && parsedAge > 0
      ? parsedAge
      : ageFromBirthDate(member.birth_date as string | null, today)
  const currentStart = input.startTime?.slice(0, 5) ?? null

  const rangeStart = lessonDate
  const { lessons: upcomingLessons } = await fetchExpandedCalendarLessons(
    rangeStart,
    shiftDateKey(rangeStart, 90),
    800,
    { forStatusPage: true },
  )

  const nextLesson = upcomingLessons
    .filter((row) => row.member_id === memberId && row.attendance_status !== 'cancelled')
    .sort((a, b) => {
      const dateCmp = String(a.lesson_date).slice(0, 10).localeCompare(String(b.lesson_date).slice(0, 10))
      if (dateCmp !== 0) return dateCmp
      return String(a.start_time ?? '').localeCompare(String(b.start_time ?? ''))
    })
    .find((row) => {
      const dateKey = String(row.lesson_date).slice(0, 10)
      if (input.lessonId && String(row.id) === input.lessonId) return false
      if (dateKey > lessonDate) return true
      if (dateKey < lessonDate) return false
      const start = String(row.start_time ?? '').slice(0, 5)
      if (!currentStart) return Boolean(start)
      return start > currentStart
    })

  let raceLabel: string | null = null
  const signupResult = await supabase
    .from('center_marathon_event_signups')
    .select('event_id, center_marathon_events(title, event_date, is_hidden)')
    .eq('member_id', memberId)
    .limit(20)

  if (!signupResult.error) {
    const races = (signupResult.data ?? [])
      .map((row) => {
        const eventRaw = row.center_marathon_events
        const event = Array.isArray(eventRaw) ? eventRaw[0] : eventRaw
        if (!event || event.is_hidden) return null
        const eventDate = toKstDateKey(String(event.event_date ?? ''))
        if (!eventDate || eventDate < today) return null
        return {
          title: String(event.title ?? '대회').trim() || '대회',
          eventDate,
        }
      })
      .filter((row): row is { title: string; eventDate: string } => Boolean(row))
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate))

    const nextRace = races[0]
    if (nextRace) {
      const day = formatMarathonDayLabel(nextRace.eventDate)
      raceLabel = `${nextRace.title}까지 ${day.day_label} 남았어요.`
      if (day.days_until === 0) {
        raceLabel = `오늘은 ${nextRace.title} 당일입니다.`
      }
    }
  }

  let historyReady = true
  let recentMessages: AftercareMemberContext['recentMessages'] = []
  const history = await supabase
    .from('lesson_aftercare_feedback_logs')
    .select('id, message, created_at')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false })
    .limit(3)

  if (history.error) {
    if (isMissingTable(history.error)) historyReady = false
    else console.error('getAftercareMemberContext history', history.error)
  } else {
    recentMessages = (history.data ?? []).map((row) => ({
      id: String(row.id),
      message: String(row.message ?? ''),
      createdAt: String(row.created_at ?? ''),
    }))
  }

  return {
    ok: true,
    context: {
      memberId,
      memberName,
      sportLabel,
      age,
      tone: inferAftercareTone({
        sport: member.sport as string | null,
        age,
      }),
      lessonId: input.lessonId ?? null,
      lessonDate,
      nextLessonLabel: nextLesson
        ? formatLessonWhen(String(nextLesson.lesson_date).slice(0, 10), nextLesson.start_time)
        : null,
      raceLabel,
      recentMessages,
      historyReady,
    },
  }
}

export async function saveAftercareFeedbackLog(input: {
  memberId: string
  memberName: string
  lessonId?: string | null
  lessonDate?: string | null
  sportLabel?: string | null
  tone: AftercareTone
  message: string
  selections: Record<string, unknown>
}): Promise<{ ok: true } | { ok: false; error: string; missingTable?: boolean }> {
  const user = await requireRole(['admin', 'instructor'])
  const message = input.message.trim()
  if (!message) return { ok: false, error: '저장할 문구가 없습니다.' }

  const supabase = await createStaffDataClient()
  const { error } = await supabase.from('lesson_aftercare_feedback_logs').insert({
    member_id: input.memberId,
    member_name: input.memberName.trim() || '회원',
    lesson_id: asUuidOrNull(input.lessonId),
    lesson_date: toKstDateKey(input.lessonDate) ?? getKstDateKey(),
    sport_label: input.sportLabel?.trim() || null,
    tone: input.tone,
    message,
    selections: input.selections,
    copied_by: user.id,
  })

  if (error) {
    if (isMissingTable(error)) {
      return {
        ok: false,
        missingTable: true,
        error: '이력 테이블이 아직 없습니다. supabase/add-lesson-aftercare-feedback.sql 을 실행해 주세요.',
      }
    }
    console.error('saveAftercareFeedbackLog', error)
    return { ok: false, error: '작성 이력을 저장하지 못했습니다.' }
  }

  return { ok: true }
}

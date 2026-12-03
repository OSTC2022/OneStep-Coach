'use server'

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/actions/auth'
import { getLessonsForRange } from '@/lib/actions/lessons'
import {
  isSolapiKakaoChannelReady,
  sendSolapiKakaoCoachDayNotify,
} from '@/lib/brand-site/solapi-kakao'
import { normalizeKrPhone } from '@/lib/brand-site/solapi-sms'
import {
  getLessonCalendarDisplayLine,
  isLessonCalendarVisible,
} from '@/lib/calendar-utils'
import {
  isLessonIdentifiable,
  mergeCalendarLessonsForRange,
} from '@/lib/calendar-recurrence/expand-lessons'
import type { RecurrenceCapableLesson } from '@/lib/calendar-recurrence/types'
import { buildCoachDayShareUrl } from '@/lib/coach-day-share-url'
import {
  getInstructorCalendarColor,
  resolveLessonDisplayColor,
} from '@/lib/instructor-colors'
import { enrichLessonRecurrenceFields } from '@/lib/lesson-recurrence-legacy'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { LESSON_CALENDAR_SELECT } from '@/lib/supabase-selects'
import type { Lesson } from '@/lib/types'

export type CoachDayShareListItem = {
  id: string
  token: string
  url: string
  instructorId: string
  instructorName: string
  shareDate: string
  shareDates: string[]
  note: string | null
  status: 'open' | 'closed'
  created_at: string
}

export type PublicCoachDayLesson = {
  id: string
  date: string
  time: string
  displayLine: string
  label: string
  color: string
}

export type PublicCoachDayShare = {
  token: string
  instructorName: string
  shareDate: string
  shareDates: string[]
  note: string | null
  status: 'open' | 'closed'
  lessons: PublicCoachDayLesson[]
}

function normalizeDate(value: string): string | null {
  const trimmed = value.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null
  const d = new Date(`${trimmed}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  return trimmed
}

function normalizeDates(values: string[]): string[] {
  return Array.from(
    new Set(values.map(normalizeDate).filter((v): v is string => Boolean(v))),
  ).sort()
}

function resolveShareDates(row: {
  share_date?: string | null
  share_dates?: string[] | null
}): string[] {
  if (Array.isArray(row.share_dates) && row.share_dates.length > 0) {
    return normalizeDates(row.share_dates.map(String))
  }
  if (row.share_date) {
    const one = normalizeDate(String(row.share_date))
    return one ? [one] : []
  }
  return []
}

function makeToken(): string {
  return randomBytes(12).toString('base64url')
}

function isMissingTableError(error: { message?: string; code?: string } | null) {
  if (!error) return false
  const message = error.message?.toLowerCase() ?? ''
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    message.includes('coach_day_shares') ||
    message.includes('could not find the table')
  )
}

function isMissingShareDatesColumn(error: { message?: string; code?: string } | null) {
  if (!error) return false
  const message = error.message?.toLowerCase() ?? ''
  return message.includes('share_dates')
}

const TABLE_HINT =
  '강사 수업 공유 테이블이 없습니다. supabase/coach-day-shares.sql 을 실행해주세요.'

const MULTI_DATE_HINT =
  '복수 날짜 컬럼이 없습니다. supabase/coach-day-shares-v2-multi-dates.sql 을 실행해주세요.'

function formatKoreanDate(value: string): string {
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  return `${d.getMonth() + 1}/${d.getDate()}(${['일', '월', '화', '수', '목', '금', '토'][d.getDay()]})`
}

function lessonLabel(displayLine: string): string {
  return displayLine.replace(/^\d{1,2}:\d{2}\s*/, '').trim() || displayLine
}

function mapToPublicLessons(
  lessons: Lesson[],
  instructorId: string,
  allowedDates: Set<string>,
): PublicCoachDayLesson[] {
  return lessons
    .filter((lesson) => lesson.attendance_status !== 'cancelled')
    .filter((lesson) => lesson.event_type !== 'recurring_master')
    .filter((lesson) => lesson.instructor_id === instructorId)
    .filter((lesson) => allowedDates.has(lesson.lesson_date))
    .map((lesson) => {
      const displayLine = getLessonCalendarDisplayLine(lesson)
      return {
        id: lesson.id,
        date: lesson.lesson_date,
        time: lesson.start_time ? String(lesson.start_time).slice(0, 5) : '--:--',
        displayLine,
        label: lessonLabel(displayLine),
        color: resolveLessonDisplayColor(lesson),
      }
    })
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.time.localeCompare(b.time) ||
        a.label.localeCompare(b.label, 'ko'),
    )
}

async function buildDayLessonsStaff(
  instructorId: string,
  dates: string[],
): Promise<PublicCoachDayLesson[]> {
  if (dates.length === 0) return []
  const dateFrom = dates[0]
  const dateTo = dates[dates.length - 1]
  const lessons = await getLessonsForRange(dateFrom, dateTo)
  return mapToPublicLessons(lessons, instructorId, new Set(dates))
}

async function buildDayLessonsPublic(
  instructorId: string,
  dates: string[],
): Promise<PublicCoachDayLesson[]> {
  if (dates.length === 0) return []
  const dateFrom = dates[0]
  const dateTo = dates[dates.length - 1]
  const supabase = createServiceRoleClient()
  const select = LESSON_CALENDAR_SELECT

  const [storedResult, mastersResult, exceptionsResult] = await Promise.all([
    supabase
      .from('lessons')
      .select(select)
      .gte('lesson_date', dateFrom)
      .lte('lesson_date', dateTo)
      .or('event_type.neq.recurring_master,event_type.is.null')
      .order('lesson_date', { ascending: true })
      .order('start_time', { ascending: true, nullsFirst: false })
      .limit(800),
    supabase
      .from('lessons')
      .select(select)
      .eq('event_type', 'recurring_master')
      .lte('lesson_date', dateTo)
      .limit(200),
    supabase
      .from('lessons')
      .select(select)
      .eq('event_type', 'exception')
      .gte('lesson_date', dateFrom)
      .lte('lesson_date', dateTo)
      .limit(200),
  ])

  if (storedResult.error) {
    console.error('buildDayLessonsPublic stored:', storedResult.error)
    return []
  }

  const merged = mergeCalendarLessonsForRange(
    (storedResult.data ?? []) as RecurrenceCapableLesson[],
    (mastersResult.error ? [] : (mastersResult.data ?? [])) as RecurrenceCapableLesson[],
    (exceptionsResult.error
      ? []
      : (exceptionsResult.data ?? [])) as RecurrenceCapableLesson[],
    dateFrom,
    dateTo,
  )
    .map((lesson) => enrichLessonRecurrenceFields(lesson as Lesson))
    .filter((row) => isLessonIdentifiable(row) && isLessonCalendarVisible(row))

  return mapToPublicLessons(merged, instructorId, new Set(dates))
}

/** 타임별 정리: 같은 시간대는 한 줄로 묶고, 여러 날짜면 날짜별로 구분 */
function summarizeLessons(lessons: PublicCoachDayLesson[]): string {
  const MAX = 700
  const byDate = new Map<string, Map<string, string[]>>()
  for (const l of lessons) {
    const times = byDate.get(l.date) ?? new Map<string, string[]>()
    const names = times.get(l.time) ?? []
    names.push(l.label)
    times.set(l.time, names)
    byDate.set(l.date, times)
  }
  const multiDate = byDate.size > 1
  const blocks: string[] = []
  let len = 0
  let shown = 0
  for (const [date, times] of byDate) {
    const lines: string[] = multiDate ? [`[${formatKoreanDate(date)}]`] : []
    for (const [time, names] of times) {
      lines.push(`${time}  ${names.join(' / ')}`)
      shown += names.length
    }
    const block = lines.join('\n')
    if (len + block.length > MAX) {
      shown -= Array.from(times.values()).reduce((n, a) => n + a.length, 0)
      break
    }
    blocks.push(block)
    len += block.length + 2
  }
  const rest = lessons.length - shown
  const text = blocks.join('\n\n')
  return rest > 0 ? `${text}\n외 ${rest}건` : text
}
export async function createCoachDayShare(input: {
  instructorId: string
  dates: string[]
  note?: string
}): Promise<{ url?: string; token?: string; error?: string }> {
  const user = await requireRole(['admin'])
  const dates = normalizeDates(input.dates ?? [])
  const instructorId = input.instructorId?.trim()
  if (dates.length === 0) return { error: '날짜를 하나 이상 선택해 주세요.' }
  if (dates.length > 31) return { error: '날짜는 최대 31개까지 선택할 수 있습니다.' }
  if (!instructorId) return { error: '강사를 선택해 주세요.' }

  const supabase = await createClient()
  const { data: instructor, error: instructorError } = await supabase
    .from('instructors')
    .select('id, name')
    .eq('id', instructorId)
    .maybeSingle()

  if (instructorError || !instructor) {
    return { error: '강사를 찾을 수 없습니다.' }
  }

  const token = makeToken()
  const payload = {
    token,
    instructor_id: instructor.id,
    share_date: dates[0],
    share_dates: dates,
    created_by: user.id,
    note: input.note?.trim() || null,
    status: 'open',
  }

  let { data: share, error } = await supabase
    .from('coach_day_shares')
    .insert(payload)
    .select('id, token')
    .single()

  if (error && isMissingShareDatesColumn(error)) {
    return { error: MULTI_DATE_HINT }
  }

  if (error || !share) {
    if (isMissingTableError(error)) return { error: TABLE_HINT }
    console.error('createCoachDayShare:', error)
    return { error: '공유 링크 생성에 실패했습니다.' }
  }

  revalidatePath('/dashboard/calendar')
  return { token: share.token, url: buildCoachDayShareUrl(share.token) }
}

export async function listMyCoachDayShares(): Promise<{
  items?: CoachDayShareListItem[]
  error?: string
}> {
  const user = await requireRole(['admin'])
  const supabase = await createClient()

  let { data, error } = await supabase
    .from('coach_day_shares')
    .select(
      'id, token, instructor_id, share_date, share_dates, note, status, created_at, instructor:instructors(id, name)',
    )
    .eq('created_by', user.id)
    .order('created_at', { ascending: false })
    .limit(20)

  if (error && isMissingShareDatesColumn(error)) {
    const retry = await supabase
      .from('coach_day_shares')
      .select(
        'id, token, instructor_id, share_date, note, status, created_at, instructor:instructors(id, name)',
      )
      .eq('created_by', user.id)
      .order('created_at', { ascending: false })
      .limit(20)
    data = retry.data as typeof data
    error = retry.error
  }

  if (error) {
    if (isMissingTableError(error)) return { error: TABLE_HINT }
    console.error('listMyCoachDayShares:', error)
    return { error: '공유 링크 목록을 불러오지 못했습니다.' }
  }

  return {
    items: (data ?? []).map((row) => {
      const instructor = Array.isArray(row.instructor)
        ? row.instructor[0]
        : row.instructor
      const shareDates = resolveShareDates(row)
      return {
        id: row.id,
        token: row.token,
        url: buildCoachDayShareUrl(row.token),
        instructorId: row.instructor_id,
        instructorName: instructor?.name ?? '강사',
        shareDate: shareDates[0] ?? row.share_date,
        shareDates,
        note: row.note,
        status: row.status as 'open' | 'closed',
        created_at: row.created_at,
      }
    }),
  }
}

export async function closeCoachDayShare(
  shareId: string,
): Promise<{ ok?: true; error?: string }> {
  const user = await requireRole(['admin'])
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('coach_day_shares')
    .update({ status: 'closed' })
    .eq('id', shareId)
    .eq('created_by', user.id)
    .select('id')
    .maybeSingle()

  if (error) {
    if (isMissingTableError(error)) return { error: TABLE_HINT }
    return { error: '공유 링크 마감에 실패했습니다.' }
  }
  if (!data) return { error: '공유 링크를 찾을 수 없습니다.' }
  revalidatePath('/dashboard/calendar')
  return { ok: true }
}

export async function reopenCoachDayShare(
  shareId: string,
): Promise<{ ok?: true; error?: string }> {
  const user = await requireRole(['admin'])
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('coach_day_shares')
    .update({ status: 'open' })
    .eq('id', shareId)
    .eq('created_by', user.id)
    .select('id')
    .maybeSingle()

  if (error) {
    if (isMissingTableError(error)) return { error: TABLE_HINT }
    return { error: '공유 링크를 다시 열지 못했습니다.' }
  }
  if (!data) return { error: '공유 링크를 찾을 수 없습니다.' }
  revalidatePath('/dashboard/calendar')
  return { ok: true }
}

export async function getPublicCoachDayShare(
  token: string,
): Promise<PublicCoachDayShare | null> {
  const trimmed = token?.trim()
  if (!trimmed) return null

  const admin = createServiceRoleClient()
  let { data: share, error } = await admin
    .from('coach_day_shares')
    .select(
      'token, share_date, share_dates, note, status, instructor_id, instructor:instructors(id, name, calendar_color)',
    )
    .eq('token', trimmed)
    .maybeSingle()

  if (error && isMissingShareDatesColumn(error)) {
    const retry = await admin
      .from('coach_day_shares')
      .select(
        'token, share_date, note, status, instructor_id, instructor:instructors(id, name, calendar_color)',
      )
      .eq('token', trimmed)
      .maybeSingle()
    share = retry.data as typeof share
    error = retry.error
  }

  if (error || !share) {
    if (error && !isMissingTableError(error)) {
      console.error('getPublicCoachDayShare:', error)
    }
    return null
  }

  const instructor = Array.isArray(share.instructor)
    ? share.instructor[0]
    : share.instructor

  const shareDates = resolveShareDates(share)
  const lessons = await buildDayLessonsPublic(share.instructor_id, shareDates)
  const color = getInstructorCalendarColor(
    instructor
      ? {
          id: instructor.id,
          name: instructor.name,
          calendar_color: instructor.calendar_color ?? null,
        }
      : null,
  )

  return {
    token: share.token,
    instructorName: instructor?.name ?? '강사',
    shareDate: shareDates[0] ?? share.share_date,
    shareDates,
    note: share.note,
    status: share.status as 'open' | 'closed',
    lessons: lessons.map((item) => ({ ...item, color })),
  }
}

export async function sendCoachDayKakao(input: {
  instructorId: string
  dates: string[]
  shareUrl?: string
}): Promise<{ ok?: true; error?: string; sentSummary?: string }> {
  await requireRole(['admin'])

  if (!isSolapiKakaoChannelReady()) {
    return {
      error:
        '카카오톡 설정이 없습니다. SOLAPI_KAKAO_PF_ID · 템플릿을 확인해 주세요.',
    }
  }

  const dates = normalizeDates(input.dates ?? [])
  const instructorId = input.instructorId?.trim()
  if (dates.length === 0) return { error: '날짜를 하나 이상 선택해 주세요.' }
  if (!instructorId) return { error: '강사를 선택해 주세요.' }

  const supabase = await createClient()
  const { data: instructor, error: instructorError } = await supabase
    .from('instructors')
    .select('id, name, phone')
    .eq('id', instructorId)
    .maybeSingle()

  if (instructorError || !instructor) {
    return { error: '강사를 찾을 수 없습니다.' }
  }

  const phone = normalizeKrPhone(instructor.phone ?? '')
  if (phone.length < 10) {
    return {
      error: `${instructor.name} 강사 연락처가 없습니다. 강사 정보에 휴대폰을 등록해 주세요.`,
    }
  }

  const lessons = await buildDayLessonsStaff(instructorId, dates)
  if (lessons.length === 0) {
    return { error: '선택한 날짜에 보낼 수업이 없습니다.' }
  }

  const summary = summarizeLessons(lessons)
  const dateLabel =
    dates.length === 1
      ? formatKoreanDate(dates[0])
      : `${formatKoreanDate(dates[0])} 외 ${dates.length - 1}일`

  const result = await sendSolapiKakaoCoachDayNotify({
    toPhone: phone,
    dateLabel,
    instructorName: instructor.name,
    lessonSummary: summary,
    lessonCount: lessons.length,
    shareUrl: input.shareUrl,
  })

  if (!result.ok) {
    return { error: result.error }
  }

  return { ok: true, sentSummary: summary }
}

export async function previewCoachDayLessons(input: {
  instructorId: string
  dates: string[]
}): Promise<{ count?: number; labels?: string[]; error?: string }> {
  await requireRole(['admin'])
  const dates = normalizeDates(input.dates ?? [])
  const instructorId = input.instructorId?.trim()
  if (dates.length === 0 || !instructorId) {
    return { error: '강사와 날짜를 선택해 주세요.' }
  }
  try {
    const lessons = await buildDayLessonsStaff(instructorId, dates)
    return {
      count: lessons.length,
      labels: lessons.map(
        (l) => `${formatKoreanDate(l.date)} ${l.time} ${l.label}`,
      ),
    }
  } catch (error) {
    console.error('previewCoachDayLessons:', error)
    return { error: '수업 목록을 불러오지 못했습니다.' }
  }
}

export type CoachDayAllPreviewItem = {
  instructorId: string
  instructorName: string
  count: number
  hasPhone: boolean
}

async function loadLessonsByInstructor(dates: string[]) {
  const [instructorsResult, lessons] = await Promise.all([
    createServiceRoleClient()
      .from('instructors')
      .select('id, name, phone')
      .order('name', { ascending: true }),
    getLessonsForRange(dates[0], dates[dates.length - 1]),
  ])
  const instructors = (instructorsResult.data ?? []) as Array<{
    id: string
    name: string
    phone: string | null
  }>
  const dateSet = new Set(dates)
  return instructors
    .map((instructor) => ({
      instructor,
      lessons: mapToPublicLessons(lessons, instructor.id, dateSet),
    }))
    .filter((row) => row.lessons.length > 0)
}

/** 선택한 날짜에 수업이 있는 강사별 건수 (전체 발송 미리보기) */
export async function previewCoachDayAll(input: {
  dates: string[]
}): Promise<{ items?: CoachDayAllPreviewItem[]; error?: string }> {
  await requireRole(['admin'])
  const dates = normalizeDates(input.dates ?? [])
  if (dates.length === 0) return { error: '날짜를 선택해 주세요.' }
  try {
    const rows = await loadLessonsByInstructor(dates)
    return {
      items: rows.map(({ instructor, lessons }) => ({
        instructorId: instructor.id,
        instructorName: instructor.name,
        count: lessons.length,
        hasPhone: normalizeKrPhone(instructor.phone ?? '').length >= 10,
      })),
    }
  } catch (error) {
    console.error('previewCoachDayAll:', error)
    return { error: '수업 목록을 불러오지 못했습니다.' }
  }
}

/**
 * 선택한 날짜의 수업을 강사별로 정리해, 수업이 있는 강사 모두에게
 * 카톡 1통씩(그날 수업 전체 요약) 한 번에 보낸다.
 */
export async function sendCoachDayKakaoAll(input: {
  dates: string[]
}): Promise<{
  sent?: string[]
  skipped?: string[]
  failed?: string[]
  error?: string
}> {
  await requireRole(['admin'])

  if (!isSolapiKakaoChannelReady()) {
    return {
      error:
        '카카오톡 설정이 없습니다. SOLAPI_KAKAO_PF_ID · 템플릿을 확인해 주세요.',
    }
  }

  const dates = normalizeDates(input.dates ?? [])
  if (dates.length === 0) return { error: '날짜를 하나 이상 선택해 주세요.' }
  if (dates.length > 31) return { error: '날짜는 최대 31개까지 선택할 수 있습니다.' }

  const rows = await loadLessonsByInstructor(dates)
  if (rows.length === 0) return { error: '선택한 날짜에 보낼 수업이 없습니다.' }

  const dateLabel =
    dates.length === 1
      ? formatKoreanDate(dates[0])
      : `${formatKoreanDate(dates[0])} 외 ${dates.length - 1}일`

  const sent: string[] = []
  const skipped: string[] = []
  const failed: string[] = []

  for (const { instructor, lessons } of rows) {
    const phone = normalizeKrPhone(instructor.phone ?? '')
    if (phone.length < 10) {
      skipped.push(`${instructor.name}(연락처 없음)`)
      continue
    }
    const result = await sendSolapiKakaoCoachDayNotify({
      toPhone: phone,
      dateLabel,
      instructorName: instructor.name,
      lessonSummary: summarizeLessons(lessons),
      lessonCount: lessons.length,
    })
    if (result.ok) sent.push(`${instructor.name} ${lessons.length}건`)
    else failed.push(`${instructor.name}: ${result.error}`)
  }

  return { sent, skipped, failed }
}

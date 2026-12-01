import { getLessonsForRange } from '@/lib/actions/lessons'
import { getInstructorForCurrentUser, getInstructors } from '@/lib/actions/instructors'
import { listMembersForCalendarPicker } from '@/lib/actions/members'
import { getRangeForView } from '@/lib/calendar-utils'
import { CalendarView } from './calendar-view'

type CalendarMemberOption = {
  id: string
  name: string
  sport?: string | null
  age?: number | null
  birth_date?: string | null
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('calendar-page-timeout')), ms)
      }),
    ])
  } catch {
    return fallback
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function mergeCalendarMemberOptions(
  pickerMembers: CalendarMemberOption[],
  lessons: Awaited<ReturnType<typeof getLessonsForRange>>,
): CalendarMemberOption[] {
  const map = new Map(pickerMembers.map((member) => [member.id, member]))
  for (const lesson of lessons) {
    if (!lesson.member || map.has(lesson.member.id)) continue
    map.set(lesson.member.id, {
      id: lesson.member.id,
      name: lesson.member.name,
      sport: lesson.member.sport,
      age: lesson.member.age,
      birth_date: lesson.member.birth_date,
    })
  }
  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'ko'),
  )
}

export default async function CalendarPage() {
  const now = new Date()
  // 월 그리드(이전달·다음달 날짜 포함) 전체 범위 — 31일 다음칸 1·2일 목록이 비지 않게
  const { dateFrom, dateTo } = getRangeForView(now, 'month')

  if (process.env.NODE_ENV === 'development') {
    console.log('[calendar] fetch start', {
      dateFrom,
      dateTo,
      coachId: 'all',
      source: 'server-page',
      view: 'month',
    })
  }

  // soft nav가 DB 대기로 무한 스켈레톤에 갇히지 않도록 타임아웃 + 클라이언트 재조회에 맡김
  const [lessons, instructors, currentInstructor, pickerMembers] =
    await Promise.all([
      withTimeout(getLessonsForRange(dateFrom, dateTo), 7000, []),
      withTimeout(
        getInstructors({ isActive: true, calendar: true, limit: 80 }),
        4000,
        [],
      ),
      withTimeout(getInstructorForCurrentUser(), 3000, null),
      withTimeout(listMembersForCalendarPicker(200), 4000, []),
    ])

  if (process.env.NODE_ENV === 'development') {
    console.log('[calendar] fetch success', lessons.length)
    console.log('[calendar] fetch end')
  }

  const members = mergeCalendarMemberOptions(pickerMembers, lessons)

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col">
      <CalendarView
        initialLessons={lessons}
        instructors={instructors}
        members={members}
        defaultInstructorId={currentInstructor?.id ?? null}
      />
    </div>
  )
}

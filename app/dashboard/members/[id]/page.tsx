import {
  canAddBodyRecordFor,
  canEditMemberBasicInfoFor,
  requireMemberViewer,
} from '@/lib/auth/member-access'
import { canSavePhysicalBaseline, canViewPhysicalEditButton } from '@/lib/roles'
import { getMember } from '@/lib/actions/members'
import { getCenterSettings } from '@/lib/actions/center-settings'
import { toVisibleSnsAccount } from '@/lib/sns-account'
import { getMemberBodyRecords } from '@/lib/actions/member-body-records'
import { getMemberAccountEmail, getMemberLinkedProfileRole } from '@/lib/actions/member-account'
import { getDeletedSessionPackagesCount, getSessionPackages } from '@/lib/actions/sessions'
import { getSessionTransactionsForMember } from '@/lib/actions/lesson-sessions'
import {
  buildLessonSessionNumberMap,
  filterLessonsForRecentRecords,
  getTodayDateKey,
} from '@/lib/lesson-record-utils'
import { getMemberRunningLeagueHomeForStaff } from '@/lib/actions/running-league'
import { getInstructors } from '@/lib/actions/instructors'
import { createStaffDataClient } from '@/lib/supabase/staff-data-client'
import { notFound } from 'next/navigation'
import { MemberDetail } from './member-detail'

export const dynamic = 'force-dynamic'

const MEMBER_LESSON_FETCH_LIMIT = 500

export default async function MemberDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { canManage, canRegisterSessionPackages, role } = await requireMemberViewer()
  const { id } = await params
  const linkedProfileRole = await getMemberLinkedProfileRole(id)
  const [member, packagesResult, trashCount, accountEmailInfo, canEditBasicInfo, centerSettings, canAddBodyRecord, runningLeagueHome, instructorsResult, sessionTransactions] =
    await Promise.all([
    getMember(id),
    getSessionPackages({ memberId: id, withCount: false, skipMemberJoin: true }),
    getDeletedSessionPackagesCount(id),
    getMemberAccountEmail(id),
    canEditMemberBasicInfoFor(id),
    getCenterSettings(),
    canAddBodyRecordFor(id),
    linkedProfileRole === 'adult_member'
      ? getMemberRunningLeagueHomeForStaff(id)
      : Promise.resolve(null),
    getInstructors({ isActive: true }),
    getSessionTransactionsForMember(id, 20),
  ])
  const sessionPackages = packagesResult.data
  const instructors = instructorsResult

  if (!member) {
    notFound()
  }

  const supabase = await createStaffDataClient()
  const todayKey = getTodayDateKey()

  const lessonSelect = `
    id,
    lesson_date,
    start_time,
    end_time,
    lesson_type,
    attendance_status,
    session_deducted,
    lesson_no,
    instructor_id,
    session_package_id,
    content,
    special_note,
    created_at,
    instructor:instructors(id, name),
    lesson_sessions(checked_in_at)
  `

  const lessonFallbackSelect = `id, lesson_date, start_time, end_time, lesson_type, attendance_status, session_deducted, lesson_no, content, special_note, created_at, instructor:instructors(id, name)`

  // 수업 목록·회차 번호·신체 기록을 한 라운드로 병렬 조회 (순차 3라운드 → 1라운드)
  const [lessonQuery, numberingQuery, bodyRecordsResult] = await Promise.all([
    supabase
      .from('lessons')
      .select(lessonSelect)
      .eq('member_id', id)
      .or(`lesson_date.lte.${todayKey},session_deducted.eq.true`)
      .order('lesson_date', { ascending: false })
      .order('start_time', { ascending: false })
      .limit(MEMBER_LESSON_FETCH_LIMIT),
    supabase
      .from('lessons')
      .select(
        'id, lesson_date, start_time, created_at, lesson_no, session_deducted, attendance_status',
      )
      .eq('member_id', id)
      .order('lesson_date', { ascending: true })
      .order('start_time', { ascending: true }),
    getMemberBodyRecords(member.id, {
      weight_kg: member.weight_kg,
      height_cm: member.height_cm,
      registered_at: member.registered_at,
      body_baseline_recorded_at: member.body_baseline_recorded_at,
    }),
  ])

  let lessonRows = lessonQuery.data

  if (lessonQuery.error) {
    console.error('Error fetching member lessons:', lessonQuery.error.message)
    const fallback = await supabase
      .from('lessons')
      .select(lessonFallbackSelect)
      .eq('member_id', id)
      .or(`lesson_date.lte.${todayKey},session_deducted.eq.true`)
      .order('lesson_date', { ascending: false })
      .order('start_time', { ascending: false })
      .limit(MEMBER_LESSON_FETCH_LIMIT)
    if (!fallback.error) {
      lessonRows = fallback.data
    }
  }

  const numberingLessons = numberingQuery.data
  const lessons = filterLessonsForRecentRecords(lessonRows ?? [])
  const sessionNumberByLessonId = buildLessonSessionNumberMap(numberingLessons ?? [], {
    packageOnly: true,
  })

  const { records: bodyRecords, tableReady: bodyTableReady } = bodyRecordsResult

  const instructor = member.primary_instructor
  const instructorAccount = instructor
    ? toVisibleSnsAccount(instructor.name, {
        kakaoId: instructor.kakao_id,
        instagramId: instructor.instagram_id,
        blogUrl: instructor.blog_url,
      })
    : null
  const centerAccount = toVisibleSnsAccount(centerSettings.name, {
    kakaoId: centerSettings.kakao_id,
    instagramId: centerSettings.instagram_id,
    blogUrl: centerSettings.blog_url,
  })

  return (
    <div className="space-y-6 pt-12 lg:pt-0">
      <MemberDetail
        member={member}
        sessionPackages={sessionPackages}
        sessionTransactions={sessionTransactions}
        lessons={lessons}
        sessionNumberByLessonId={Object.fromEntries(sessionNumberByLessonId)}
        initialTrashCount={trashCount}
        accountEmail={accountEmailInfo.email}
        accountEmailSource={accountEmailInfo.source}
        bodyRecords={bodyRecords}
        bodyTableReady={bodyTableReady}
        canManage={canManage}
        canRegisterSessionPackages={canRegisterSessionPackages}
        canEditBasicInfo={canEditBasicInfo}
        canShowPhysicalEditButton={canViewPhysicalEditButton(role)}
        canSavePhysicalInitial={canSavePhysicalBaseline(role)}
        canAddBodyRecord={canAddBodyRecord}
        instructorAccount={instructorAccount}
        centerAccount={centerAccount}
        linkedProfileRole={linkedProfileRole}
        runningLeagueHome={runningLeagueHome}
        instructors={instructors}
      />
    </div>
  )
}

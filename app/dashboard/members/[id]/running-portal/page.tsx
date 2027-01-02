import { notFound, redirect } from 'next/navigation'
import { getMemberPortalDataForStaff } from '@/lib/actions/member-portal'
import { getCenterRunningTrainingScheduleForMember } from '@/lib/actions/center-running-training-schedule'
import { getCenterMarathonScheduleForMember } from '@/lib/actions/center-marathon-schedule'
import { getMemberRunningLeagueHomeForStaff } from '@/lib/actions/running-league'
import { getAdultRunningPortalDisplaySettings } from '@/lib/actions/adult-running-portal-settings'
import { getMemberLinkedProfileRole } from '@/lib/actions/member-account'
import { requireMemberViewer } from '@/lib/auth/member-access'
import { isAdultGeneralSport } from '@/lib/adult-member-programs'
import { MemberRunningPortalAdminBanner } from '@/components/dashboard/member-running-portal-admin-banner'
import { MemberMyPage } from '@/app/dashboard/my/member-my-page'
import { parseRunningPortalTab } from '@/lib/running-portal-tabs'
import { loadVdotDetailData } from '@/lib/vdot-detail-data'
import { getKstDateKey } from '@/lib/date'
import { buildMemberWeeklyTrainingPreview } from '@/lib/running-portal-training-preview'
import { SHOW_WEEKLY_TRAINING_PREVIEW } from '@/lib/running-portal-feature-flags'

export const dynamic = 'force-dynamic'

export default async function MemberRunningPortalPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<{ tab?: string | string[] }>
}) {
  const viewer = await requireMemberViewer()
  const { id } = await params
  const sp = searchParams ? await searchParams : {}
  const tabParam = Array.isArray(sp.tab) ? sp.tab[0] : sp.tab
  // 「트레이닝 랩」 탭(옛 VDOT 포함)을 열 때만 그 회원의 가민 기록·VDOT 데이터를 불러온다
  const wantsTrainingLab = parseRunningPortalTab(tabParam) === 'training-lab'

  const linkedRole = await getMemberLinkedProfileRole(id)
  if (linkedRole !== 'adult_member') notFound()

  const [data, runningLeagueHome, centerTrainingSchedule, marathonSchedule, portalDisplay] =
    await Promise.all([
      getMemberPortalDataForStaff(id),
      getMemberRunningLeagueHomeForStaff(id),
      getCenterRunningTrainingScheduleForMember('adult_running'),
      getCenterMarathonScheduleForMember(),
      getAdultRunningPortalDisplaySettings(),
    ])

  if (!data) notFound()

  if (isAdultGeneralSport(data.member.sport)) {
    redirect(`/dashboard/members/${id}/weight-portal`)
  }

  const trainingLab = wantsTrainingLab
    ? await loadVdotDetailData(data.member).catch((error) => {
        console.error('MemberRunningPortalPreviewPage.trainingLab', error)
        return null
      })
    : null

  const weeklyTrainingPreview = SHOW_WEEKLY_TRAINING_PREVIEW
    ? buildMemberWeeklyTrainingPreview({
        member: data.member,
        pbRecords: runningLeagueHome?.pbRecords ?? [],
        todayKst: getKstDateKey(),
      })
    : null

  const canPin =
    viewer.role === 'admin' || viewer.role === 'instructor'

  return (
    <div className="space-y-4">
      <MemberRunningPortalAdminBanner
        memberId={id}
        memberName={data.member.name}
        current="home"
      />
      <MemberMyPage
        data={data}
        role="adult_member"
        runningLeagueHome={runningLeagueHome}
        centerTrainingSchedule={centerTrainingSchedule}
        marathonSchedule={marathonSchedule}
        portalDisplay={portalDisplay}
        adminPreview
        runningLeagueHref={`/dashboard/members/${id}/running-portal/league`}
        canStaffManageAttendance={canPin}
        canPinMarathonEvents={canPin}
        canExtendMonthlyPlan={viewer.role === 'admin'}
        canManageTeamBattle={viewer.role === 'admin'}
        trainingLab={trainingLab}
        weeklyTrainingPreview={weeklyTrainingPreview}
        surface="portal"
      />
    </div>
  )
}

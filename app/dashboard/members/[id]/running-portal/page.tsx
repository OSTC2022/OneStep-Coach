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

export const dynamic = 'force-dynamic'

export default async function MemberRunningPortalPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const viewer = await requireMemberViewer()
  const { id } = await params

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
        surface="portal"
      />
    </div>
  )
}

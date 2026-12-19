import { redirect } from 'next/navigation'
import { getMemberPortalData } from '@/lib/actions/member-portal'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getAdultRunningPortalDisplaySettings } from '@/lib/actions/adult-running-portal-settings'
import { getCenterRunningTrainingScheduleForMember } from '@/lib/actions/center-running-training-schedule'
import { getCenterMarathonScheduleForMember } from '@/lib/actions/center-marathon-schedule'
import { getMemberRunningLeagueHome } from '@/lib/actions/running-league'
import {
  getRunningPortalMemberForCurrentUser,
} from '@/lib/actions/staff-running-portal-member'
import { requireDashboardProfile } from '@/lib/auth/dashboard-user'
import { loadMemberPortalData } from '@/lib/member-portal-data'
import { canManageAdultRunningPortal } from '@/lib/running-league/portal-manage-access'
import { isAdultGeneralSport, isAdultRunningSport } from '@/lib/adult-member-programs'
import { isYouthAthleticsClassSport } from '@/lib/youth-athletics-class'
import { isMemberPortalRole } from '@/lib/member-portal-routes'
import { MemberMyPage } from '@/app/dashboard/my/member-my-page'
import { WatchConnectSection } from '@/components/dashboard/watch-connect-section'

export default async function StaffRunningPortalPage() {
  const profile = await requireDashboardProfile()

  if (isMemberPortalRole(profile.role)) {
    const linked = await getMemberForCurrentUser()
    if (profile.role === 'adult_member' && isAdultGeneralSport(linked?.sport)) {
      redirect('/dashboard/my/weight-portal')
    }
    if (isYouthAthleticsClassSport(linked?.sport)) {
      redirect('/dashboard/my')
    }
    const adultRunning =
      profile.role === 'adult_member' || isAdultRunningSport(linked?.sport)
    if (!adultRunning) redirect('/dashboard/my')

    const portalData = await getMemberPortalData()
    if (!portalData) redirect('/dashboard/my')

    const [runningLeagueHome, centerTrainingSchedule, marathonSchedule, portalDisplay] =
      await Promise.all([
        getMemberRunningLeagueHome(),
        getCenterRunningTrainingScheduleForMember('adult_running').catch((error) => {
          console.error('MemberRunningPortalPage.schedule', error)
          return null
        }),
        getCenterMarathonScheduleForMember().catch((error) => {
          console.error('MemberRunningPortalPage.marathon', error)
          return null
        }),
        getAdultRunningPortalDisplaySettings().catch((error) => {
          console.error('MemberRunningPortalPage.display', error)
          return null
        }),
      ])

    return (
      <div className="p-4 md:p-6">
        <MemberMyPage
          data={portalData}
          role={profile.role}
          runningLeagueHome={runningLeagueHome}
          centerTrainingSchedule={centerTrainingSchedule}
          marathonSchedule={marathonSchedule}
          portalDisplay={portalDisplay}
          runningLeagueHref="/dashboard/my/running-league"
          garminConnectSlot={<WatchConnectSection />}
          surface="portal"
        />
      </div>
    )
  }

  if (profile.role !== 'admin' && profile.role !== 'instructor') {
    redirect('/dashboard')
  }

  const member = await getRunningPortalMemberForCurrentUser().catch((error) => {
    console.error('StaffRunningPortalPage.member', error)
    return null
  })
  if (!member) {
    return (
      <div className="mx-auto max-w-lg space-y-2 px-4 py-10">
        <h1 className="text-xl font-bold">러닝 포털을 열지 못했습니다</h1>
        <p className="text-sm text-muted-foreground">
          연결된 회원 프로필이 없습니다. 잠시 후 다시 열어 주세요.
        </p>
      </div>
    )
  }

  const [data, runningLeagueHome, centerTrainingSchedule, marathonSchedule, portalDisplay] =
    await Promise.all([
      loadMemberPortalData(member).catch((error) => {
        console.error('StaffRunningPortalPage.portalData', error)
        return null
      }),
      getMemberRunningLeagueHome(member.id),
      getCenterRunningTrainingScheduleForMember('adult_running').catch((error) => {
        console.error('StaffRunningPortalPage.schedule', error)
        return null
      }),
      getCenterMarathonScheduleForMember().catch((error) => {
        console.error('StaffRunningPortalPage.marathon', error)
        return null
      }),
      getAdultRunningPortalDisplaySettings().catch((error) => {
        console.error('StaffRunningPortalPage.display', error)
        return null
      }),
    ])

  if (!data) {
    return (
      <div className="mx-auto max-w-lg space-y-2 px-4 py-10">
        <h1 className="text-xl font-bold">러닝 포털을 열지 못했습니다</h1>
        <p className="text-sm text-muted-foreground">
          회원 정보를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.
        </p>
      </div>
    )
  }

  return (
    <MemberMyPage
      data={data}
      role="adult_member"
      runningLeagueHome={runningLeagueHome}
      centerTrainingSchedule={centerTrainingSchedule}
      marathonSchedule={marathonSchedule}
      portalDisplay={portalDisplay}
      runningLeagueHref="/dashboard/running-portal/league"
      showRunningPortal
      canManageRunningPortal={canManageAdultRunningPortal(profile)}
      canStaffManageAttendance
      showMarathonManageLink={profile.role === 'admin'}
      canPinMarathonEvents={profile.role === 'admin' || profile.role === 'instructor'}
      canManageTeamBattle={profile.role === 'admin'}
      garminConnectSlot={<WatchConnectSection />}
      surface="portal"
    />
  )
}

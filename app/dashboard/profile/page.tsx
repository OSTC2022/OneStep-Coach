import { redirect } from 'next/navigation'
import { requireDashboardProfile } from '@/lib/auth/dashboard-user'
import { ProfileEditPage } from '@/components/dashboard/profile-edit-page'
import { PortalHeaderWatchConnect } from '@/components/dashboard/portal-header-watch-connect'

export default async function DashboardProfilePage() {
  const profile = await requireDashboardProfile()
  if (
    profile.role === 'member' ||
    profile.role === 'guardian' ||
    profile.role === 'adult_member'
  ) {
    redirect('/dashboard/my/profile')
  }

  return (
    <div className="space-y-6 pt-12 lg:pt-0">
      <ProfileEditPage
        user={profile}
        backHref="/dashboard"
        backLabel="대시보드"
        garminConnectSlot={
          <div className="flex justify-end">
            <PortalHeaderWatchConnect />
          </div>
        }
      />
    </div>
  )
}

import { redirect } from 'next/navigation'
import { requireDashboardProfile } from '@/lib/auth/dashboard-user'
import { listPublicApplications } from '@/lib/actions/public-applications'
import { PublicApplicationsAdmin } from '@/components/dashboard/public-applications-admin'

export default async function ApplicationsAdminPage() {
  const profile = await requireDashboardProfile()
  if (profile.role !== 'admin') redirect('/dashboard')

  const { rows, tableReady, newCount } = await listPublicApplications()

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">신청/상담 관리</h1>
        <p className="text-sm text-muted-foreground">
          공개 신청 페이지로 들어온 수강·체험·상담 요청입니다.
          {newCount > 0 ? ` 신규 ${newCount}건.` : ''}
        </p>
      </div>
      <PublicApplicationsAdmin initialRows={rows} tableReady={tableReady} />
    </div>
  )
}

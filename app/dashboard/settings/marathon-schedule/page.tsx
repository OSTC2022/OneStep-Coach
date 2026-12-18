import { redirect } from 'next/navigation'
import { requireDashboardProfile } from '@/lib/auth/dashboard-user'
import { CenterMarathonSchedulePanel } from '@/components/settings/marathon-schedule/center-marathon-schedule-panel'

export default async function MarathonScheduleSettingsPage() {
  const user = await requireDashboardProfile()
  if (user.role !== 'admin') redirect('/unauthorized')

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-muted-foreground">
        마라톤·대회 일정은 매일 자동으로 갱신됩니다. 직접 등록·수정한 대회는 동기화에서 유지되며,
        저장하면 성인 회원 마이페이지와 내 러닝 포털에
        <strong> D-Day 표기</strong>·공식 신청 링크·참여 버튼이 표시됩니다. 처음 사용 전 Supabase에서{' '}
        <code className="rounded bg-muted px-1 py-0.5 text-xs">supabase/add-marathon-auto-sync.sql</code>
        을 실행하고, Vercel에 <code className="rounded bg-muted px-1 py-0.5 text-xs">CRON_SECRET</code>을
        설정해주세요.
      </p>
      <CenterMarathonSchedulePanel />
    </div>
  )
}

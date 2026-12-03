import { requireRole } from '@/lib/actions/auth'
import {
  getLessonReviewDashboard,
  getLessonReviewSettingsInfo,
  listManualMemberLevels,
} from '@/lib/actions/lesson-review'
import { LessonReviewsView } from '@/components/lesson-review/lesson-reviews-view'

export const dynamic = 'force-dynamic'

export default async function LessonReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>
}) {
  await requireRole(['admin'])
  const params = await searchParams
  const parsed = Number(params.days)
  const days = [7, 30, 90].includes(parsed) ? parsed : 30

  const [dashboard, settings, manualLevels] = await Promise.all([
    getLessonReviewDashboard(days),
    getLessonReviewSettingsInfo(),
    listManualMemberLevels(),
  ])

  return (
    <div className="space-y-4 pt-12 lg:pt-0">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">LESSON REVIEW</p>
        <h1 className="text-xl font-bold lg:text-2xl">레슨 리포트</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          레슨 종료 후 복습·자율 훈련 안내 발송 현황과 회원 반응을 확인합니다.
        </p>
      </div>
      <LessonReviewsView dashboard={dashboard} settings={settings} manualLevels={manualLevels} days={days} />
    </div>
  )
}

import Link from 'next/link'
import { getMyLessonReport } from '@/lib/actions/lesson-review-member'
import { LessonReportDetailView } from '@/components/lesson-review/lesson-report-detail'

export const dynamic = 'force-dynamic'

export default async function MyLessonReportPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const result = await getMyLessonReport(id)

  if (!result.ok) {
    return (
      <div className="mx-auto max-w-xl space-y-3 rounded-2xl border border-border bg-card/60 p-6 text-center">
        <p className="text-base font-semibold">리포트를 열 수 없습니다</p>
        <p className="text-sm text-muted-foreground">
          {result.notReady
            ? '레슨 리포트 기능을 준비 중입니다.'
            : '본인의 레슨 리포트만 열람할 수 있습니다. 다른 계정으로 로그인했다면 해당 계정으로 다시 로그인해 주세요.'}
        </p>
        <Link href="/dashboard/my/lessons" className="inline-block text-sm text-primary underline-offset-4 hover:underline">
          나의 레슨 기록으로 이동
        </Link>
      </div>
    )
  }

  return <LessonReportDetailView detail={result.detail} />
}

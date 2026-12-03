import Link from 'next/link'
import { BookOpenCheck, ChevronRight } from 'lucide-react'
import { getMyLessonReportBadge } from '@/lib/actions/lesson-review-member'
import { MyLessonsBannerGate } from './my-lessons-banner-gate'

/**
 * 회원 포털 상단 바로가기 — 레슨 리포트가 있는 회원에게만 표시.
 * (테이블이 없거나 리포트가 없으면 아무것도 렌더링하지 않아 기존 화면에 영향 없음)
 */
export async function MyLessonsBanner() {
  const { total, unread } = await getMyLessonReportBadge()
  if (total === 0) return null

  return (
    <MyLessonsBannerGate>
      <Link
        href="/dashboard/my/lessons"
        className="mx-auto mb-3 flex w-full max-w-[1120px] items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 transition-colors hover:bg-primary/15"
      >
        <BookOpenCheck className="h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">나의 레슨 기록</p>
          <p className="truncate text-xs text-muted-foreground">
            {unread > 0
              ? `새 레슨 리포트 ${unread}건이 도착했습니다. 복습과 자율 훈련을 확인하세요.`
              : '지난 레슨의 복습과 자율 훈련을 다시 확인하세요.'}
          </p>
        </div>
        {unread > 0 && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
            NEW {unread}
          </span>
        )}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
    </MyLessonsBannerGate>
  )
}

import Link from 'next/link'
import { BookOpenCheck, Check, ChevronRight } from 'lucide-react'
import { getMyLessonReports } from '@/lib/actions/lesson-review-member'
import { ConditionBadge, formatKoreanDate, IntensityBadge } from '@/components/lesson-review/shared'

export const dynamic = 'force-dynamic'

export default async function MyLessonReportsPage() {
  const result = await getMyLessonReports()

  return (
    <div className="mx-auto w-full max-w-xl space-y-4">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">MY LESSON LOG</p>
        <h1 className="text-xl font-bold sm:text-2xl">나의 레슨 기록</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          레슨이 끝나면 오늘 배운 내용과 다음 레슨까지의 자율 훈련이 이곳에 정리됩니다.
        </p>
      </div>

      {!result.ok ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/40 p-8 text-center text-sm text-muted-foreground">
          {result.notReady ? '레슨 리포트 기능을 준비 중입니다.' : result.error}
        </div>
      ) : result.reports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/40 p-8 text-center">
          <BookOpenCheck className="mx-auto mb-2 h-7 w-7 text-muted-foreground/60" />
          <p className="text-sm font-medium">아직 레슨 리포트가 없습니다</p>
          <p className="mt-1 text-xs text-muted-foreground">레슨이 끝나면 이곳에 복습 리포트가 도착합니다.</p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {result.reports.map((r) => (
            <li key={r.id}>
              <Link
                href={`/dashboard/my/lessons/${r.id}`}
                className="block rounded-2xl border border-border bg-card/60 p-4 transition-colors hover:bg-card"
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">{formatKoreanDate(r.lessonDate)}</span>
                      {!r.viewed && (
                        <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">
                          NEW
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-lg font-extrabold tracking-tight">{r.trainingLabel}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <IntensityBadge intensity={r.intensity} />
                      {r.focusLabels.slice(0, 3).map((label) => (
                        <span key={label} className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px]">
                          {label}
                        </span>
                      ))}
                      {r.condition && <ConditionBadge condition={r.condition} />}
                    </div>
                    <p className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      {r.completed ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-primary" />
                          <span className="text-primary">자율 훈련 완료</span>
                        </>
                      ) : (
                        <>자율 훈련 {r.checklistDone}/{r.checklistTotal}</>
                      )}
                    </p>
                  </div>
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

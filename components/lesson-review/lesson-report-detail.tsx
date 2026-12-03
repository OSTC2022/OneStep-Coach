'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { CalendarClock, Check, ChevronLeft, Loader2, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  registerLessonReportCondition,
  setLessonReportCompleted,
  toggleLessonChecklistItem,
  type MyLessonReportDetail,
} from '@/lib/actions/lesson-review-member'
import { checklistProgress } from '@/lib/lesson-review/report'
import { buildRestPlan } from '@/lib/lesson-review/self-training'
import { CONDITION_LABELS, type ConditionKey } from '@/lib/lesson-review/types'
import { cn } from '@/lib/utils'
import { formatKoreanDate, IntensityBadge } from './shared'

function Section({
  eyebrow,
  title,
  children,
  className,
}: {
  eyebrow?: string
  title: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-2xl border border-border bg-card/60 p-4', className)}>
      {eyebrow ? (
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">{eyebrow}</p>
      ) : null}
      <h2 className="mt-0.5 text-base font-bold">{title}</h2>
      <div className="mt-3 space-y-2 text-sm leading-relaxed">{children}</div>
    </section>
  )
}

const CONDITION_ORDER: ConditionKey[] = ['good', 'normal', 'tired', 'pain']
const CONDITION_ACTIVE: Record<ConditionKey, string> = {
  good: 'border-emerald-400 bg-emerald-500/20 text-emerald-200',
  normal: 'border-sky-400 bg-sky-500/20 text-sky-200',
  tired: 'border-amber-400 bg-amber-500/20 text-amber-200',
  pain: 'border-red-400 bg-red-500/20 text-red-200',
}

export function LessonReportDetailView({ detail }: { detail: MyLessonReportDetail }) {
  const { report } = detail
  const [checklist, setChecklist] = useState(detail.checklist)
  const [completedAt, setCompletedAt] = useState(detail.completedAt)
  const [condition, setCondition] = useState<ConditionKey | null>(detail.condition)
  const [note, setNote] = useState(detail.conditionNote)
  const [pending, startTransition] = useTransition()
  const [savingId, setSavingId] = useState<string | null>(null)

  const items = report.selfTraining.items
  const progress = checklistProgress(items, checklist)
  const restMode = condition === 'pain' || condition === 'tired'
  const restPlan = restMode ? buildRestPlan(condition === 'pain' ? 'pain' : 'tired') : null

  function toggle(itemId: string) {
    const next = !checklist[itemId]
    const previous = checklist
    setChecklist({ ...checklist, [itemId]: next })
    setSavingId(itemId)
    startTransition(async () => {
      const res = await toggleLessonChecklistItem(detail.id, itemId, next)
      setSavingId(null)
      if (!res.ok) {
        setChecklist(previous)
        toast.error('저장하지 못했습니다', { description: res.error })
        return
      }
      setChecklist(res.checklist)
    })
  }

  function toggleCompleted() {
    const next = !completedAt
    startTransition(async () => {
      const res = await setLessonReportCompleted(detail.id, next)
      if (!res.ok) {
        toast.error('저장하지 못했습니다', { description: res.error })
        return
      }
      setCompletedAt(res.completedAt)
      toast.success(next ? '자율 훈련을 완료했어요. 수고하셨습니다!' : '완료 표시를 취소했습니다')
    })
  }

  function saveCondition(next: ConditionKey, noteText = note) {
    const previous = condition
    setCondition(next)
    startTransition(async () => {
      const res = await registerLessonReportCondition(detail.id, next, noteText)
      if (!res.ok) {
        setCondition(previous)
        toast.error('저장하지 못했습니다', { description: res.error })
        return
      }
      toast.success(`컨디션: ${CONDITION_LABELS[next]}`)
    })
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-3 pb-24">
      <Link
        href="/dashboard/my/lessons"
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        나의 레슨 기록
      </Link>

      {/* 헤더 */}
      <section className="rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/15 via-card/60 to-card/60 p-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">ONE STEP LESSON REPORT</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {formatKoreanDate(detail.lessonDate)}
          {report.startTime ? ` · ${report.startTime.slice(0, 5)}` : ''}
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{report.trainingType.label}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <IntensityBadge intensity={report.intensity} />
          {report.focus.map((f) => (
            <span key={f.key} className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-[11px]">
              {f.label}
            </span>
          ))}
        </div>
      </section>

      <Section eyebrow="TODAY" title="오늘 진행한 훈련">
        <p>{report.todaySummary}</p>
        {report.todaySummary !== report.trainingDescription && (
          <p className="text-xs text-muted-foreground">{report.trainingDescription}</p>
        )}
      </Section>

      <Section eyebrow="PURPOSE" title="훈련 목적 및 효과">
        <p>{report.purpose}</p>
        <ul className="space-y-1">
          {report.effects.map((effect) => (
            <li key={effect} className="flex gap-2">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span>{effect}</span>
            </li>
          ))}
        </ul>
      </Section>

      {report.focus.length > 0 && (
        <Section eyebrow="REVIEW" title="핵심 복습 포인트">
          <ul className="space-y-2.5">
            {report.focus.map((f) => (
              <li key={f.key} className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2">
                <p className="text-sm font-semibold text-primary">{f.label}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{f.reviewPoint}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {report.coachComment && (
        <Section eyebrow="COACH" title="지도자 코멘트" className="border-primary/30">
          <p className="whitespace-pre-wrap">{report.coachComment}</p>
        </Section>
      )}

      <Section eyebrow="CAUTION" title="혼자 연습할 때 주의할 점">
        <ul className="space-y-1.5">
          {report.soloCautions.map((tip) => (
            <li key={tip} className="flex gap-2 text-[13px]">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </Section>

      {/* 자율 훈련 */}
      <Section eyebrow="SELF TRAINING" title="다음 레슨까지 자율 훈련">
        {restMode && restPlan ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-[13px]">
              <p className="font-semibold text-red-200">
                {condition === 'pain' ? '통증이 있어 훈련을 쉬어 주세요' : '피로가 많아 훈련을 쉬어 주세요'}
              </p>
              {restPlan.notes.map((n) => (
                <p key={n} className="mt-1 text-red-100/90">
                  {n}
                </p>
              ))}
            </div>
            <ul className="space-y-2">
              {restPlan.items.map((item) => (
                <li key={item.id} className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2">
                  <p className="text-sm font-semibold">{item.label}</p>
                  <p className="text-[13px] text-muted-foreground">{item.detail}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              컨디션이 좋아지면 아래에서 컨디션을 다시 등록해 주세요. 원래 자율 훈련이 다시 보입니다.
            </p>
          </div>
        ) : (
          <>
            {report.selfTraining.notes.length > 0 && (
              <div className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                {report.selfTraining.notes.map((n) => (
                  <p key={n}>• {n}</p>
                ))}
              </div>
            )}

            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress.percent}%` }} />
              </div>
              <span className="text-xs font-semibold tabular-nums">
                {progress.done}/{progress.total}
              </span>
            </div>

            <ul className="space-y-2">
              {items.map((item) => {
                const checked = Boolean(checklist[item.id])
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => toggle(item.id)}
                      aria-pressed={checked}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition-colors',
                        checked ? 'border-primary/50 bg-primary/10' : 'border-border bg-muted/20 hover:bg-muted/40',
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2',
                          checked ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50',
                        )}
                      >
                        {savingId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : checked ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className={cn('text-sm font-semibold', checked && 'line-through opacity-70')}>
                            {item.label}
                          </span>
                          {item.optional && (
                            <span className="rounded-full border border-border px-1.5 py-0 text-[10px] text-muted-foreground">
                              선택
                            </span>
                          )}
                          {item.durationMin ? (
                            <span className="text-[11px] text-muted-foreground">{item.durationMin}분</span>
                          ) : null}
                        </span>
                        {item.detail && (
                          <span className="mt-0.5 block text-[13px] text-muted-foreground">{item.detail}</span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>

            <Button
              type="button"
              onClick={toggleCompleted}
              disabled={pending}
              variant={completedAt ? 'outline' : 'default'}
              className="h-11 w-full text-sm font-bold"
            >
              {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
              {completedAt ? '훈련 완료됨 (눌러서 취소)' : '훈련 완료'}
            </Button>
            {!completedAt && !progress.requiredDone && progress.done > 0 && (
              <p className="text-center text-[11px] text-muted-foreground">
                모든 필수 항목을 체크하지 않아도 완료할 수 있어요.
              </p>
            )}
          </>
        )}
      </Section>

      <Section eyebrow="RECOVERY" title={report.recovery.title}>
        <ul className="space-y-1.5">
          {report.recovery.items.map((item) => (
            <li key={item} className="flex gap-2 text-[13px]">
              <span className="text-primary">•</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </Section>

      {/* 컨디션 */}
      <Section eyebrow="CONDITION" title="오늘 컨디션 등록">
        <div className="grid grid-cols-4 gap-1.5">
          {CONDITION_ORDER.map((key) => (
            <button
              key={key}
              type="button"
              disabled={pending}
              onClick={() => saveCondition(key)}
              aria-pressed={condition === key}
              className={cn(
                'rounded-xl border px-1 py-2.5 text-xs font-semibold transition-colors',
                condition === key ? CONDITION_ACTIVE[key] : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40',
              )}
            >
              {CONDITION_LABELS[key]}
            </button>
          ))}
        </div>
        {(condition === 'pain' || condition === 'tired') && (
          <div className="space-y-2">
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="어디가 어떻게 불편한지 적어 주세요 (선택)"
              rows={2}
              maxLength={300}
            />
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => saveCondition(condition)}>
              메모 저장
            </Button>
            <p className="text-xs text-red-300">
              통증이나 피로가 계속되면 훈련보다 휴식이 먼저입니다. 다음 레슨에서 지도자와 상담해 주세요.
            </p>
          </div>
        )}
      </Section>

      {/* 다음 레슨 */}
      <Section eyebrow="NEXT" title="다음 레슨 일정">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-primary" />
          {detail.nextLessonDate ? (
            <span className="font-semibold">{formatKoreanDate(detail.nextLessonDate)}</span>
          ) : (
            <span className="text-muted-foreground">확인된 다음 레슨 예약이 없습니다. 센터에 문의해 주세요.</span>
          )}
        </div>
      </Section>
    </div>
  )
}

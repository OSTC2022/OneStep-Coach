'use client'

import { useMemo, useState, useTransition } from 'react'
import { CheckCircle2, ClipboardCheck, Loader2, Send, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import {
  closeLessonAndNotify,
  previewLessonClose,
  sendLessonReviewNotifications,
  type DeliverySummary,
  type LessonCloseInput,
  type LessonClosePreview,
  type LessonCloseResult,
} from '@/lib/actions/lesson-review'
import { DEFAULT_FOCUS_POINTS, DEFAULT_TRAINING_TYPES } from '@/lib/lesson-review/content'
import {
  INTENSITY_KEYS,
  INTENSITY_LABELS,
  type FocusKey,
  type LessonIntensity,
  type TrainingTypeKey,
} from '@/lib/lesson-review/types'
import { cn } from '@/lib/utils'
import { formatKoreanDate, IntensityBadge, NotifyBadge } from './shared'

type Step = 'form' | 'preview' | 'done'

export type LessonCloseButtonProps = {
  lessonDate: string
  startTime: string | null
  instructorId: string | null
  /** 같은 시간·같은 강사 묶음의 수업 ID (가상 반복 일정 포함) */
  lessonIds: string[]
  className?: string
  /** 아주 좁은 칸용 */
  compact?: boolean
}

function Chip({
  active,
  onClick,
  children,
  tone = 'primary',
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
  tone?: 'primary' | 'low' | 'medium' | 'high'
}) {
  const activeStyle =
    tone === 'low'
      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
      : tone === 'medium'
        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
        : tone === 'high'
          ? 'border-red-400 bg-red-500/20 text-red-200'
          : 'border-primary bg-primary/15 text-primary'
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        active ? activeStyle : 'border-border bg-muted/30 text-muted-foreground hover:bg-muted',
      )}
    >
      {children}
    </button>
  )
}

export function LessonCloseButton({
  lessonDate,
  startTime,
  instructorId,
  lessonIds,
  className,
  compact = false,
}: LessonCloseButtonProps) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('form')
  const [pending, startTransition] = useTransition()

  const [trainingType, setTrainingType] = useState<TrainingTypeKey | null>(null)
  const [intensity, setIntensity] = useState<LessonIntensity | null>(null)
  const [focus, setFocus] = useState<FocusKey[]>([])
  const [actualContent, setActualContent] = useState('')
  const [coachComment, setCoachComment] = useState('')
  const [selfOverride, setSelfOverride] = useState('')

  const [preview, setPreview] = useState<Extract<LessonClosePreview, { ok: true }> | null>(null)
  const [result, setResult] = useState<Extract<LessonCloseResult, { ok: true }> | null>(null)
  const [manualDelivery, setManualDelivery] = useState<DeliverySummary | null>(null)

  const canNext = Boolean(trainingType && intensity)

  const input: LessonCloseInput = useMemo(
    () => ({
      lessonDate,
      startTime,
      instructorId,
      lessonIds,
      trainingType: trainingType ?? '',
      intensity: intensity ?? '',
      focusPoints: focus,
      actualContent,
      coachComment,
      selfTrainingOverride: selfOverride,
    }),
    [lessonDate, startTime, instructorId, lessonIds, trainingType, intensity, focus, actualContent, coachComment, selfOverride],
  )

  function reset() {
    setStep('form')
    setPreview(null)
    setResult(null)
    setManualDelivery(null)
  }

  function handleOpenChange(next: boolean) {
    if (pending) return
    setOpen(next)
    if (!next) reset()
  }

  function pickType(key: TrainingTypeKey) {
    setTrainingType(key)
    const def = DEFAULT_TRAINING_TYPES.find((t) => t.key === key)?.defaultIntensity
    if (def && !intensity) setIntensity(def)
  }

  function toggleFocus(key: FocusKey) {
    setFocus((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  function goPreview() {
    if (!canNext) return
    startTransition(async () => {
      const res = await previewLessonClose(input)
      if (!res.ok) {
        toast.error('미리보기를 만들지 못했습니다', { description: res.error })
        return
      }
      setPreview(res)
      setStep('preview')
    })
  }

  function confirmClose() {
    startTransition(async () => {
      const res = await closeLessonAndNotify(input)
      if (!res.ok) {
        toast.error('레슨 종료 실패', { description: res.error })
        return
      }
      setResult(res)
      setStep('done')
      toast.success('레슨 종료 처리가 완료되었습니다')
    })
  }

  function sendNow() {
    if (!result) return
    startTransition(async () => {
      const res = await sendLessonReviewNotifications({ reviewId: result.reviewId })
      if (!res.ok) {
        toast.error('발송 실패', { description: res.error })
        return
      }
      setManualDelivery(res.delivery)
    })
  }

  const delivery = manualDelivery ?? result?.delivery ?? null

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          setOpen(true)
        }}
        className={cn(
          'inline-flex items-center gap-1 rounded border border-primary/40 bg-primary/10 font-semibold text-primary transition-colors hover:bg-primary/20',
          compact ? 'px-1 py-0.5 text-[9px]' : 'px-2 py-1 text-[11px]',
          className,
        )}
        title="레슨 종료 · 복습 리포트 발송"
      >
        <ClipboardCheck className={compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
        레슨 종료
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[92dvh] gap-3 overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {step === 'form' && '레슨 종료'}
              {step === 'preview' && '발송 대상 · 메시지 확인'}
              {step === 'done' && '레슨 종료 완료'}
            </DialogTitle>
            <DialogDescription>
              {formatKoreanDate(lessonDate)}
              {startTime ? ` ${startTime.slice(0, 5)}` : ''} · 수업 {lessonIds.length}건
            </DialogDescription>
          </DialogHeader>

          {step === 'form' && (
            <div className="space-y-4">
              <section className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">훈련 유형</p>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_TRAINING_TYPES.map((t) => (
                    <Chip key={t.key} active={trainingType === t.key} onClick={() => pickType(t.key)}>
                      {t.label}
                    </Chip>
                  ))}
                </div>
              </section>

              <section className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">훈련 강도</p>
                <div className="flex gap-1.5">
                  {INTENSITY_KEYS.map((key) => (
                    <Chip key={key} tone={key} active={intensity === key} onClick={() => setIntensity(key)}>
                      {INTENSITY_LABELS[key]}
                    </Chip>
                  ))}
                </div>
              </section>

              <section className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  오늘의 핵심 지도 내용 <span className="font-normal">(복수 선택)</span>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_FOCUS_POINTS.map((f) => (
                    <Chip key={f.key} active={focus.includes(f.key)} onClick={() => toggleFocus(f.key)}>
                      {f.label}
                    </Chip>
                  ))}
                </div>
              </section>

              <section className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground">실제 진행한 훈련 내용</p>
                <Textarea
                  value={actualContent}
                  onChange={(e) => setActualContent(e.target.value)}
                  placeholder="예) 400m x 6 / 휴식 90초 · 마지막 2회는 페이스 유지"
                  rows={2}
                  maxLength={1000}
                />
              </section>

              <section className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground">지도자 코멘트 (선택)</p>
                <Textarea
                  value={coachComment}
                  onChange={(e) => setCoachComment(e.target.value)}
                  placeholder="회원에게 전하고 싶은 한마디"
                  rows={2}
                  maxLength={1000}
                />
              </section>

              <details className="rounded-md border border-border bg-muted/20 px-3 py-2">
                <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
                  자율 훈련 직접 수정 (선택)
                </summary>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  비워 두면 회원 수준·강도·다음 레슨 일정에 맞춰 자동 구성됩니다. 한 줄에 하나씩 적으세요.
                </p>
                <Textarea
                  value={selfOverride}
                  onChange={(e) => setSelfOverride(e.target.value)}
                  placeholder={'걷기 20분\n종아리 스트레칭 10분'}
                  rows={3}
                  className="mt-2"
                  maxLength={1500}
                />
              </details>
            </div>
          )}

          {step === 'preview' && preview && (
            <div className="space-y-3">
              <div
                className={cn(
                  'rounded-md border px-3 py-2 text-xs',
                  preview.sendMode.mode === 'live'
                    ? 'border-red-500/40 bg-red-500/10 text-red-200'
                    : 'border-violet-500/40 bg-violet-500/10 text-violet-200',
                )}
              >
                <p className="font-semibold">
                  {preview.sendMode.mode === 'live' ? '실제 알림톡 발송' : '모의 발송 (실제 발송 아님)'}
                </p>
                <p className="mt-0.5 opacity-90">{preview.sendMode.reason}</p>
                <p className="mt-1">
                  자동 발송: <strong>{preview.autoSendEnabled ? 'ON — 종료 시 바로 발송' : 'OFF — 종료 후 직접 발송'}</strong>
                </p>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted-foreground">
                  리포트 대상 {preview.targetCount}명 / 수업 {preview.candidates.length}건
                </p>
                <ul className="divide-y divide-border rounded-md border border-border">
                  {preview.candidates.map((c) => (
                    <li key={c.lessonId} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-xs">
                      {c.attended ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      )}
                      <span className="font-medium">{c.memberName}</span>
                      {c.attended ? (
                        <>
                          <span className="text-muted-foreground">{c.levelLabel}</span>
                          {c.alreadyClosed && c.existingNotifyStatus && (
                            <>
                              <span className="text-muted-foreground">· 이미 리포트 있음</span>
                              <NotifyBadge status={c.existingNotifyStatus} />
                            </>
                          )}
                          {!c.hasPhone && (
                            <span className="text-amber-300">· 연락처 없음(발송 불가)</span>
                          )}
                        </>
                      ) : (
                        <span className="text-amber-300">제외 · {c.excludedReason}</span>
                      )}
                    </li>
                  ))}
                </ul>
                {preview.targetCount === 0 && (
                  <p className="mt-2 text-xs text-amber-300">
                    출석 체크가 된 회원이 없습니다. 출석 체크 후 다시 시도해 주세요.
                  </p>
                )}
              </div>

              {preview.sampleMessage && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-muted-foreground">알림톡 미리보기</p>
                  <pre className="whitespace-pre-wrap rounded-md border border-border bg-muted/30 p-3 text-xs leading-relaxed">
                    {preview.sampleMessage}
                  </pre>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    하단 버튼: 「레슨 리포트 보기」 → 회원별 리포트 페이지
                  </p>
                </div>
              )}

              {preview.sampleReport && (
                <details className="rounded-md border border-border bg-muted/20 px-3 py-2">
                  <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
                    자율 훈련 구성 미리보기 (첫 번째 회원 기준)
                  </summary>
                  <ul className="mt-2 space-y-1 text-xs">
                    {preview.sampleReport.selfTraining.items.map((item) => (
                      <li key={item.id} className="flex gap-1.5">
                        <span className="text-primary">•</span>
                        <span>
                          {item.label}
                          {item.optional ? ' (선택)' : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {preview.sampleReport.selfTraining.notes.map((note) => (
                    <p key={note} className="mt-1.5 text-[11px] text-muted-foreground">
                      {note}
                    </p>
                  ))}
                </details>
              )}
            </div>
          )}

          {step === 'done' && result && (
            <div className="space-y-3 text-sm">
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                리포트 {result.created}건 생성
                {result.refreshed > 0 ? ` · ${result.refreshed}건 갱신` : ''}
                {result.keptExisting > 0 ? ` · ${result.keptExisting}건은 이미 열람/완료되어 유지` : ''}
                {result.excluded > 0 ? ` · ${result.excluded}건 제외` : ''}
              </div>

              {delivery ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">
                    {result.sendMode.mode === 'mock' ? '모의 발송 결과' : '알림톡 발송 결과'}
                  </p>
                  <p className="text-xs">
                    성공 {delivery.sent + delivery.mock} · 실패 {delivery.failed} · 발송 불가 {delivery.skipped}
                    {delivery.already > 0 ? ` · 이미 발송 ${delivery.already}` : ''}
                  </p>
                  <ul className="divide-y divide-border rounded-md border border-border text-xs">
                    {delivery.items.map((item) => (
                      <li key={item.reviewMemberId} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                        <span className="font-medium">{item.memberName}</span>
                        <span className="text-muted-foreground">{item.status}</span>
                        {item.error && <span className="text-red-300">{item.error}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
                  자동 발송이 꺼져 있어 <strong>발송 대기</strong> 상태로 저장했습니다.
                  준비가 되면 아래 버튼으로 발송하거나, 「레슨 리포트」 메뉴에서 발송할 수 있습니다.
                </div>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            {step === 'form' && (
              <>
                <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)} disabled={pending}>
                  취소
                </Button>
                <Button type="button" onClick={goPreview} disabled={!canNext || pending}>
                  {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  다음 · 대상/메시지 확인
                </Button>
              </>
            )}
            {step === 'preview' && preview && (
              <>
                <Button type="button" variant="ghost" onClick={() => setStep('form')} disabled={pending}>
                  이전
                </Button>
                <Button type="button" onClick={confirmClose} disabled={pending || preview.targetCount === 0}>
                  {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  레슨 종료{preview.autoSendEnabled ? ' · 발송' : ''}
                </Button>
              </>
            )}
            {step === 'done' && (
              <>
                {!delivery && (
                  <Button type="button" variant="outline" onClick={sendNow} disabled={pending}>
                    {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
                    지금 {result?.sendMode.mode === 'mock' ? '모의 ' : ''}발송
                  </Button>
                )}
                <Button type="button" onClick={() => handleOpenChange(false)} disabled={pending}>
                  닫기
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

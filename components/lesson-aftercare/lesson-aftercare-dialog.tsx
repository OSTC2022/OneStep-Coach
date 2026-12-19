'use client'

import { useEffect, useMemo, useState } from 'react'
import { Copy, Loader2, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  getAftercareMemberContext,
  listAftercareMembers,
  saveAftercareFeedbackLog,
  type AftercareMemberContext,
  type AftercareMemberOption,
} from '@/lib/actions/lesson-aftercare'
import {
  AFTERCARE_HOMEWORK_CHIPS,
  AFTERCARE_NUTRITION_CHIPS,
  AFTERCARE_RECOVERY_CHIPS,
  AFTERCARE_STRENGTH_CHIPS,
  type AftercareChip,
  type AftercareTone,
} from '@/lib/lesson-aftercare/chips'
import {
  composeAftercareMessage,
  type AftercareParentTitle,
} from '@/lib/lesson-aftercare/compose'
import {
  PARENT_COMMENT_PRESETS,
  PARENT_CONDITIONS,
  PARENT_HOMEWORK,
  PARENT_TRAINING_AREAS,
  commentsFromPresetIds,
  composeParentFeedbackMessage,
} from '@/lib/lesson-aftercare/parent-feedback'
import { cn } from '@/lib/utils'

export type AftercareOpenTarget = {
  memberId?: string | null
  memberName?: string | null
  lessonId?: string | null
  lessonDate?: string | null
  lessonType?: string | null
  startTime?: string | null
  sport?: string | null
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: AftercareOpenTarget | null
  allowMemberPick?: boolean
}

const PARENT_TITLES: AftercareParentTitle[] = ['어머님/아버님', '어머님', '아버님']

function toggleId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
}

function ChipGroup({
  title,
  chips,
  selected,
  onToggle,
}: {
  title: string
  chips: AftercareChip[]
  selected: string[]
  onToggle: (id: string) => void
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold text-muted-foreground">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {chips.map((chip) => {
          const active = selected.includes(chip.id)
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onToggle(chip.id)}
              className={cn(
                'rounded-full border px-2.5 py-1.5 text-left text-[11px] leading-tight transition-colors',
                active
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-muted/30 text-foreground hover:bg-muted',
              )}
            >
              {chip.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.left = '-9999px'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  }
}

export function LessonAftercareDialog({
  open,
  onOpenChange,
  target,
  allowMemberPick = false,
}: Props) {
  const [members, setMembers] = useState<AftercareMemberOption[]>([])
  const [memberQuery, setMemberQuery] = useState('')
  const [pickedMemberId, setPickedMemberId] = useState('')
  const [context, setContext] = useState<AftercareMemberContext | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tone, setTone] = useState<AftercareTone>('adult')
  const [parentTitle, setParentTitle] = useState<AftercareParentTitle>('어머님/아버님')
  const [strengthIds, setStrengthIds] = useState<string[]>([])
  const [homeworkIds, setHomeworkIds] = useState<string[]>([])
  const [recoveryIds, setRecoveryIds] = useState<string[]>([])
  const [nutritionIds, setNutritionIds] = useState<string[]>([])
  const [memo, setMemo] = useState('')
  const [includeNextLesson, setIncludeNextLesson] = useState(true)
  const [includeRace, setIncludeRace] = useState(true)
  const [saving, setSaving] = useState(false)
  const [areaIds, setAreaIds] = useState<string[]>([])
  const [conditionId, setConditionId] = useState<string | null>(null)
  const [commentIds, setCommentIds] = useState<string[]>([])
  const [commentText, setCommentText] = useState('')
  const [commentEdited, setCommentEdited] = useState(false)
  const [homeworkId, setHomeworkId] = useState<string | null>(null)

  const memberId = target?.memberId || pickedMemberId

  useEffect(() => {
    if (!open) return
    setPickedMemberId(target?.memberId ?? '')
    setMemberQuery('')
    setStrengthIds([])
    setHomeworkIds([])
    setRecoveryIds([])
    setNutritionIds([])
    setMemo('')
    setIncludeNextLesson(true)
    setIncludeRace(true)
    setParentTitle('어머님/아버님')
    setAreaIds([])
    setConditionId(null)
    setCommentIds([])
    setCommentText('')
    setCommentEdited(false)
    setHomeworkId(null)
    setContext(null)
    setError(null)
  }, [open, target?.memberId, target?.lessonId])

  useEffect(() => {
    if (!open || !allowMemberPick || target?.memberId) return
    let cancelled = false
    void listAftercareMembers().then((rows) => {
      if (!cancelled) setMembers(rows)
    })
    return () => {
      cancelled = true
    }
  }, [open, allowMemberPick, target?.memberId])

  useEffect(() => {
    if (!open || !memberId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    void getAftercareMemberContext({
      memberId,
      lessonId: target?.lessonId,
      lessonDate: target?.lessonDate,
      lessonType: target?.lessonType,
      startTime: target?.startTime,
    }).then((result) => {
      if (cancelled) return
      setLoading(false)
      if (!result.ok) {
        setError(result.error)
        setContext(null)
        return
      }
      setContext(result.context)
      setTone(result.context.tone)
      setIncludeNextLesson(Boolean(result.context.nextLessonLabel))
      setIncludeRace(Boolean(result.context.raceLabel))
    })
    return () => {
      cancelled = true
    }
  }, [open, memberId, target?.lessonId, target?.lessonDate, target?.lessonType, target?.startTime])

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim()
    if (!q) return members.slice(0, 40)
    return members.filter((member) => member.name.includes(q)).slice(0, 40)
  }, [members, memberQuery])

  const message = useMemo(() => {
    if (!context) return ''
    if (tone === 'youth') {
      return composeParentFeedbackMessage({
        memberName: context.memberName,
        parentTitle,
        areaIds,
        conditionId,
        commentText,
        homeworkId,
        nextLessonLabel: context.nextLessonLabel,
      })
    }
    return composeAftercareMessage({
      memberName: context.memberName,
      sportLabel: context.sportLabel,
      tone,
      parentTitle,
      strengthIds,
      homeworkIds,
      recoveryIds,
      nutritionIds,
      memo,
      includeNextLesson,
      includeRace,
      nextLessonLabel: context.nextLessonLabel,
      raceLabel: context.raceLabel,
    })
  }, [
    context,
    tone,
    parentTitle,
    strengthIds,
    homeworkIds,
    recoveryIds,
    nutritionIds,
    memo,
    includeNextLesson,
    includeRace,
    areaIds,
    conditionId,
    commentText,
    homeworkId,
  ])

  async function persistHistory() {
    if (!context || !message) return
    const saved = await saveAftercareFeedbackLog({
      memberId: context.memberId,
      memberName: context.memberName,
      lessonId: context.lessonId,
      lessonDate: context.lessonDate,
      sportLabel: context.sportLabel,
      tone,
      message,
      selections:
        tone === 'youth'
          ? {
              parentTitle,
              areaIds,
              conditionId,
              commentIds,
              commentText,
              homeworkId,
            }
          : {
              parentTitle,
              strengthIds,
              homeworkIds,
              recoveryIds,
              nutritionIds,
              memo,
              includeNextLesson,
              includeRace,
            },
    })
    if (!saved.ok) {
      toast.warning(saved.missingTable ? '문구는 복사됐지만 이력은 아직 저장되지 않았습니다' : '이력 저장 실패', {
        description: saved.error,
      })
      return
    }
    setContext((prev) =>
      prev
        ? {
            ...prev,
            historyReady: true,
            recentMessages: [
              { id: `local-${Date.now()}`, message, createdAt: new Date().toISOString() },
              ...prev.recentMessages,
            ].slice(0, 3),
          }
        : prev,
    )
  }

  async function handleCopy() {
    if (!message) return
    setSaving(true)
    const copied = await copyText(message)
    if (!copied) {
      setSaving(false)
      toast.error('복사에 실패했습니다. 미리보기 문구를 직접 선택해 복사해 주세요.')
      return
    }
    await persistHistory()
    setSaving(false)
    toast.success('카톡 문구를 복사했습니다')
  }

  async function handleShare() {
    if (!message) return
    if (typeof navigator.share !== 'function') {
      await handleCopy()
      return
    }
    setSaving(true)
    try {
      await navigator.share({ title: '레슨 애프터케어', text: message })
      await persistHistory()
      toast.success('공유 화면을 열었습니다')
    } catch (shareError) {
      if (!(shareError instanceof DOMException && shareError.name === 'AbortError')) {
        toast.error('공유를 열지 못했습니다. 복사 버튼을 이용해 주세요.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        mobileSheet
        className="flex max-h-[92vh] flex-col gap-3 overflow-hidden sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{tone === 'youth' ? '학부모 피드백' : '레슨 애프터케어 카톡'}</DialogTitle>
          <DialogDescription>
            {tone === 'youth'
              ? '칩만 눌러 학부모님께 보낼 카톡 문구를 바로 만듭니다.'
              : '칩만 눌러 맞춤 피드백을 만들고, 복사하거나 카톡으로 넘기면 됩니다.'}
          </DialogDescription>
        </DialogHeader>

        {allowMemberPick && !target?.memberId ? (
          <div className="space-y-2">
            <Input
              value={memberQuery}
              onChange={(event) => setMemberQuery(event.target.value)}
              placeholder="회원 이름 검색"
              className="h-9"
            />
            <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {filteredMembers.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => setPickedMemberId(member.id)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px]',
                    pickedMemberId === member.id
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {member.name}
                  {member.sport ? ` · ${member.sport}` : ''}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {!memberId ? (
          <p className="text-sm text-muted-foreground">피드백을 보낼 회원을 골라 주세요.</p>
        ) : loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            회원 수업 정보를 불러오는 중입니다.
          </div>
        ) : error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : context ? (
          <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                <p className="text-sm font-semibold">{context.memberName}</p>
                <p className="text-[11px] text-muted-foreground">
                  오늘 수업 종목 · {context.sportLabel}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-muted-foreground">대상 톤</p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['adult', '성인 러너용'],
                      ['youth', '유소년/학부모용'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setTone(value)}
                      className={cn(
                        'rounded-full border px-2.5 py-1.5 text-[11px]',
                        tone === value
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-border bg-muted/30 hover:bg-muted',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {tone === 'youth' ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {PARENT_TITLES.map((title) => (
                      <button
                        key={title}
                        type="button"
                        onClick={() => setParentTitle(title)}
                        className={cn(
                          'rounded-full border px-2.5 py-1 text-[11px]',
                          parentTitle === title
                            ? 'border-primary bg-primary/15 text-primary'
                            : 'border-border text-muted-foreground hover:bg-muted',
                        )}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {tone === 'youth' ? (
                <>
                  <ChipGroup
                    title="오늘 훈련 영역"
                    chips={PARENT_TRAINING_AREAS.map((item) => ({
                      id: item.id,
                      label: item.label,
                      adult: item.phrase,
                      youth: item.phrase,
                    }))}
                    selected={areaIds}
                    onToggle={(id) => setAreaIds((prev) => toggleId(prev, id))}
                  />
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-muted-foreground">집중도/컨디션</p>
                    <div className="flex flex-wrap gap-1.5">
                      {PARENT_CONDITIONS.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setConditionId((prev) => (prev === item.id ? null : item.id))
                          }
                          className={cn(
                            'rounded-full border px-2.5 py-1.5 text-[11px]',
                            conditionId === item.id
                              ? 'border-primary bg-primary/15 text-primary'
                              : 'border-border bg-muted/30 hover:bg-muted',
                          )}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <ChipGroup
                    title="잘한 점 / 코멘트"
                    chips={PARENT_COMMENT_PRESETS.map((item) => ({
                      id: item.id,
                      label: item.label,
                      adult: item.phrase,
                      youth: item.phrase,
                    }))}
                    selected={commentIds}
                    onToggle={(id) => {
                      const next = toggleId(commentIds, id)
                      setCommentIds(next)
                      if (!commentEdited) setCommentText(commentsFromPresetIds(next))
                    }}
                  />
                  <textarea
                    value={commentText}
                    onChange={(event) => {
                      setCommentEdited(true)
                      setCommentText(event.target.value)
                    }}
                    placeholder="선택한 코멘트를 바로 고칠 수 있습니다"
                    rows={3}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-xs"
                  />
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      홈트/보강 숙제 · 선택
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {PARENT_HOMEWORK.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() =>
                            setHomeworkId((prev) => (prev === item.id ? null : item.id))
                          }
                          className={cn(
                            'rounded-full border px-2.5 py-1.5 text-[11px]',
                            homeworkId === item.id
                              ? 'border-primary bg-primary/15 text-primary'
                              : 'border-border bg-muted/30 hover:bg-muted',
                          )}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {context.nextLessonLabel ? (
                    <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs">
                      다음 수업 · {context.nextLessonLabel}
                    </p>
                  ) : null}
                </>
              ) : (
              <ChipGroup
                title="오늘 잘한 점 / 핵심 포인트"
                chips={AFTERCARE_STRENGTH_CHIPS}
                selected={strengthIds}
                onToggle={(id) => setStrengthIds((prev) => toggleId(prev, id))}
              />
              )}
              {tone === 'adult' ? (
              <>
              <ChipGroup
                title="남은 한 주 숙제 & 추천 운동"
                chips={AFTERCARE_HOMEWORK_CHIPS}
                selected={homeworkIds}
                onToggle={(id) => setHomeworkIds((prev) => toggleId(prev, id))}
              />
              <ChipGroup
                title="근육 회복 & 컨디션 관리"
                chips={AFTERCARE_RECOVERY_CHIPS}
                selected={recoveryIds}
                onToggle={(id) => setRecoveryIds((prev) => toggleId(prev, id))}
              />
              <ChipGroup
                title="식단 & 수분 타이밍"
                chips={AFTERCARE_NUTRITION_CHIPS}
                selected={nutritionIds}
                onToggle={(id) => setNutritionIds((prev) => toggleId(prev, id))}
              />

              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-muted-foreground">한 줄 메모</p>
                <Input
                  value={memo}
                  onChange={(event) => setMemo(event.target.value)}
                  placeholder="추가로 전할 한 줄"
                  maxLength={80}
                  className="h-9"
                />
              </div>

              <div className="space-y-2 rounded-lg border border-border px-3 py-2">
                <p className="text-[11px] font-semibold text-muted-foreground">다음 수업/대회 안내</p>
                <label className="flex items-center justify-between gap-2 text-xs">
                  <span>
                    다음 수업
                    {context.nextLessonLabel ? ` · ${context.nextLessonLabel}` : ' · 예정 없음'}
                  </span>
                  <Switch
                    checked={includeNextLesson && Boolean(context.nextLessonLabel)}
                    disabled={!context.nextLessonLabel}
                    onCheckedChange={setIncludeNextLesson}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-xs">
                  <span>
                    목표 대회
                    {context.raceLabel ? ` · ${context.raceLabel}` : ' · 신청 대회 없음'}
                  </span>
                  <Switch
                    checked={includeRace && Boolean(context.raceLabel)}
                    disabled={!context.raceLabel}
                    onCheckedChange={setIncludeRace}
                  />
                </label>
              </div>
              </>
              ) : null}

              {context.recentMessages.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-muted-foreground">최근 보낸 문구</p>
                  {context.recentMessages.map((item) => (
                    <p
                      key={item.id}
                      className="line-clamp-2 rounded-md border border-border bg-muted/20 px-2 py-1.5 text-[11px] text-muted-foreground"
                    >
                      {item.message}
                    </p>
                  ))}
                </div>
              ) : context.historyReady ? (
                <p className="text-[11px] text-muted-foreground">이 회원에게 저장한 카톡 이력이 없습니다.</p>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  이력 저장은 supabase/add-lesson-aftercare-feedback.sql 실행 후 사용할 수 있습니다.
                </p>
              )}
            </div>

            <div className="flex min-h-0 flex-col gap-2 lg:sticky lg:top-0">
              <p className="text-[11px] font-semibold text-muted-foreground">미리보기</p>
              <pre className="min-h-48 flex-1 whitespace-pre-wrap rounded-lg border border-border bg-card px-3 py-2 text-[13px] leading-relaxed text-foreground">
                {message}
              </pre>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" className="flex-1" onClick={() => void handleCopy()} disabled={saving || !message}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                  [카톡 문구 복사하기]
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  onClick={() => void handleShare()}
                  disabled={saving || !message}
                >
                  <Share2 className="h-4 w-4" />
                  카톡으로 공유
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

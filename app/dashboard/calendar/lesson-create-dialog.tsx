'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { Loader2, Trash2, UserPlus, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  createLesson,
  createRecurringLessons,
  deleteLessonsInSeries,
  getLessonRecurrenceInfo,
  updateLesson,
  updateLessonSeries,
  removeLessonRecurrence,
  convertLessonToRecurringSeries,
  type LessonSeriesScope,
} from '@/lib/actions/lessons'
import { getRecurrenceDisplayLabel, isPersistedRecurringLesson, parseVirtualLessonId } from '@/lib/calendar-recurrence/types'
import { isOptimisticLessonId } from '@/lib/calendar-optimistic-lesson'
import { resolveLessonRecurrence } from '@/lib/lesson-recurrence-legacy'
import {
  defaultRecurrenceEndDate,
  formatRecurrencePreview,
  isOpenEndedRecurrencePattern,
  LESSON_RECURRENCE_OPTIONS,
  parseLessonRecurrencePattern,
  resolveRecurrenceEndDate,
  type LessonRecurrencePattern,
} from '@/lib/lesson-recurrence'
import { AUTO_INSTRUCTOR_ID, normalizePrimaryInstructorId } from '@/lib/member-utils'
import {
  getLessonPopupPosition,
  getLessonCalendarLabel,
  getDefaultLessonCalendarLabel,
  resolveLessonTitle,
  isLessonScheduleEnded,
  resolveLessonDurationMinutes,
  shiftEndTimeByDuration,
  parseTimeToMinutes,
  type LessonDraft,
  type LessonEditAnchor,
} from '@/lib/calendar-utils'
import { parseSingleTimeToken, parseTimeRangeInput } from '@/lib/time-input-parse'
import { formatMemberCalendarLabel } from '@/lib/member-utils'
import { touchMemberRecent } from '@/lib/member-recent-search'
import {
  LESSON_TYPE_OPTIONS,
  normalizeLessonType,
  isAthleticsClubLessonType,
  isRunningLessonType,
} from '@/lib/lesson-types'
import {
  formatTrialLessonPayHint,
  isTrialLessonType,
} from '@/lib/trial-lesson-pay'
import { formatRunningLessonPayHint } from '@/lib/running-lesson-pay'
import { CoachBriefingCard } from '@/components/lesson-status/coach-briefing-card'
import { LessonAftercareButton } from '@/components/lesson-aftercare/lesson-aftercare-button'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Label } from '@/components/ui/label'
import { KoreanDatePicker } from '@/components/ui/korean-date-picker'
import { SimpleTimeRangeInput } from '@/components/ui/simple-time-range-input'
import { InstructorSelectField } from '@/components/members/instructor-select-field'
import { MemberSearchSelect } from '@/components/members/member-search-select'
import { searchMembersForPicker } from '@/lib/actions/members'
import {
  loadMemberSessionPackages,
  peekMemberSessionPackages,
} from '@/lib/lesson-modal-prefetch'
import { pickSessionPackageIdForDeduction } from '@/lib/session-package-deduction'
import { isMonthlyPlanPackage } from '@/lib/session-package-utils'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { isLessonEditFloatingUIOpen } from '@/lib/lesson-edit-floating-ui'
import { useTouchFriendlyLayout } from '@/hooks/use-touch-friendly-layout'
import type { Instructor, Lesson, LessonFormData } from '@/lib/types'

interface MemberOption {
  id: string
  name: string
  sport?: string | null
  age?: number | null
  birth_date?: string | null
}

interface LessonCreateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  draft?: LessonDraft | null
  lesson?: Lesson | null
  /** 같은 편집 세션 동안 폼 재초기화 방지 (optimistic → 실ID 치환 시) */
  editSessionKey?: string | null
  members: MemberOption[]
  instructors: Instructor[]
  defaultInstructorId?: string | null
  onSaved: (lesson: Lesson) => void
  onDeleted?: (
    lessonIds: string[],
    meta?: { scope?: LessonSeriesScope; anchorDate?: string },
  ) => void
  onEditDraftChange?: (draft: { instructorId: string }) => void
  /** 낙관적 일정 저장 완료 후 실제 lesson 반환 — 저장/삭제 직전에만 호출 */
  onResolvePersistedLesson?: (lesson: Lesson) => Promise<Lesson | null>
  variant?: 'dialog' | 'popup'
  anchor?: LessonEditAnchor | null
  sameSlotLessons?: Lesson[]
}

const LESSON_TYPES = [...LESSON_TYPE_OPTIONS]
const EMPTY_SLOT_LESSONS: Lesson[] = []

/** 3열 모바일 칸에서도 잘리지 않는 짧은 수업 유형 표기 (저장 값은 원래 이름 유지) */
const LESSON_TYPE_SHORT_LABELS: Record<string, string> = {
  개인레슨: '개인',
  그룹레슨: '그룹',
  체험레슨: '체험',
  러닝레슨: '러닝',
  육상부: '육상부',
}

function getLessonTypeShortLabel(lessonType: string) {
  return LESSON_TYPE_SHORT_LABELS[lessonType] ?? lessonType.replace(/레슨$/, '')
}

/** 수업권 칸 표기 — 총횟수 없이 남은 횟수만, 기간권은 월정액으로 짧게 */
function getSessionPackageShortLabel(pkg: {
  remaining_sessions: number
  note?: string | null
}) {
  if (isMonthlyPlanPackage(pkg.note)) return '월정액'
  return `잔여 ${pkg.remaining_sessions}회`
}

const POPUP_FIELD_LABEL =
  'text-[9px] font-semibold uppercase tracking-[0.1em] text-muted-foreground'
const POPUP_INPUT_VALUE =
  'h-7 border-0 bg-transparent px-0 text-xs font-semibold text-foreground shadow-none focus-visible:ring-0'
const POPUP_SECTION = 'space-y-1 rounded-md border border-border/55 bg-muted/10 px-2 py-1.5'

function PopupFormSection({
  label,
  children,
  hint,
}: {
  label: string
  children: ReactNode
  hint?: ReactNode
}) {
  return (
    <div className={POPUP_SECTION}>
      <p className={POPUP_FIELD_LABEL}>{label}</p>
      {children}
      {hint ? (
        <div className="hidden text-[9px] leading-snug text-muted-foreground/90 sm:block">
          {hint}
        </div>
      ) : null}
    </div>
  )
}

function LessonFormSection({
  label,
  htmlFor,
  isPopup,
  hint,
  children,
}: {
  label: string
  htmlFor?: string
  isPopup: boolean
  hint?: ReactNode
  children: ReactNode
}) {
  if (isPopup) {
    return (
      <PopupFormSection label={label} hint={hint}>
        {children}
      </PopupFormSection>
    )
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint}
    </div>
  )
}

function toTimeInputValue(value?: string | null) {
  if (!value) return ''
  return value.slice(0, 5)
}

function mergeMemberOptions(
  members: MemberOption[],
  lessons: Array<Lesson | null | undefined>,
): MemberOption[] {
  const map = new Map(members.map((m) => [m.id, m]))
  for (const item of lessons) {
    if (!item) continue
    if (item.member) {
      map.set(item.member.id, {
        id: item.member.id,
        name: item.member.name,
        sport: item.member.sport,
        age: item.member.age,
        birth_date: item.member.birth_date,
      })
      continue
    }
    if (item.member_id && !map.has(item.member_id)) {
      map.set(item.member_id, { id: item.member_id, name: '회원' })
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'ko'),
  )
}

function getLessonMemberId(lesson: Lesson | null | undefined) {
  if (!lesson) return ''
  return lesson.member_id || lesson.member?.id || ''
}

export function LessonCreateDialog({
  open,
  onOpenChange,
  draft = null,
  lesson = null,
  editSessionKey = null,
  members = [],
  instructors,
  defaultInstructorId = null,
  onSaved,
  onDeleted,
  onEditDraftChange,
  onResolvePersistedLesson,
  variant = 'dialog',
  anchor = null,
  sameSlotLessons = EMPTY_SLOT_LESSONS,
}: LessonCreateDialogProps) {
  const isEditing = Boolean(lesson)
  const isPopup = variant === 'popup'
  const touchFriendly = useTouchFriendlyLayout()
  const useAnchoredPopup = isPopup && !touchFriendly
  const isCompactForm = isPopup && !touchFriendly
  const popupRef = useRef<HTMLDivElement>(null)
  const initKeyRef = useRef<string | null>(null)
  const originalLessonDateRef = useRef('')
  const pendingEditUpdatesRef = useRef<Partial<LessonFormData> | null>(null)
  const [popupPosition, setPopupPosition] = useState<{ top: number; left: number; width: number }>({
    top: 80,
    left: 304,
    width: 272,
  })
  const [mounted, setMounted] = useState(false)
  const initialInstructorId = defaultInstructorId || AUTO_INSTRUCTOR_ID
  const [memberId, setMemberId] = useState('')
  const [entryText, setEntryText] = useState('')
  const [calendarDisplayText, setCalendarDisplayText] = useState('')
  const [instructorId, setInstructorId] = useState(initialInstructorId)
  const [lessonType, setLessonType] = useState('개인레슨')
  const [sessionPackageId, setSessionPackageId] = useState('')
  const [memberPackages, setMemberPackages] = useState<
    Array<{
      id: string
      total_sessions: number
      remaining_sessions: number
      note?: string | null
      is_active: boolean
      expires_at?: string | null
      created_at: string
      paid_at?: string | null
    }>
  >([])
  const [packagesLoading, setPackagesLoading] = useState(false)
  const [packagesError, setPackagesError] = useState(false)
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [date, setDate] = useState('')
  const [isAddingToSlot, setIsAddingToSlot] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const submittingRef = useRef(false)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => {
    if (!isLoading) submittingRef.current = false
  }, [isLoading])
  const [recurrencePattern, setRecurrencePattern] =
    useState<LessonRecurrencePattern>('none')
  const [recurrenceEndDate, setRecurrenceEndDate] = useState('')
  const [seriesGroupId, setSeriesGroupId] = useState<string | null>(null)
  const [saveScopeOpen, setSaveScopeOpen] = useState(false)
  const [deleteScopeOpen, setDeleteScopeOpen] = useState(false)
  const recurrenceUserEditedRef = useRef(false)
  const editDurationMinutesRef = useRef<number | null>(null)
  const resolvedLessonRef = useRef<Lesson | null>(null)

  useEffect(() => {
    if (lesson && !isOptimisticLessonId(lesson.id)) {
      resolvedLessonRef.current = lesson
    }
    if (!open) {
      resolvedLessonRef.current = null
    }
  }, [lesson, open])

  async function ensurePersistedLesson(): Promise<Lesson | null> {
    if (!lesson) return null
    if (!isOptimisticLessonId(lesson.id)) return lesson
    if (
      resolvedLessonRef.current &&
      !isOptimisticLessonId(resolvedLessonRef.current.id)
    ) {
      return resolvedLessonRef.current
    }
    if (!onResolvePersistedLesson) {
      toast.error('일정 저장 중입니다. 잠시 후 다시 시도해주세요.')
      return null
    }
    const persisted = await onResolvePersistedLesson(lesson)
    if (!persisted || isOptimisticLessonId(persisted.id)) {
      toast.error('일정 저장 중입니다. 잠시 후 다시 시도해주세요.')
      return null
    }
    resolvedLessonRef.current = persisted
    return persisted
  }

  const shouldPreserveEditDuration = useCallback(() => {
    if (!lesson) return false
    const referenceEnd = endTime || lesson.end_time
    return !isLessonScheduleEnded(date || lesson.lesson_date, referenceEnd)
  }, [lesson, date, endTime])

  const handleStartTimeChange = useCallback(
    (value: string) => {
      setStartTime(value)

      if (!shouldPreserveEditDuration() || editDurationMinutesRef.current == null) {
        return
      }

      const range = parseTimeRangeInput(value)
      if (range?.end) {
        setEndTime(range.end)
        const duration =
          parseTimeToMinutes(range.end) - parseTimeToMinutes(range.start)
        if (duration >= 15) {
          editDurationMinutesRef.current = duration
        }
        return
      }

      const normalized = parseSingleTimeToken(value)
      if (!normalized) return

      const shiftedEnd = shiftEndTimeByDuration(
        normalized,
        editDurationMinutesRef.current,
      )
      if (shiftedEnd) {
        setEndTime(shiftedEnd)
      }
    },
    [shouldPreserveEditDuration],
  )

  const handleEndTimeChange = useCallback(
    (value: string) => {
      setEndTime(value)

      if (!lesson || isLessonScheduleEnded(date || lesson.lesson_date, value)) {
        return
      }

      const startNorm = parseSingleTimeToken(startTime)
      const endNorm = parseSingleTimeToken(value)
      if (!startNorm || !endNorm) return

      const duration = parseTimeToMinutes(endNorm) - parseTimeToMinutes(startNorm)
      if (duration >= 15) {
        editDurationMinutesRef.current = duration
      }
    },
    [lesson, date, startTime],
  )

  function getActiveSeriesGroupId(targetLesson?: typeof lesson) {
    const raw =
      seriesGroupId ??
      resolveLessonRecurrence(targetLesson ?? lesson ?? {}).groupId
    if (!raw || raw.startsWith('slot:')) return null
    return raw
  }

  const memberOptions = useMemo(
    () => mergeMemberOptions(members, [lesson, ...sameSlotLessons]),
    [members, lesson, sameSlotLessons],
  )

  const slotAssignedMemberIds = useMemo(() => {
    const ids = new Set<string>()
    if (lesson) {
      const primaryId = getLessonMemberId(lesson)
      if (primaryId) ids.add(primaryId)
    }
    for (const item of sameSlotLessons) {
      const id = getLessonMemberId(item)
      if (id) ids.add(id)
    }
    return ids
  }, [lesson, sameSlotLessons])

  const calendarPlaceholder = useMemo(() => {
    if (lesson?.member) return getDefaultLessonCalendarLabel(lesson.member)
    if (memberId) {
      const member = memberOptions.find((m) => m.id === memberId)
      if (member) return formatMemberCalendarLabel(member)
    }
    return entryText.trim() || '이름(39축구)'
  }, [lesson?.member, memberId, memberOptions, entryText])

  const selectedMemberId = memberId

  const addModeDisabledMemberIds = useMemo(() => {
    if (!isAddingToSlot) return []
    return Array.from(slotAssignedMemberIds)
  }, [isAddingToSlot, slotAssignedMemberIds])

  const recurrencePreview = useMemo(() => {
    if (recurrencePattern === 'none') return null
    return formatRecurrencePreview(date, recurrencePattern, recurrenceEndDate, {
      editing: isEditing && !isAddingToSlot,
    })
  }, [recurrencePattern, recurrenceEndDate, date, isEditing, isAddingToSlot])

  const fixedLessonPayHint =
    isTrialLessonType(lessonType) && date
      ? formatTrialLessonPayHint(date)
      : isRunningLessonType(lessonType)
        ? formatRunningLessonPayHint()
        : isAthleticsClubLessonType(lessonType)
          ? '육상부 일정은 담당 강사 월 정산에 반영됩니다. (강사료 0원)'
          : null

  const linkedMemberId = memberId || getLessonMemberId(lesson)
  const selectablePackages = useMemo(
    () =>
      memberPackages.filter(
        (pkg) =>
          pkg.remaining_sessions > 0 ||
          isMonthlyPlanPackage(pkg.note) ||
          pkg.id === sessionPackageId,
      ),
    [memberPackages, sessionPackageId],
  )
  const sessionPackagePayload = useMemo(() => {
    if (!linkedMemberId) return undefined
    if (sessionPackageId) return sessionPackageId
    const picked = pickSessionPackageIdForDeduction(selectablePackages)
    return picked ?? undefined
  }, [linkedMemberId, sessionPackageId, selectablePackages])
  const linkedMemberLabel = useMemo(() => {
    if (lesson) return getLessonCalendarLabel(lesson)
    if (memberId) {
      const member = memberOptions.find((item) => item.id === memberId)
      if (member) return formatMemberCalendarLabel(member)
    }
    const trimmed = entryText.trim()
    return trimmed || null
  }, [lesson, memberId, memberOptions, entryText])

  const popupTitle = (
    <>
      <span className="font-medium text-muted-foreground">
        {isAddingToSlot ? '수업 추가' : '수업 수정'}
      </span>
      {!isAddingToSlot && linkedMemberLabel ? (
        <>
          <span className="text-muted-foreground/70"> · </span>
          {linkedMemberId ? (
            <Link
              href={`/dashboard/members/${linkedMemberId}`}
              className="font-semibold text-primary hover:underline"
              onClick={(event) => event.stopPropagation()}
            >
              {linkedMemberLabel}
            </Link>
          ) : (
            <span className="font-semibold text-primary">{linkedMemberLabel}</span>
          )}
        </>
      ) : null}
    </>
  )

  useEffect(() => {
    setMounted(true)
  }, [])

  useLayoutEffect(() => {
    if (!open || !useAnchoredPopup) return

    const base = anchor
      ? getLessonPopupPosition(anchor)
      : {
          top: 80,
          left: Math.max(12, (window.innerWidth - 272) / 2),
          width: Math.min(272, window.innerWidth - 24),
        }

    const el = popupRef.current
    if (!el) {
      setPopupPosition(base)
      return
    }

    let top = base.top
    const height = el.offsetHeight
    if (top + height > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - height - 12)
    }
    setPopupPosition({ top, left: base.left, width: base.width })
  }, [
    open,
    useAnchoredPopup,
    anchor,
    isAddingToSlot,
    lesson?.id,
    date,
    startTime,
    endTime,
    memberId,
    recurrencePattern,
    recurrenceEndDate,
  ])

  useEffect(() => {
    if (!open) {
      initKeyRef.current = null
      return
    }

    const initKey = editSessionKey
      ? `session:${editSessionKey}`
      : lesson
        ? `${lesson.id}:${sameSlotLessons.map((l) => l.id).join(',')}`
        : draft
          ? `${draft.date}:${draft.startTime}:${draft.endTime}`
          : 'create'

    if (initKeyRef.current === initKey) return
    initKeyRef.current = initKey
    recurrenceUserEditedRef.current = false

    if (lesson) {
      const primaryMemberId = getLessonMemberId(lesson)
      setMemberId(primaryMemberId)
      if (lesson.member) {
        setEntryText(
          lesson.member.name ||
            memberOptions.find((m) => m.id === primaryMemberId)?.name ||
            '',
        )
      } else {
        setEntryText(resolveLessonTitle(lesson) || '')
      }
      setInstructorId(lesson.instructor_id || initialInstructorId)
      setLessonType(normalizeLessonType(lesson.lesson_type))
      setSessionPackageId(lesson.session_package_id ?? '')
      setDate(lesson.lesson_date)
      setStartTime(toTimeInputValue(lesson.start_time))
      setEndTime(toTimeInputValue(lesson.end_time))
      editDurationMinutesRef.current = resolveLessonDurationMinutes(
        lesson.start_time,
        lesson.end_time,
      )
      const customTitle = resolveLessonTitle(lesson)
      setCalendarDisplayText(
        customTitle ??
          (lesson.member ? formatMemberCalendarLabel(lesson.member) : ''),
      )
      originalLessonDateRef.current = lesson.lesson_date
      const recurrence = resolveLessonRecurrence(lesson)
      setSeriesGroupId(recurrence.groupId)
      setRecurrencePattern(recurrence.pattern)
      setRecurrenceEndDate(
        defaultRecurrenceEndDate(lesson.lesson_date, recurrence.pattern),
      )
      // 낙관적 ID는 서버 조회 스킵 — 실ID로 바뀐 뒤 별도 effect에서 조회
      if (!isOptimisticLessonId(lesson.id)) {
        void getLessonRecurrenceInfo(lesson.id).then((info) => {
          if (!info || initKeyRef.current !== initKey) return
          const safeGroupId =
            info.groupId && !info.groupId.startsWith('slot:')
              ? info.groupId
              : null
          setSeriesGroupId(safeGroupId)
          if (!recurrenceUserEditedRef.current) {
            setRecurrencePattern(info.pattern === 'none' ? 'none' : info.pattern)
          }
          if (
            info.endDate &&
            info.pattern !== 'none' &&
            !isOpenEndedRecurrencePattern(info.pattern) &&
            !recurrenceUserEditedRef.current
          ) {
            setRecurrenceEndDate(info.endDate)
          }
          if (info.pattern === 'none' && !recurrenceUserEditedRef.current) {
            setRecurrenceEndDate('')
          }
        })
      }
      return
    }

    if (draft) {
      setMemberId('')
      setEntryText('')
      setCalendarDisplayText('')
      setInstructorId(initialInstructorId)
      setLessonType('개인레슨')
      setSessionPackageId('')
      setDate(draft.date)
      setStartTime(draft.startTime)
      setEndTime('')
      editDurationMinutesRef.current = null
      setIsAddingToSlot(false)
      setSeriesGroupId(null)
      setRecurrencePattern('none')
      setRecurrenceEndDate('')
      return
    }

    // 신규 등록 — 이전 폼의 반복 설정을 절대 이어받지 않음
    setMemberId('')
    setEntryText('')
    setCalendarDisplayText('')
    setInstructorId(initialInstructorId)
    setLessonType('개인레슨')
    setSessionPackageId('')
    setDate('')
    setStartTime('')
    setEndTime('')
    editDurationMinutesRef.current = null
    setIsAddingToSlot(false)
    setSeriesGroupId(null)
    setRecurrencePattern('none')
    setRecurrenceEndDate('')
  }, [open, lesson, draft, sameSlotLessons, initialInstructorId, editSessionKey])

  // 낙관적 → 실ID 치환 후 반복 정보만 백그라운드 조회 (폼 필드는 유지)
  useEffect(() => {
    if (!open || !lesson || isOptimisticLessonId(lesson.id)) return
    if (recurrenceUserEditedRef.current) return

    let cancelled = false
    void getLessonRecurrenceInfo(lesson.id).then((info) => {
      if (cancelled || !info || recurrenceUserEditedRef.current) return
      const safeGroupId =
        info.groupId && !info.groupId.startsWith('slot:')
          ? info.groupId
          : null
      setSeriesGroupId(safeGroupId)
      if (!recurrenceUserEditedRef.current) {
        setRecurrencePattern(info.pattern === 'none' ? 'none' : info.pattern)
      }
      if (
        info.endDate &&
        info.pattern !== 'none' &&
        !isOpenEndedRecurrencePattern(info.pattern) &&
        !recurrenceUserEditedRef.current
      ) {
        setRecurrenceEndDate(info.endDate)
      }
    })
    return () => {
      cancelled = true
    }
  }, [open, lesson?.id])

  useEffect(() => {
    if (!open || recurrencePattern === 'none') return
    if (!date) return
    if (isOpenEndedRecurrencePattern(recurrencePattern)) {
      if (recurrenceEndDate) setRecurrenceEndDate('')
      return
    }
    if (!recurrenceEndDate || recurrenceEndDate < date) {
      setRecurrenceEndDate(defaultRecurrenceEndDate(date, recurrencePattern))
    }
  }, [open, recurrencePattern, date, recurrenceEndDate])

  useEffect(() => {
    if (!open || !isEditing || !onEditDraftChange) return
    onEditDraftChange({ instructorId })
  }, [open, isEditing, instructorId, onEditDraftChange])

  const packagesMemberIdRef = useRef('')

  useEffect(() => {
    if (!open || !linkedMemberId) {
      if (!linkedMemberId) {
        setMemberPackages([])
        setPackagesLoading(false)
        packagesMemberIdRef.current = ''
      }
      return
    }

    let cancelled = false
    const cached = peekMemberSessionPackages(linkedMemberId)
    const sameMember = packagesMemberIdRef.current === linkedMemberId

    if (cached) {
      packagesMemberIdRef.current = linkedMemberId
      setMemberPackages(cached)
      setPackagesLoading(false)
      setPackagesError(false)
    } else {
      // 다른 회원의 수업권 목록이 남아 다른 회원 수업권이 연결되는 일을 막는다.
      if (!sameMember) {
        setMemberPackages([])
        setSessionPackageId((current) =>
          current && selectablePackages.some((pkg) => pkg.id === current) ? current : '',
        )
      }
      setPackagesLoading(true)
      setPackagesError(false)
    }

    void loadMemberSessionPackages(linkedMemberId)
      .then((data) => {
        if (cancelled) return
        packagesMemberIdRef.current = linkedMemberId
        setMemberPackages(data)
        setPackagesError(false)
      })
      .catch((error) => {
        if (cancelled) return
        // 실패 시 목록을 비우지 않음 — '등록된 수업권 없음' 오표시 방지
        console.error('session packages picker', error)
        setPackagesError(true)
      })
      .finally(() => {
        if (!cancelled) setPackagesLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, linkedMemberId])

  const prevPackageSyncRef = useRef({
    memberId: '',
    instructorId: '',
  })

  useEffect(() => {
    if (!open || !linkedMemberId || selectablePackages.length === 0) return

    const memberChanged = prevPackageSyncRef.current.memberId !== linkedMemberId
    const instructorChanged =
      prevPackageSyncRef.current.instructorId !== instructorId
    prevPackageSyncRef.current = {
      memberId: linkedMemberId,
      instructorId,
    }

    if (!memberChanged && !instructorChanged) return

    // 이미 선택된 수업권이 목록에 있으면 유지 (수정 시 덮어쓰기 방지)
    setSessionPackageId((current) => {
      if (current && selectablePackages.some((pkg) => pkg.id === current)) {
        return current
      }
      return pickSessionPackageIdForDeduction(selectablePackages) ?? ''
    })
  }, [open, linkedMemberId, instructorId, selectablePackages])

  useEffect(() => {
    if (!open || !useAnchoredPopup) return

    function handlePointerDown(e: PointerEvent) {
      const target = e.target as Element
      if (popupRef.current?.contains(target)) return
      if (target.closest('[data-lesson-edit-popup]')) return
      if (target.closest('[data-radix-popper-content-wrapper]')) return
      if (target.closest('[data-slot="popover-content"]')) return
      if (target.closest('[data-slot="select-content"]')) return
      if (target.closest('[role="listbox"]')) return
      if (target.closest('[role="dialog"], [role="alertdialog"]')) return
      if (saveScopeOpen || deleteScopeOpen) return
      // capture 단계에서 검사 — Radix가 Select를 닫기 전에 열림 상태를 확인
      if (isLessonEditFloatingUIOpen()) return
      handleOpenChange(false)
    }

    window.addEventListener('pointerdown', handlePointerDown, true)
    return () => window.removeEventListener('pointerdown', handlePointerDown, true)
  }, [open, useAnchoredPopup, saveScopeOpen, deleteScopeOpen])

  function handleMemberChange(
    nextMemberId: string,
    picked?: MemberOption,
  ) {
    setMemberId(nextMemberId)
    if (!nextMemberId) return

    const member =
      picked ??
      memberOptions.find((m) => m.id === nextMemberId) ??
      (lesson?.member?.id === nextMemberId ? lesson.member : undefined) ??
      sameSlotLessons.find((l) => getLessonMemberId(l) === nextMemberId)?.member

    if (member) {
      setCalendarDisplayText(formatMemberCalendarLabel(member))
      setEntryText(member.name)
      touchMemberRecent({ id: member.id, name: member.name })
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next && (isLoading || isDeleting)) return
    if (!next) {
      submittingRef.current = false
      initKeyRef.current = null
      setMemberId('')
      setEntryText('')
      setCalendarDisplayText('')
      setInstructorId(initialInstructorId)
      setLessonType('개인레슨')
      setStartTime('')
      setEndTime('')
      setDate('')
      setIsAddingToSlot(false)
      setRecurrencePattern('none')
      setRecurrenceEndDate('')
      setSaveScopeOpen(false)
      setDeleteScopeOpen(false)
      setIsLoading(false)
      setIsDeleting(false)
      pendingEditUpdatesRef.current = null
    }
    onOpenChange(next)
  }

  function validateRecurrenceSelection() {
    if (recurrencePattern === 'none') return true
    if (isOpenEndedRecurrencePattern(recurrencePattern)) return true
    if (!recurrenceEndDate) {
      toast.error('반복 종료 날짜를 선택해주세요.')
      return false
    }
    if (recurrenceEndDate < date) {
      toast.error('반복 종료 날짜는 시작 날짜 이후여야 합니다.')
      return false
    }
    return true
  }

  function validateLessonIdentityForRecurrence() {
    const resolvedMemberId = memberId || getLessonMemberId(lesson)
    const resolvedTitle =
      calendarDisplayText.trim() || entryText.trim() || resolveLessonTitle(lesson)
    if (!resolvedMemberId && !resolvedTitle) {
      toast.error('반복 등록 전 회원을 선택하거나 이름을 입력해주세요.')
      return false
    }
    return true
  }

  function getResolvedRecurrenceEndDate() {
    return resolveRecurrenceEndDate(date, recurrencePattern, recurrenceEndDate)
  }

  async function saveNewLessons(
    schedulePayload: {
      instructor_id: string | undefined
      lesson_date: string
      start_time: string | undefined
      end_time: string | undefined
      lesson_type: string
    },
    identityPayload: {
      member_id: string | null
      title: string | null
      session_package_id?: string
    },
    successLabel: string,
    options?: { forceNoRecurrence?: boolean },
  ) {
    const useRecurrence =
      !options?.forceNoRecurrence && recurrencePattern !== 'none'

    if (useRecurrence) {
      if (!validateLessonIdentityForRecurrence()) {
        setIsLoading(false)
        return
      }
      if (!validateRecurrenceSelection()) {
        setIsLoading(false)
        return
      }

      const result = await createRecurringLessons(
        {
          ...schedulePayload,
          ...identityPayload,
          preserve_title_identity:
            !identityPayload.member_id && Boolean(identityPayload.title),
        },
        {
          pattern: recurrencePattern,
          endDate: getResolvedRecurrenceEndDate(),
          recurrencePattern,
        },
      )

      if (
        result.error ||
        (!result.data?.length && !(result.createdCount ?? 0) && !(result.linkedCount ?? 0))
      ) {
        setIsLoading(false)
        toast.error('반복 수업 등록 실패', {
          description:
            result.error ?? '저장 결과를 확인하지 못했습니다. 새로고침 후 다시 확인해 주세요.',
        })
        return
      }

      result.data?.forEach((item) => onSaved(item))
      showSaveWarning(result.warning)

      setIsLoading(false)
      const created = result.createdCount ?? 0
      const linked = result.linkedCount ?? 0
      if (linked > 0 && created > 0) {
        toast.success(`${created}개 등록, ${linked}개 기존 일정 연결`)
      } else if (linked > 0) {
        toast.success(`${linked}개 기존 일정을 반복 시리즈에 연결했습니다.`)
      } else if (result.data?.length) {
        toast.success(
          `${getRecurrenceDisplayLabel(recurrencePattern) ?? '반복'} 일정이 등록되었습니다.`,
        )
      } else {
        toast.success(successLabel)
      }
      handleOpenChange(false)
      return
    }

    const result = await createLesson({
      ...schedulePayload,
      ...identityPayload,
      recurrence_pattern: 'none',
      recurrence_group_id: null,
      preserve_title_identity:
        !identityPayload.member_id && Boolean(identityPayload.title),
    })

    if (result.error || !result.data) {
      setIsLoading(false)
      toast.error('수업 등록 실패', {
        description:
          result.error ?? '저장 결과를 확인하지 못했습니다. 새로고침 후 다시 확인해 주세요.',
      })
      return
    }

    onSaved(result.data)
    showSaveWarning(result.warning)

    setIsLoading(false)
    toast.success(successLabel)
    handleOpenChange(false)
  }

  function handleAddAnotherMember() {
    if (!lesson) return
    setIsAddingToSlot(true)
    setMemberId('')
    setEntryText('')
    setCalendarDisplayText('')
    setInstructorId(lesson.instructor_id || initialInstructorId)
    // 같은 슬롯에 추가하는 수업은 반복을 상속하지 않음
    recurrenceUserEditedRef.current = true
    setSeriesGroupId(null)
    setRecurrencePattern('none')
    setRecurrenceEndDate('')
  }

  async function handleDeleteRequest() {
    if (!isEditing || !lesson || isDeleting || isLoading) return

    const hasSeries =
      isPersistedRecurringLesson(lesson) ||
      (Boolean(getActiveSeriesGroupId()) && recurrencePattern !== 'none')

    if (hasSeries) {
      setDeleteScopeOpen(true)
      return
    }

    const name = getLessonCalendarLabel(lesson)
    if (!window.confirm(`${name} 수업을 삭제할까요?`)) return
    void executeDelete('single')
  }

  async function executeDelete(scope: LessonSeriesScope) {
    if (!lesson) return

    setDeleteScopeOpen(false)

    const target = await ensurePersistedLesson()
    if (!target) return

    // 시리즈 앵커는 폼에서 바꾼 날짜가 아니라 원래 발생일 기준
    const seriesAnchorDate =
      originalLessonDateRef.current || target.lesson_date

    // 단일 일정은 서버 기다리지 않고 즉시 닫고 목록에서 제거
    const canOptimisticSingle =
      scope === 'single' &&
      !isPersistedRecurringLesson(target) &&
      !parseVirtualLessonId(target.id)

    if (canOptimisticSingle) {
      onDeleted?.([target.id], {
        scope,
        anchorDate: seriesAnchorDate,
      })
      toast.success('수업이 삭제되었습니다.')
      handleOpenChange(false)

      void deleteLessonsInSeries(target.id, scope, seriesAnchorDate).then((result) => {
        if (!result.error || result.error.includes('찾을 수 없습니다')) return

        // 서버 삭제 실패 시 캘린더에 다시 복구 (멘트만 나오고 실제론 안 지워진 상태 방지)
        onSaved(target)
        toast.error('수업 삭제 실패', {
          description: `${result.error} 일정을 다시 표시했습니다. 잠시 후 다시 시도해주세요.`,
        })
      })
      return
    }

    setIsDeleting(true)

    try {
      const result = await deleteLessonsInSeries(
        target.id,
        scope,
        seriesAnchorDate,
      )

      if (result.error) {
        if (result.error.includes('찾을 수 없습니다')) {
          onDeleted?.([target.id])
          toast.info('이미 삭제되었거나 목록에 없는 수업입니다.', {
            description: '캘린더에서 제거했습니다.',
          })
          handleOpenChange(false)
          return
        }
        toast.error('수업 삭제 실패', { description: result.error })
        return
      }

      const deletedIds = result.deletedIds ?? []
      if (deletedIds.length === 0) {
        if (scope === 'future') {
          onDeleted?.([target.id], {
            scope,
            anchorDate: seriesAnchorDate,
          })
          toast.success('이후 반복 일정이 삭제되었습니다.')
          handleOpenChange(false)
          return
        }
        toast.error('수업 삭제 실패', {
          description:
            '삭제된 수업이 없습니다. Supabase에서 supabase/fix-lessons-recurrence-delete.sql 을 실행했는지 확인하거나, 새로고침 후 다시 시도해주세요.',
        })
        return
      }

      onDeleted?.(deletedIds, {
        scope,
        anchorDate: seriesAnchorDate,
      })
      toast.success(
        scope === 'all'
          ? '반복 일정이 삭제되었습니다.'
          : scope === 'future'
            ? '이후 반복 일정이 삭제되었습니다.'
            : deletedIds.length > 1
              ? `${deletedIds.length}개 수업이 삭제되었습니다.`
              : '수업이 삭제되었습니다.',
      )
      handleOpenChange(false)
    } catch (error) {
      console.error('executeDelete:', error)
      toast.error('수업 삭제 실패', {
        description: '서버 요청 중 오류가 발생했습니다. 새로고침 후 다시 시도해주세요.',
      })
    } finally {
      setIsDeleting(false)
    }
  }

  async function executeEditSave(
    scope: LessonSeriesScope,
    updates: Partial<LessonFormData>,
  ) {
    if (!lesson) return

    setIsLoading(true)
    setSaveScopeOpen(false)

    const target = await ensurePersistedLesson()
    if (!target) {
      setIsLoading(false)
      return
    }

    const persistedRecurrence = isPersistedRecurringLesson(target)
    const hasRecurringContext =
      persistedRecurrence || Boolean(getActiveSeriesGroupId())

    // 시리즈 앵커는 원래 발생일. 새 날짜는 updates.lesson_date 로만 전달
    const anchorDate =
      originalLessonDateRef.current || target.lesson_date

    if (recurrencePattern === 'none' && hasRecurringContext) {
      const result = await removeLessonRecurrence(target.id, scope, anchorDate, updates)

      if (result.error) {
        setIsLoading(false)
        toast.error('반복 해제 실패', { description: result.error })
        return
      }

      if (
        result.error ||
        (!result.data?.length && (result.deletedIds?.length ?? 0) === 0)
      ) {
        setIsLoading(false)
        toast.error('반복 해제 실패', {
          description:
            result.error ?? '저장 결과를 확인하지 못했습니다. 새로고침 후 다시 확인해 주세요.',
        })
        return
      }

      const saved = result.data ?? []
      const savedIds = new Set(saved.map((item) => item.id))
      saved.forEach((item) => onSaved(item))
      const deletedIds = new Set(result.deletedIds ?? [])
      deletedIds.add(target.id)
      const removeIds = [...deletedIds].filter((id) => !savedIds.has(id))
      if (removeIds.length) onDeleted?.(removeIds)

      setIsLoading(false)
      toast.success('반복이 해제되었습니다.')
      handleOpenChange(false)
      return
    }

    if (recurrencePattern !== 'none' && !persistedRecurrence) {
      if (!validateLessonIdentityForRecurrence()) {
        setIsLoading(false)
        return
      }
      if (!validateRecurrenceSelection()) {
        setIsLoading(false)
        return
      }

      const result = await convertLessonToRecurringSeries(
        target.id,
        scope,
        anchorDate,
        updates,
        recurrencePattern,
        isOpenEndedRecurrencePattern(recurrencePattern)
          ? null
          : resolveRecurrenceEndDate(date, recurrencePattern, recurrenceEndDate),
      )

      if (
        result.error ||
        (!result.data?.length && (result.deletedIds?.length ?? 0) === 0)
      ) {
        setIsLoading(false)
        toast.error('반복 일정 등록 실패', {
          description:
            result.error ?? '저장 결과를 확인하지 못했습니다. 새로고침 후 다시 확인해 주세요.',
        })
        return
      }

      const saved = result.data ?? []
      const savedIds = new Set(saved.map((item) => item.id))
      saved.forEach((item) => onSaved(item))
      const removeIds = (result.deletedIds ?? []).filter((id) => !savedIds.has(id))
      if (removeIds.length) onDeleted?.(removeIds)

      setIsLoading(false)
      toast.success(
        `${getRecurrenceDisplayLabel(recurrencePattern) ?? '반복'} 일정으로 등록되었습니다.`,
      )
      handleOpenChange(false)
      return
    }

    if (recurrencePattern === 'none') {
      const result = await updateLesson(target.id, {
        ...updates,
        recurrence_pattern: 'none',
        recurrence_group_id: null,
      })

      if (result.error || !result.data) {
        setIsLoading(false)
        toast.error('수업 수정 실패', {
          description:
            result.error ?? '저장 결과를 확인하지 못했습니다. 새로고침 후 다시 확인해 주세요.',
        })
        return
      }

      onSaved(result.data)
      showSaveWarning(result.warning)
      setIsLoading(false)
      toast.success('수업이 수정되었습니다.')
      handleOpenChange(false)
      return
    }

    const result = await updateLessonSeries(target.id, updates, scope, anchorDate)

    if (result.error) {
      setIsLoading(false)
      toast.error('수업 수정 실패', { description: result.error })
      return
    }

    const saved = result.data ?? []
    if (saved.length === 0) {
      setIsLoading(false)
      toast.error('수업 수정 실패', {
        description: '변경이 저장되지 않았습니다. 새로고침 후 다시 시도해주세요.',
      })
      return
    }

    const savedIds = new Set(saved.map((item) => item.id))
    saved.forEach((item) => onSaved(item))
    const removeIds = (result.deletedIds ?? []).filter((id) => !savedIds.has(id))
    if (removeIds.length) onDeleted?.(removeIds)
    showSaveWarning(result.warning)

    setIsLoading(false)

    if (saved.length > 1) {
      toast.success(`${saved.length}개 수업이 수정되었습니다.`)
    } else {
      toast.success('수업이 수정되었습니다.')
    }

    handleOpenChange(false)
  }

  useEffect(() => {
    if (!open) return

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (deleteScopeOpen) {
          setDeleteScopeOpen(false)
          return
        }
        handleOpenChange(false)
        return
      }

      if (e.key !== 'Delete' || !isEditing || !lesson || isAddingToSlot) return

      const target = e.target as HTMLElement
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable ||
        target.closest('[role="combobox"]') ||
        target.closest('[role="listbox"]')
      ) {
        return
      }
      e.preventDefault()
      void handleDeleteRequest()
    }

    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [open, isEditing, lesson?.id, isAddingToSlot, deleteScopeOpen])

  function showSaveWarning(warning?: string) {
    if (warning) {
      toast.warning('DB 마이그레이션 필요', { description: warning })
    }
  }

  async function resolveSubmitMemberId(
    initialMemberId: string,
  ): Promise<string | null> {
    return initialMemberId || null
  }

  async function handleSubmit(e: React.FormEvent) {
    try {
      await runHandleSubmit(e)
    } catch (error) {
      console.error('LessonCreateDialog submit:', error)
      submittingRef.current = false
      setIsLoading(false)
      toast.error('저장 실패', {
        description: '서버 요청 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
      })
    }
  }

  async function runHandleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submittingRef.current || isLoading) return
    const trimmedCalendar = calendarDisplayText.trim()
    if (!date) {
      toast.error('날짜를 선택해주세요.')
      return
    }

    submittingRef.current = true
    setIsLoading(true)

    const submitMemberId = await resolveSubmitMemberId(memberId)

    const resolvedMember =
      memberOptions.find((m) => m.id === submitMemberId) ??
      lesson?.member ??
      null
    const autoLabel = submitMemberId
      ? formatMemberCalendarLabel(resolvedMember)
      : entryText.trim()
    const submitTitle = trimmedCalendar
      ? trimmedCalendar === autoLabel && submitMemberId
        ? null
        : trimmedCalendar
      : submitMemberId
        ? null
        : entryText.trim() || null
    if (!submitMemberId && !submitTitle) {
      setIsLoading(false)
      toast.error('이름을 입력해주세요.')
      return
    }

    if (
      !isEditing &&
      !isAddingToSlot &&
      submitMemberId &&
      sameSlotLessons.some((item) => getLessonMemberId(item) === submitMemberId)
    ) {
      setIsLoading(false)
      toast.error('이미 같은 시간에 배정된 회원입니다.')
      return
    }

    const schedulePayload = {
      lesson_date: date,
      start_time: startTime || undefined,
      end_time: endTime || undefined,
      lesson_type: lessonType,
      instructor_id: normalizePrimaryInstructorId(instructorId),
    }

    const identityPayload = {
      member_id: submitMemberId,
      title: submitTitle,
      ...(sessionPackagePayload ? { session_package_id: sessionPackagePayload } : {}),
    }

    if (isAddingToSlot && lesson) {
      if (submitMemberId && slotAssignedMemberIds.has(submitMemberId)) {
        setIsLoading(false)
        toast.error('이미 같은 시간에 배정된 회원입니다.')
        return
      }

      // 슬롯 추가·신규 등록은 반복 설정 없이 단일 수업만 생성
      recurrenceUserEditedRef.current = true
      setRecurrencePattern('none')
      await saveNewLessons(schedulePayload, identityPayload, '수업이 추가되었습니다.', {
        forceNoRecurrence: true,
      })
      return
    }

    if (isEditing && lesson) {
      const updates: Partial<LessonFormData> = {
        ...schedulePayload,
        ...identityPayload,
        instructor_id: normalizePrimaryInstructorId(instructorId) || undefined,
        recurrence_pattern: recurrencePattern,
      }

      if (recurrencePattern !== 'none' && !validateRecurrenceSelection()) {
        setIsLoading(false)
        return
      }

      const hasRecurringContext =
        isPersistedRecurringLesson(lesson) || Boolean(getActiveSeriesGroupId())

      if (hasRecurringContext && recurrencePattern === 'none') {
        await executeEditSave('all', updates)
        return
      }

      if (hasRecurringContext) {
        pendingEditUpdatesRef.current = updates
        setIsLoading(false)
        setSaveScopeOpen(true)
        return
      }

      if (recurrencePattern !== 'none') {
        setIsLoading(false)
        await executeEditSave('all', updates)
        return
      }

      const target = await ensurePersistedLesson()
      if (!target) {
        setIsLoading(false)
        return
      }

      const primaryResult = await updateLesson(target.id, updates)

      if (primaryResult.error || !primaryResult.data) {
        setIsLoading(false)
        toast.error('수업 수정 실패', {
          description:
            primaryResult.error ?? '저장 결과를 확인하지 못했습니다. 새로고침 후 다시 확인해 주세요.',
        })
        return
      }

      onSaved(primaryResult.data)
      showSaveWarning(primaryResult.warning)

      setIsLoading(false)
      toast.success('수업이 수정되었습니다.')
      handleOpenChange(false)
      return
    }

    await saveNewLessons(schedulePayload, identityPayload, '수업이 등록되었습니다.')
  }

  const formFields = (
    <>
      {isEditing && (linkedMemberId || getLessonMemberId(lesson)) ? (
        <CoachBriefingCard
          memberId={linkedMemberId || getLessonMemberId(lesson)}
          className="mb-1"
          collapsible
        >
          {lesson ? (
            <LessonAftercareButton
              memberId={linkedMemberId || getLessonMemberId(lesson)}
              memberName={
                memberOptions.find(
                  (item) => item.id === (linkedMemberId || getLessonMemberId(lesson)),
                )?.name ||
                lesson.member?.name ||
                '회원'
              }
              lessonId={lesson.id}
              lessonDate={lesson.lesson_date}
              lessonType={lesson.lesson_type}
              startTime={lesson.start_time}
              sport={
                memberOptions.find(
                  (item) => item.id === (linkedMemberId || getLessonMemberId(lesson)),
                )?.sport ?? lesson.member?.sport
              }
            />
          ) : null}
        </CoachBriefingCard>
      ) : null}
      <div className="space-y-1">
        <div className="grid grid-cols-[3fr_2fr] gap-2">
          <div className={cn('min-w-0', isCompactForm ? POPUP_SECTION : 'space-y-1.5')}>
            {isCompactForm ? (
              <p className="text-xs font-medium text-muted-foreground">날짜</p>
            ) : (
              <Label htmlFor="lesson-date" className="text-xs">
                날짜
              </Label>
            )}
            <KoreanDatePicker
              id="lesson-date"
              value={date}
              onChange={setDate}
              placeholder="날짜 선택"
              compact={isCompactForm}
              className={cn('w-full min-w-0', isCompactForm && POPUP_INPUT_VALUE)}
            />
          </div>
          <div className={cn('min-w-0', isCompactForm ? POPUP_SECTION : 'space-y-1.5')}>
            {isCompactForm ? (
              <p className="text-xs font-medium text-muted-foreground">반복</p>
            ) : (
              <Label className="text-xs">반복</Label>
            )}
            {isAddingToSlot ? (
              <p
                className={cn(
                  'truncate font-medium text-foreground',
                  isCompactForm ? 'text-xs' : 'text-sm',
                )}
              >
                반복 없음
              </p>
            ) : (
              <Select
                value={recurrencePattern}
                onValueChange={(value) => {
                  const next = value as LessonRecurrencePattern
                  recurrenceUserEditedRef.current = true
                  setRecurrencePattern(next)
                  setRecurrenceEndDate(defaultRecurrenceEndDate(date, next))
                }}
              >
                <SelectTrigger
                  className={cn(
                    'w-full min-w-0 truncate',
                    isCompactForm &&
                      'h-7 border-0 bg-transparent px-0 text-xs font-semibold shadow-none',
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LESSON_RECURRENCE_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>
        {isAddingToSlot ? (
          <p className="text-[11px] text-muted-foreground">
            같은 시간에 추가하는 수업은 반복 없이 한 번만 등록됩니다.
          </p>
        ) : null}
        {!isAddingToSlot && recurrencePattern !== 'none' ? (
          <div className="space-y-1">
            {isOpenEndedRecurrencePattern(recurrencePattern) ? (
              <p className="text-[11px] text-muted-foreground">
                삭제할 때까지 같은 시간·강사로 계속 반복됩니다.
              </p>
            ) : (
              <div className="min-w-0 space-y-1">
                <Label htmlFor="recurrence-end-date" className="text-xs">
                  반복 종료
                </Label>
                <KoreanDatePicker
                  id="recurrence-end-date"
                  value={recurrenceEndDate}
                  onChange={setRecurrenceEndDate}
                  placeholder="종료 날짜"
                  compact={isCompactForm}
                  className={cn('w-full min-w-0', isCompactForm && POPUP_INPUT_VALUE)}
                />
              </div>
            )}
            {recurrencePreview ? (
              <p className="text-[11px] font-medium text-primary">
                {recurrencePreview}
              </p>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                {isEditing && !isAddingToSlot
                  ? '이 수업을 수정한 뒤 이후 일정을 추가합니다.'
                  : '같은 시간·강사로 반복 등록됩니다.'}
              </p>
            )}
          </div>
        ) : null}
      </div>

      <LessonFormSection label="시작 / 종료" isPopup={isCompactForm}>
        {isCompactForm ? (
          <div className="grid grid-cols-2 gap-2">
            <SimpleTimeRangeInput
              startId="start-time"
              endId="end-time"
              startValue={startTime}
              endValue={endTime}
              onStartChange={handleStartTimeChange}
              onEndChange={handleEndTimeChange}
              calendarStartTime={draft?.startTime ?? null}
              endPlaceholder={draft?.endTime || '19:30'}
              compact={isCompactForm}
              className="col-span-2 [&_input]:h-7 [&_input]:border-0 [&_input]:bg-transparent [&_input]:px-0 [&_input]:text-xs [&_input]:font-semibold [&_input]:shadow-none [&_input]:focus-visible:ring-0"
            />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Label htmlFor="start-time">시작</Label>
              <Label htmlFor="end-time">종료</Label>
            </div>
            <SimpleTimeRangeInput
              startId="start-time"
              endId="end-time"
              startValue={startTime}
              endValue={endTime}
              onStartChange={handleStartTimeChange}
              onEndChange={handleEndTimeChange}
              calendarStartTime={draft?.startTime ?? null}
              endPlaceholder={draft?.endTime || '19:30'}
              compact={isCompactForm}
            />
            <p className="text-xs text-muted-foreground">
              예: 18:00~19:30 (시작 칸에 한 번에 입력 가능)
            </p>
          </>
        )}
      </LessonFormSection>

      <LessonFormSection label="회원 연결" isPopup={isCompactForm}>
        <MemberSearchSelect
          key={
            isAddingToSlot
              ? `add-${lesson?.id}`
              : isEditing
                ? `edit-${lesson?.id}`
                : 'create'
          }
          value={selectedMemberId}
          onValueChange={handleMemberChange}
          inputValue={entryText}
          onInputValueChange={setEntryText}
          members={memberOptions}
          placeholder="이름 입력 또는 검색"
          disabledIds={addModeDisabledMemberIds}
          compact={isCompactForm}
          allowFreeText
          inlineSearch
          enableRecentSearches
          onSearchMembers={searchMembersForPicker}
          className={
            isCompactForm
              ? '[&_input]:h-7 [&_input]:border-0 [&_input]:bg-transparent [&_input]:pl-7 [&_input]:text-xs [&_input]:font-semibold [&_input]:shadow-none [&_input]:focus-visible:ring-0'
              : undefined
          }
        />
        <p className="text-[11px] text-muted-foreground">
          등록된 회원이 아니어도 이름을 입력해 캘린더 일정으로 추가할 수 있습니다.
        </p>
      </LessonFormSection>

      <LessonFormSection
        label="캘린더 표시"
        htmlFor="calendar-display"
        isPopup={isCompactForm}
        hint={
          isCompactForm ? null : (
            <p className="text-[11px] text-muted-foreground">
              비우면 회원 정보로 자동 표시 · 예: {calendarPlaceholder}
            </p>
          )
        }
      >
        <Input
          id="calendar-display"
          value={calendarDisplayText}
          onChange={(e) => setCalendarDisplayText(e.target.value)}
          placeholder={calendarPlaceholder}
          className={isCompactForm ? POPUP_INPUT_VALUE : undefined}
        />
      </LessonFormSection>

      <div className={cn('grid gap-2', linkedMemberId ? 'grid-cols-3' : 'grid-cols-2')}>
        <div className={cn('min-w-0', isCompactForm ? POPUP_SECTION : 'space-y-1.5')}>
          <InstructorSelectField
            id="lesson-instructor"
            label="강사"
            value={instructorId}
            onChange={setInstructorId}
            instructors={instructors}
            compact={isCompactForm}
            triggerShowDot={false}
            className="min-w-0"
            labelClassName="text-xs"
            triggerClassName={cn(
              'w-full min-w-0 truncate',
              isCompactForm
                ? 'h-7 border-0 bg-transparent px-0 text-xs font-semibold shadow-none'
                : 'gap-1 px-2 text-xs',
            )}
          />
        </div>
        <div className={cn('min-w-0', isCompactForm ? POPUP_SECTION : 'space-y-1.5')}>
          {isCompactForm ? (
            <p className="text-xs font-medium text-muted-foreground">수업 유형</p>
          ) : (
            <Label className="text-xs">수업 유형</Label>
          )}
          <Select value={lessonType} onValueChange={setLessonType}>
            <SelectTrigger
              className={cn(
                'w-full min-w-0 truncate',
                isCompactForm
                  ? 'h-7 border-0 bg-transparent px-0 text-xs font-semibold shadow-none'
                  : 'gap-1 px-2 text-xs',
              )}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LESSON_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {getLessonTypeShortLabel(t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {linkedMemberId ? (
          <div className={cn('min-w-0', isCompactForm ? POPUP_SECTION : 'space-y-1.5')}>
            {isCompactForm ? (
              <p className="text-xs font-medium text-muted-foreground">수업권</p>
            ) : (
              <Label htmlFor="lesson-session-package" className="text-xs">
                수업권
              </Label>
            )}
            <Select
              value={sessionPackageId || 'auto'}
              onValueChange={(value) =>
                setSessionPackageId(value === 'auto' ? '' : value)
              }
              disabled={
                !packagesLoading &&
                !packagesError &&
                selectablePackages.length === 0 &&
                !sessionPackageId
              }
            >
              <SelectTrigger
                id="lesson-session-package"
                className={cn(
                  'w-full min-w-0 truncate',
                  isCompactForm
                    ? 'h-7 border-0 bg-transparent px-0 text-xs font-semibold shadow-none'
                    : 'gap-1 px-2 text-xs',
                )}
              >
                <SelectValue
                  placeholder={
                    selectablePackages.length === 0 && !sessionPackageId
                      ? packagesLoading
                        ? '불러오는 중…'
                        : packagesError
                          ? '미연결로 저장'
                          : '수업권 선택'
                      : '수업권 선택'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {sessionPackageId &&
                !selectablePackages.some((pkg) => pkg.id === sessionPackageId) ? (
                  <SelectItem value={sessionPackageId}>연결 수업권</SelectItem>
                ) : null}
                {selectablePackages.map((pkg) => (
                  <SelectItem key={pkg.id} value={pkg.id}>
                    {getSessionPackageShortLabel(pkg)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>
      {linkedMemberId && packagesError ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
          <span>수업권을 불러오지 못해도 수업은 미연결 상태로 그대로 저장됩니다.</span>
          <button
            type="button"
            className="font-medium text-primary underline-offset-2 hover:underline"
            disabled={packagesLoading}
            onClick={() => {
              if (!linkedMemberId) return
              setPackagesLoading(true)
              setPackagesError(false)
              void loadMemberSessionPackages(linkedMemberId, { force: true })
                .then((data) => {
                  packagesMemberIdRef.current = linkedMemberId
                  setMemberPackages(data)
                  setPackagesError(false)
                })
                .catch(() => {
                  setPackagesError(true)
                })
                .finally(() => {
                  setPackagesLoading(false)
                })
            }}
          >
            {packagesLoading ? '불러오는 중…' : '다시 불러오기'}
          </button>
        </div>
      ) : linkedMemberId && !packagesLoading && selectablePackages.length === 0 ? (
        <p className="text-[10px] text-muted-foreground">
          선택할 수 있는 수업권이 없어 미연결 상태로 저장됩니다. 수업권은 나중에 연결할 수 있어요.
        </p>
      ) : null}

      {fixedLessonPayHint ? (
        <p className="text-[11px] font-medium text-primary">{fixedLessonPayHint}</p>
      ) : null}
    </>
  )

  const popupFooter = (
    <div className="flex items-center gap-1.5">
      {isEditing && !isAddingToSlot && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-8 sm:w-8"
          disabled={isLoading || isDeleting}
          title="삭제 (Del)"
          onClick={() => void handleDeleteRequest()}
        >
          {isDeleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
        </Button>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 flex-1 text-xs sm:h-8"
        disabled={isLoading || isDeleting}
        onClick={() => handleOpenChange(false)}
      >
        취소
      </Button>
      <Button
        type="submit"
        size="sm"
        className="h-7 flex-1 text-xs sm:h-8"
        disabled={isLoading || isDeleting}
      >
        {isLoading ? (
          <>
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            {isAddingToSlot ? '등록 중...' : '저장 중...'}
          </>
        ) : isAddingToSlot ? (
          '등록'
        ) : (
          '저장'
        )}
      </Button>
    </div>
  )

  const dialogFooter = (
    <DialogFooter>
      <div className="flex w-full items-center gap-2">
        {isEditing && !isAddingToSlot && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={isLoading || isDeleting}
            title="삭제 (Del)"
            onClick={() => void handleDeleteRequest()}
          >
            {isDeleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isLoading || isDeleting}
            onClick={() => handleOpenChange(false)}
          >
            취소
          </Button>
          <Button type="submit" disabled={isLoading || isDeleting}>
            {isLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {isEditing ? '저장 중...' : '등록 중...'}
              </>
            ) : isEditing ? (
              '저장'
            ) : (
              '등록'
            )}
          </Button>
        </div>
      </div>
    </DialogFooter>
  )

  const form = (
    <form
      onSubmit={handleSubmit}
      className={cn('space-y-3', isCompactForm && 'text-sm')}
    >
      {formFields}
      {!useAnchoredPopup && dialogFooter}
    </form>
  )

  const editLabel = lesson ? getLessonCalendarLabel(lesson) : '수업'

  const scopeDialogs = (
    <>
      <AlertDialog
        open={saveScopeOpen}
        onOpenChange={(next) => {
          if (!isLoading) setSaveScopeOpen(next)
        }}
      >
        <AlertDialogContent mobileSheet>
          <AlertDialogHeader>
            <AlertDialogTitle>수업 수정 범위</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="font-medium text-foreground">{editLabel}</span>{' '}
              {recurrencePattern === 'none'
                ? '반복 일정입니다. 반복을 해제할 범위를 선택하세요.'
                : '반복 일정입니다. 어떻게 수정할까요? 이전 날짜는 변경되지 않습니다.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isLoading || !pendingEditUpdatesRef.current}
              onClick={() => {
                if (!pendingEditUpdatesRef.current) return
                void executeEditSave('single', pendingEditUpdatesRef.current)
              }}
            >
              {recurrencePattern === 'none' ? '이 날만 단일 수업으로' : '이것만 수정'}
            </Button>
            {recurrencePattern !== 'none' ? (
              <Button
                type="button"
                className="w-full"
                disabled={isLoading || !pendingEditUpdatesRef.current}
                onClick={() => {
                  if (!pendingEditUpdatesRef.current) return
                  void executeEditSave('all', pendingEditUpdatesRef.current)
                }}
              >
                전체 수정
              </Button>
            ) : null}
            <Button
              type="button"
              className="w-full"
              disabled={isLoading || !pendingEditUpdatesRef.current}
              onClick={() => {
                if (!pendingEditUpdatesRef.current) return
                void executeEditSave(
                  recurrencePattern === 'none' ? 'all' : 'future',
                  pendingEditUpdatesRef.current,
                )
              }}
            >
              {recurrencePattern === 'none' ? '전체 반복 해제' : '이후 모두 수정'}
            </Button>
            <AlertDialogCancel disabled={isLoading} className="w-full">
              취소
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteScopeOpen}
        onOpenChange={(next) => {
          if (!isDeleting) setDeleteScopeOpen(next)
        }}
      >
        <AlertDialogContent mobileSheet>
          <AlertDialogHeader>
            <AlertDialogTitle>수업 삭제 범위</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1 text-sm text-muted-foreground">
                <p>
                  <span className="font-medium text-foreground">{editLabel}</span>{' '}
                  반복 일정입니다. 어떻게 삭제할까요?
                </p>
                <p className="text-[11px]">
                  전체·이후 삭제는 이 회원의 같은 요일·같은 시작 시간 일정만 대상입니다.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
            <Button
              type="button"
              variant="destructive"
              className="w-full"
              disabled={isDeleting}
              onClick={() => void executeDelete('all')}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  삭제 중...
                </>
              ) : (
                '반복 전체 지우기'
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isDeleting}
              onClick={() => void executeDelete('single')}
            >
              이것만 지우기
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isDeleting}
              onClick={() => void executeDelete('future')}
            >
              이후 모두 지우기
            </Button>
            <AlertDialogCancel disabled={isDeleting} className="w-full">
              취소
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )

  if (useAnchoredPopup) {
    if (!open || !mounted) return null

    return createPortal(
      <>
      <div
        ref={popupRef}
        data-lesson-edit-popup
        className="fixed z-50 max-w-[calc(100vw-1.5rem)] rounded-lg border border-border bg-card shadow-xl animate-in fade-in-0 zoom-in-95"
        style={{
          top: popupPosition.top,
          left: popupPosition.left,
          width: popupPosition.width,
        }}
        onPointerDownCapture={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-1.5 border-b border-border bg-muted/15 px-2.5 py-2">
          <div className="min-w-0">
            <h3 className="truncate text-xs leading-snug sm:text-sm">{popupTitle}</h3>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            {!isAddingToSlot && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-1.5 text-[10px] sm:h-7 sm:px-2 sm:text-xs"
                onClick={handleAddAnotherMember}
              >
                <UserPlus className="mr-0.5 h-3 w-3 sm:mr-1 sm:h-3.5 sm:w-3.5" />
                추가
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 sm:h-7 sm:w-7"
              disabled={isLoading || isDeleting}
              onClick={() => handleOpenChange(false)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="text-xs sm:text-sm">
          <div className="max-h-[min(70vh,32rem)] space-y-1.5 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch] px-2.5 py-1.5">
            {formFields}
          </div>
          <div className="border-t border-border px-2.5 py-1.5">{popupFooter}</div>
        </form>
      </div>
      {scopeDialogs}
      </>,
      document.body,
    )
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          mobileSheet
          onInteractOutside={(event) => {
            if (isLessonEditFloatingUIOpen()) {
              event.preventDefault()
            }
          }}
          className={cn(
            'sm:max-w-md',
            touchFriendly &&
              'max-lg:flex max-lg:min-h-0 max-lg:flex-col max-lg:gap-0 max-lg:overflow-hidden max-lg:p-0',
          )}
        >
          <DialogHeader
            className={cn(
              touchFriendly && 'shrink-0 border-b border-border px-4 py-3 text-left',
            )}
          >
            <DialogTitle className="flex flex-wrap items-baseline gap-x-1 text-base leading-snug">
              {isEditing ? (
                popupTitle
              ) : (
                <span className="font-semibold text-foreground">수업 추가</span>
              )}
            </DialogTitle>
            {!touchFriendly ? (
              <DialogDescription>
                {isEditing
                  ? '수업 일정과 정보를 수정합니다.'
                  : '드래그한 시간에 새 수업을 등록합니다.'}
              </DialogDescription>
            ) : null}
          </DialogHeader>
          {touchFriendly ? (
            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch] px-4 py-3">
                <div className={cn('space-y-3', isCompactForm && 'text-sm')}>
                  {formFields}
                </div>
              </div>
              <div className="shrink-0 border-t border-border px-4 py-3">
                {dialogFooter}
              </div>
            </form>
          ) : (
            form
          )}
        </DialogContent>
      </Dialog>
      {scopeDialogs}
    </>
  )
}

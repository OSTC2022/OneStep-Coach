'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  CalendarDays,
  ChevronDown,
  ExternalLink,
  FolderOpen,
  Loader2,
  MapPin,
  Pencil,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { EventNewMark } from '@/components/dashboard/event-new-mark'
import { useMarkPortalItemsRead } from '@/components/dashboard/portal-seen'
import { trainingContentKey, trainingContentKeys } from '@/lib/portal-update-keys'
import {
  listMembersForTrainingScheduleStaffSignup,
  staffAddCenterRunningTrainingScheduleSignup,
  staffRemoveCenterRunningTrainingScheduleSignup,
  toggleCenterRunningTrainingScheduleSignup,
  updateSelectedTrainingScheduleDays,
  type TrainingScheduleDayContentUpdate,
} from '@/lib/actions/center-running-training-schedule'
import { ScheduleTimeListEditor } from '@/components/settings/running-schedule/schedule-time-list-editor'
import { YouthScheduleDayEditDialog } from '@/components/settings/running-schedule/youth-schedule-day-edit-dialog'
import {
  listCenterTrainingScheduleLocationPresets,
  type CenterTrainingScheduleLocationPreset,
} from '@/lib/actions/center-running-training-schedule-library'
import type { MemberPickerOption } from '@/lib/actions/members'
import type {
  RunningLeagueTrainingScheduleDayView,
  RunningLeagueTrainingScheduleSignup,
} from '@/lib/running-league/training-schedule'
import {
  buildFullWeekScheduleDays,
  formatTrainingScheduleTimeListLabel,
  isVotableTrainingScheduleDay,
  parseTrainingScheduleTimeList,
  resolveTrainingScheduleMapHref,
  serializeTrainingScheduleTimes,
} from '@/lib/running-league/training-schedule'
import {
  isTrainingScheduleSignupClosed,
  trainingScheduleSignupClosedMessage,
  trainingScheduleSignupDeadlineNotice,
} from '@/lib/running-league/training-schedule-signup-deadline'
import {
  parseTrainingScheduleDayId,
  trainingScheduleDayId,
  type TrainingScheduleAudience,
} from '@/lib/training-schedule-audience'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  MEMBER_PORTAL_CARD_CLASS,
  MEMBER_PORTAL_SHELL_CLASS,
} from '@/lib/running-league/member-portal-layout'

/** 렌더마다 새 [] 만들지 않도록 — useEffect 의존성 루프 방지 */
export const EMPTY_SCHEDULE_DAYS: RunningLeagueTrainingScheduleDayView[] = []

type MemberRunningLeagueTrainingScheduleProps = {
  days?: RunningLeagueTrainingScheduleDayView[]
  previousWeekDays?: RunningLeagueTrainingScheduleDayView[]
  /** 다음 주 미리보기 */
  nextWeekDays?: RunningLeagueTrainingScheduleDayView[]
  tableReady: boolean
  canParticipate: boolean
  readOnly?: boolean
  /** 마감 후 관리자·강사 대리 참여 (회원 선택) */
  canStaffProxySignup?: boolean
  /** 관리자·강사 — 날짜만 골라 수정, 참여자 추가·삭제 */
  canEditDays?: boolean
  /** 수정이 반영될 스케줄. 회원 화면에서는 쓰이지 않는다. */
  scheduleAudience?: TrainingScheduleAudience
  embedded?: boolean
  /** 카드 헤더 없이 본문만 (툴바 팝업용) */
  contentOnly?: boolean
  /** 포털 훈련 일정 탭에서만 읽음 처리 */
  trackPortalReads?: boolean
  title?: string
  className?: string
}

function isVotableDay(day: RunningLeagueTrainingScheduleDayView): boolean {
  return isVotableTrainingScheduleDay(day)
}

function buildSignupDraft(
  days: RunningLeagueTrainingScheduleDayView[],
  previous: Record<string, boolean> = {},
): Record<string, boolean> {
  const next = { ...previous }
  for (const day of days) {
    if (!isVotableDay(day)) continue
    if (!(day.id in next)) {
      next[day.id] = day.is_signed_up
    }
  }
  return next
}

function daySignupClosed(day: RunningLeagueTrainingScheduleDayView): boolean {
  return isTrainingScheduleSignupClosed({
    weekday: day.weekday,
    scheduleDate: day.schedule_date,
  })
}

export function MemberRunningLeagueTrainingSchedule({
  days = EMPTY_SCHEDULE_DAYS,
  previousWeekDays = EMPTY_SCHEDULE_DAYS,
  nextWeekDays = EMPTY_SCHEDULE_DAYS,
  tableReady,
  canParticipate,
  readOnly = false,
  canStaffProxySignup = false,
  canEditDays = false,
  scheduleAudience = 'adult_running',
  embedded = false,
  contentOnly = false,
  trackPortalReads = false,
  title = '훈련 일정',
  className,
}: MemberRunningLeagueTrainingScheduleProps) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [dayEditOpen, setDayEditOpen] = useState(false)
  const [pendingDayId, setPendingDayId] = useState<string | null>(null)
  const [scheduleDays, setScheduleDays] = useState(days)
  const [pastScheduleDays, setPastScheduleDays] = useState(previousWeekDays)
  const [upcomingScheduleDays, setUpcomingScheduleDays] = useState(nextWeekDays)
  /** 한 번에 한 주만 펼침 */
  const [openWeek, setOpenWeek] = useState<'past' | 'current' | 'next'>('current')
  const [activeDay, setActiveDay] = useState<RunningLeagueTrainingScheduleDayView | null>(null)
  const [sectionOpen, setSectionOpen] = useState(contentOnly)
  const [signupDraft, setSignupDraft] = useState<Record<string, boolean>>(() =>
    buildSignupDraft([...days, ...previousWeekDays, ...nextWeekDays]),
  )
  const [timePicker, setTimePicker] = useState<{
    day: RunningLeagueTrainingScheduleDayView
    times: string[]
  } | null>(null)
  const [proxySignupTime, setProxySignupTime] = useState<string | null>(null)
  const [proxyDay, setProxyDay] = useState<RunningLeagueTrainingScheduleDayView | null>(null)
  const [proxyMembers, setProxyMembers] = useState<MemberPickerOption[] | null>(null)
  const [proxyQuery, setProxyQuery] = useState('')
  const [proxyLoading, setProxyLoading] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<{
    day: RunningLeagueTrainingScheduleDayView
    signup: RunningLeagueTrainingScheduleSignup
  } | null>(null)

  useEffect(() => {
    setScheduleDays(days)
    setPastScheduleDays(previousWeekDays)
    setUpcomingScheduleDays(nextWeekDays)
    setSignupDraft((current) =>
      buildSignupDraft([...days, ...previousWeekDays, ...nextWeekDays], current),
    )
    setActiveDay((current) => {
      if (!current) return current
      const next =
        days.find((day) => day.id === current.id) ??
        previousWeekDays.find((day) => day.id === current.id) ??
        nextWeekDays.find((day) => day.id === current.id) ??
        null
      // 같은 참조면 스킵 — Dialog 열림 중 불필요 setState로 루프 방지
      return next === current ? current : next
    })
    setOpenWeek((current) => {
      if (current === 'next' && nextWeekDays.length === 0) return 'current'
      if (current === 'past' && previousWeekDays.length === 0) return 'current'
      return current
    })
  }, [days, previousWeekDays, nextWeekDays])

  const fullWeekDays = useMemo(
    () => buildFullWeekScheduleDays(scheduleDays),
    [scheduleDays],
  )
  const fullPastWeekDays = useMemo(
    () => buildFullWeekScheduleDays(pastScheduleDays),
    [pastScheduleDays],
  )
  const fullNextWeekDays = useMemo(
    () => buildFullWeekScheduleDays(upcomingScheduleDays),
    [upcomingScheduleDays],
  )
  const visibleDays = useMemo(
    () => fullWeekDays.filter(isVotableDay),
    [fullWeekDays],
  )
  const hasPastWeekSchedule = fullPastWeekDays.some(
    (day) =>
      isVotableDay(day) ||
      day.is_hidden ||
      Boolean(day.schedule_date) ||
      Boolean(day.training_summary?.trim()),
  )
  const trainingIds = useMemo(
    () => trainingContentKeys([scheduleDays, pastScheduleDays, upcomingScheduleDays]),
    [pastScheduleDays, scheduleDays, upcomingScheduleDays],
  )
  const freshTrainingIds = useMarkPortalItemsRead(trackPortalReads ? trainingIds : [])
  const hasNextWeekSchedule = fullNextWeekDays.some(
    (day) =>
      isVotableDay(day) ||
      day.is_hidden ||
      Boolean(day.schedule_date) ||
      Boolean(day.training_summary?.trim()),
  )
  const signedUpCount = visibleDays.filter((day) => signupDraft[day.id] ?? day.is_signed_up).length

  const filteredProxyMembers = useMemo(() => {
    if (!proxyMembers) return []
    const q = proxyQuery.trim().toLowerCase()
    if (!q) return proxyMembers
    return proxyMembers.filter((member) => {
      const name = member.name.toLowerCase()
      const sport = (member.sport ?? '').toLowerCase()
      return name.includes(q) || sport.includes(q)
    })
  }, [proxyMembers, proxyQuery])

  function patchDaySignup(
    dayId: string,
    patch: {
      signup_count?: number
      signups?: RunningLeagueTrainingScheduleDayView['signups']
      is_signed_up?: boolean
    },
  ) {
    const apply = (list: RunningLeagueTrainingScheduleDayView[]) =>
      list.map((day) => (day.id === dayId ? { ...day, ...patch } : day))

    setScheduleDays((current) => apply(current))
    setPastScheduleDays((current) => apply(current))
    setUpcomingScheduleDays((current) => apply(current))
    setActiveDay((current) => (current?.id === dayId ? { ...current, ...patch } : current))
    setProxyDay((current) => (current?.id === dayId ? { ...current, ...patch } : current))
  }

  function patchDayContent(update: TrainingScheduleDayContentUpdate) {
    const date = update.schedule_date.slice(0, 10)
    const mapHref = resolveTrainingScheduleMapHref({
      naver_map_url: update.naver_map_url,
      location_label: update.location_label,
    })
    const apply = (list: RunningLeagueTrainingScheduleDayView[]) =>
      list.map((day) =>
        day.schedule_date?.slice(0, 10) === date && day.weekday === update.weekday
          ? {
              ...day,
              training_summary: update.training_summary.trim(),
              location_label: update.location_label.trim(),
              naver_map_url: update.naver_map_url.trim() || null,
              map_href: mapHref,
              training_time: serializeTrainingScheduleTimes(update.training_time),
              is_hidden: update.is_hidden,
            }
          : day,
      )

    setScheduleDays((current) => apply(current))
    setPastScheduleDays((current) => apply(current))
    setUpcomingScheduleDays((current) => apply(current))
    setActiveDay((current) =>
      current &&
      current.schedule_date?.slice(0, 10) === date &&
      current.weekday === update.weekday
        ? {
            ...current,
            training_summary: update.training_summary.trim(),
            location_label: update.location_label.trim(),
            naver_map_url: update.naver_map_url.trim() || null,
            map_href: mapHref,
            training_time: serializeTrainingScheduleTimes(update.training_time),
            is_hidden: update.is_hidden,
          }
        : current,
    )
  }

  function replaceDaySignups(
    day: RunningLeagueTrainingScheduleDayView,
    signups: RunningLeagueTrainingScheduleSignup[],
  ) {
    const date = day.schedule_date?.slice(0, 10)
    patchDaySignup(day.id, { signups, signup_count: signups.length })
    if (!date) return
    const apply = (list: RunningLeagueTrainingScheduleDayView[]) =>
      list.map((item) =>
        item.schedule_date?.slice(0, 10) === date && item.weekday === day.weekday
          ? { ...item, signups, signup_count: signups.length }
          : item,
      )
    setScheduleDays((current) => apply(current))
    setPastScheduleDays((current) => apply(current))
    setUpcomingScheduleDays((current) => apply(current))
  }

  function openStaffProxyPicker(day: RunningLeagueTrainingScheduleDayView) {
    setProxyDay(day)
    setProxyQuery('')
    setProxyLoading(true)
    setProxyMembers(null)

    const audience = canEditDays
      ? scheduleAudience
      : (parseTrainingScheduleDayId(day.id)?.audience ?? 'adult_running')

    void listMembersForTrainingScheduleStaffSignup(audience)
      .then((rows) => {
        setProxyMembers(rows)
      })
      .catch(() => {
        toast.error('회원 목록을 불러오지 못했습니다.')
        setProxyDay(null)
      })
      .finally(() => setProxyLoading(false))
  }

  function handleParticipate(day: RunningLeagueTrainingScheduleDayView) {
    const isSignedUp = signupDraft[day.id] ?? day.is_signed_up
    if (isSignedUp) return

    const times = parseTrainingScheduleTimeList(day.training_time)
    if (times.length > 1) {
      setTimePicker({ day, times })
      return
    }
    continueParticipate(day, times[0] ?? null)
  }

  function continueParticipate(
    day: RunningLeagueTrainingScheduleDayView,
    signupTime: string | null,
  ) {
    setTimePicker(null)
    const closed = daySignupClosed(day)

    // 관리자·강사는 마감 전에도 참여자를 넣는다
    if (canEditDays && canStaffProxySignup) {
      setProxySignupTime(signupTime)
      openStaffProxyPicker(day)
      return
    }

    // 마감 후: 관리자·강사만 회원 선택 참여
    if (closed) {
      if (canStaffProxySignup) {
        setProxySignupTime(signupTime)
        openStaffProxyPicker(day)
        return
      }
      toast.error(trainingScheduleSignupClosedMessage(day.weekday))
      return
    }

    // 마감 전: 일반 회원 본인 신청
    if (readOnly || !canParticipate) {
      toast.error('로그인 후 참여 신청할 수 있습니다.')
      return
    }

    runSelfToggle(day, true, signupTime)
  }

  function handleCancel(day: RunningLeagueTrainingScheduleDayView) {
    const isSignedUp = signupDraft[day.id] ?? day.is_signed_up
    if (!isSignedUp) {
      toast.error('참여 신청된 일정이 아닙니다.')
      return
    }

    // 취소는 마감과 무관하게 본인 참여만 해제
    if (readOnly || !canParticipate) {
      toast.error('로그인 후 참여를 취소할 수 있습니다.')
      return
    }

    runSelfToggle(day, false)
  }

  function runSelfToggle(
    day: RunningLeagueTrainingScheduleDayView,
    expectSignup: boolean,
    signupTime: string | null = null,
  ) {
    const previous = signupDraft[day.id] ?? day.is_signed_up
    if (previous === expectSignup) return

    const optimistic = expectSignup
    setSignupDraft((current) => ({
      ...current,
      [day.id]: optimistic,
    }))
    setPendingDayId(day.id)

    startTransition(async () => {
      const result = await toggleCenterRunningTrainingScheduleSignup(
        day.id,
        expectSignup ? signupTime : null,
      )
      setPendingDayId(null)

      if (!result.ok) {
        setSignupDraft((current) => ({
          ...current,
          [day.id]: previous,
        }))
        toast.error(result.error)
        return
      }

      setSignupDraft((current) => ({
        ...current,
        [day.id]: result.signedUp,
      }))
      patchDaySignup(day.id, { signup_count: result.signupCount })
      toast.success(
        result.signedUp
          ? signupTime
            ? `${signupTime}으로 참여 신청했습니다.`
            : '참여 신청했습니다.'
          : '참여를 취소했습니다.',
      )
    })
  }

  function handleToggleSignup(day: RunningLeagueTrainingScheduleDayView) {
    const isSignedUp = signupDraft[day.id] ?? day.is_signed_up
    if (isSignedUp) {
      handleCancel(day)
      return
    }
    handleParticipate(day)
  }

  function confirmStaffRemoveSignup() {
    const target = removeTarget
    if (!target || pending) return
    const { day, signup } = target
    setPendingDayId(day.id)

    startTransition(async () => {
      const result = await staffRemoveCenterRunningTrainingScheduleSignup(
        canEditDays && day.schedule_date
          ? trainingScheduleDayId(scheduleAudience, day.weekday, day.schedule_date)
          : day.id,
        signup.member_id,
      )
      setPendingDayId(null)

      if (!result.ok) {
        toast.error(result.error)
        return
      }

      const nextSignups = day.signups.filter(
        (item) => item.member_id !== signup.member_id,
      )
      patchDaySignup(day.id, {
        signup_count: result.signupCount,
        signups: nextSignups,
      })

      toast.success(`${signup.member_name} 님 참여를 취소했습니다.`)
      setRemoveTarget(null)
    })
  }

  function pickProxyMember(member: MemberPickerOption) {
    if (!proxyDay) return
    const day = proxyDay
    setPendingDayId(day.id)

    startTransition(async () => {
      const result = await staffAddCenterRunningTrainingScheduleSignup(
        canEditDays && day.schedule_date
          ? trainingScheduleDayId(scheduleAudience, day.weekday, day.schedule_date)
          : day.id,
        member.id,
        proxySignupTime,
      )
      setPendingDayId(null)

      if (!result.ok) {
        toast.error(result.error)
        return
      }

      const already = day.signups.some((signup) => signup.member_id === member.id)
      const nextSignups = already
        ? day.signups
        : [...day.signups, result.signup]

      patchDaySignup(day.id, {
        signup_count: result.signupCount,
        signups: nextSignups,
      })

      toast.success(
        result.alreadySignedUp
          ? `${member.name} 님은 이미 참여 중입니다.`
          : `${member.name} 님을 참여 처리했습니다.`,
      )
      setProxyDay(null)
    })
  }

  function renderWeekRows(
    weekDays: RunningLeagueTrainingScheduleDayView[],
    options: { emptyMessage: string; participate: boolean },
  ) {
    const hasSchedule = weekDays.some(
      (day) =>
        isVotableDay(day) ||
        day.is_hidden ||
        Boolean(day.schedule_date) ||
        Boolean(day.training_summary?.trim()),
    )
    if (!hasSchedule) {
      return (
        <p className="px-2 py-6 text-center text-sm text-zinc-500">{options.emptyMessage}</p>
      )
    }
    return weekDays.map((day) =>
      isVotableDay(day) ? (
        <ScheduleDayRow
          key={day.id}
          day={day}
          isNew={freshTrainingIds.includes(trainingContentKey(day) ?? '')}
          pending={pending && pendingDayId === day.id}
          showActions={
            (options.participate && (!readOnly || canStaffProxySignup)) ||
            (canEditDays && canStaffProxySignup)
          }
          canSelfSignup={canParticipate && options.participate}
          canStaffProxySignup={
            (canStaffProxySignup && options.participate) ||
            (canEditDays && canStaffProxySignup)
          }
          staffSignupAnytime={canEditDays && canStaffProxySignup}
          isSignedUp={signupDraft[day.id] ?? day.is_signed_up}
          signupClosed={daySignupClosed(day)}
          onOpenParticipants={() => openParticipants(day)}
          onToggleSignup={() => handleToggleSignup(day)}
        />
      ) : (
        <ScheduleRestDayRow key={day.id} day={day} />
      ),
    )
  }

  function openParticipants(day: RunningLeagueTrainingScheduleDayView) {
    const latest =
      scheduleDays.find((item) => item.id === day.id) ??
      pastScheduleDays.find((item) => item.id === day.id) ??
      upcomingScheduleDays.find((item) => item.id === day.id) ??
      day
    setActiveDay(latest)
  }

  if (!embedded && !contentOnly && !tableReady) {
    return null
  }

  const collapsedSummary =
    visibleDays.length > 0
      ? `${visibleDays.length}일${signedUpCount > 0 ? ` · ${signedUpCount}일 참여` : ''}`
      : tableReady
        ? '등록된 일정 없음'
        : '준비 중'

  function weekTabButton(week: 'past' | 'current' | 'next', label: string) {
    const isOpen = openWeek === week
    return (
      <button
        type="button"
        onClick={() => setOpenWeek((current) => (current === week ? current : week))}
        className={cn(
          'min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-center text-xs font-medium transition-colors',
          isOpen
            ? 'bg-lime-500/20 text-lime-100 ring-1 ring-inset ring-lime-500/40'
            : 'text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-200',
        )}
      >
        {label}
      </button>
    )
  }

  const scheduleBody = (
    <div className={cn(contentOnly ? 'space-y-2' : 'space-y-2 p-2.5 sm:p-3')}>
      <p className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-100/90">
        {trainingScheduleSignupDeadlineNotice()}
      </p>
      <div className="flex items-center gap-0.5 rounded-lg border border-zinc-700/70 bg-zinc-950/50 p-0.5">
        {hasPastWeekSchedule ? weekTabButton('past', '지난 주') : null}
        {weekTabButton('current', '이번 주')}
        {hasNextWeekSchedule ? weekTabButton('next', '다음 주') : null}
      </div>

      {openWeek === 'past' && hasPastWeekSchedule ? (
        <div className="space-y-1.5 rounded-md border border-dashed border-zinc-700/70 bg-zinc-950/40 p-1.5">
          {renderWeekRows(fullPastWeekDays, {
            emptyMessage: '지난 주 등록된 훈련 일정이 없습니다.',
            participate: false,
          })}
        </div>
      ) : null}

      {openWeek === 'current' ? (
        <div className="space-y-1.5">
          {renderWeekRows(fullWeekDays, {
            emptyMessage: tableReady
              ? '이번 주 등록된 훈련 일정이 없습니다.'
              : '훈련 스케줄 기능을 준비 중입니다.',
            participate: true,
          })}
        </div>
      ) : null}

      {openWeek === 'next' && hasNextWeekSchedule ? (
        <div className="space-y-1.5 rounded-md border border-lime-500/20 bg-lime-500/5 p-1.5">
          {renderWeekRows(fullNextWeekDays, {
            emptyMessage: '다음 주 등록된 훈련 일정이 없습니다.',
            participate: true,
          })}
        </div>
      ) : null}

      {canEditDays ? (
        <div className="border-t border-border/70 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            onClick={() => setDayEditOpen(true)}
          >
            <Pencil className="mr-1 h-3.5 w-3.5" />
            수정
          </Button>
          <p className="mt-1 text-[11px] text-muted-foreground">
            날짜만 골라 훈련 내용과 참여자를 수정하면 포털에 바로 반영됩니다.
          </p>
        </div>
      ) : null}
    </div>
  )

  const dialogs = (
    <>
      <ParticipantsDialog
        day={activeDay}
        isSignedUp={
          activeDay ? (signupDraft[activeDay.id] ?? activeDay.is_signed_up) : false
        }
        onOpenChange={(open) => {
          if (!open) setActiveDay(null)
        }}
        onToggleSignup={() => {
          if (activeDay) handleToggleSignup(activeDay)
        }}
        pending={pending && pendingDayId === activeDay?.id}
        showActions={!readOnly || canStaffProxySignup}
        canSelfSignup={canParticipate}
        canStaffProxySignup={canStaffProxySignup}
        canStaffRemoveSignup={canStaffProxySignup}
        staffSignupAnytime={canEditDays && canStaffProxySignup}
        signupClosed={activeDay ? daySignupClosed(activeDay) : false}
        canEditContent={canEditDays}
        scheduleAudience={scheduleAudience}
        onContentSaved={(update) => {
          patchDayContent(update)
          setActiveDay(null)
          router.refresh()
        }}
        onRequestRemoveSignup={(signup) => {
          if (!activeDay) return
          setRemoveTarget({ day: activeDay, signup })
        }}
      />

      <AlertDialog
        open={removeTarget != null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null)
        }}
      >
        <AlertDialogContent className="border-lime-500/25 bg-zinc-950">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lime-100">정말 지우겠습니까?</AlertDialogTitle>
            <AlertDialogDescription className="text-zinc-400">
              {removeTarget
                ? `${removeTarget.signup.member_name} 님의 참여를 취소합니다.`
                : '선택한 회원의 참여를 취소합니다.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={pending}
              className="border-zinc-700 bg-zinc-900 text-zinc-200"
            >
              아니요
            </AlertDialogCancel>
            <Button
              type="button"
              disabled={pending}
              className="bg-lime-500 text-black hover:bg-lime-400"
              onClick={confirmStaffRemoveSignup}
            >
              {pending ? '처리 중…' : '예'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={timePicker != null}
        onOpenChange={(open) => {
          if (!open) setTimePicker(null)
        }}
      >
        <DialogContent className="max-w-sm border-lime-500/25 bg-zinc-950">
          {timePicker ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-lime-100">시간 선택</DialogTitle>
                <DialogDescription className="text-left text-zinc-400">
                  {timePicker.day.weekday_label}요일
                  {timePicker.day.schedule_date_label
                    ? ` ${timePicker.day.schedule_date_label}`
                    : ''}{' '}
                  참여 시간을 골라 주세요.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                {timePicker.times.map((time) => (
                  <Button
                    key={time}
                    type="button"
                    variant="outline"
                    className="h-10 border-lime-500/30 tabular-nums text-lime-100"
                    onClick={() => continueParticipate(timePicker.day, time)}
                  >
                    {time}
                  </Button>
                ))}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={proxyDay != null}
        onOpenChange={(open) => {
          if (!open) {
            setProxyDay(null)
            setProxySignupTime(null)
          }
        }}
      >
        <DialogContent className="max-w-sm border-lime-500/25 bg-zinc-950">
          {proxyDay ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-lime-100">회원 선택 · 참여 등록</DialogTitle>
                <DialogDescription className="text-left text-zinc-400">
                  {proxyDay.weekday_label}요일
                  {proxyDay.schedule_date_label
                    ? ` ${proxyDay.schedule_date_label}`
                    : ''}
                  {proxySignupTime ? ` · ${proxySignupTime}` : ''} · {proxyDay.training_summary}
                </DialogDescription>
              </DialogHeader>

              <Input
                value={proxyQuery}
                onChange={(event) => setProxyQuery(event.target.value)}
                placeholder="이름 검색"
                className="border-zinc-700 bg-black/40 text-zinc-100"
                autoFocus
              />

              <div className="max-h-64 overflow-y-auto rounded-md border border-zinc-800">
                {proxyLoading ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-zinc-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    불러오는 중…
                  </div>
                ) : filteredProxyMembers.length === 0 ? (
                  <p className="py-8 text-center text-sm text-zinc-500">회원이 없습니다.</p>
                ) : (
                  <ul className="divide-y divide-zinc-800">
                    {filteredProxyMembers.map((member) => {
                      const already = proxyDay.signups.some(
                        (signup) => signup.member_id === member.id,
                      )
                      return (
                        <li key={member.id}>
                          <button
                            type="button"
                            disabled={pending && pendingDayId === proxyDay.id}
                            onClick={() => pickProxyMember(member)}
                            className={cn(
                              'flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors hover:bg-lime-500/10',
                              already && 'bg-lime-500/5',
                            )}
                          >
                            <span className="min-w-0">
                              <span className="block font-medium text-zinc-100">
                                {member.name}
                              </span>
                              {member.sport ? (
                                <span className="block truncate text-[11px] text-zinc-500">
                                  {member.sport}
                                </span>
                              ) : null}
                            </span>
                            {already ? (
                              <span className="shrink-0 rounded-full border border-lime-500/40 px-2 py-0.5 text-[10px] font-medium text-lime-300">
                                참여중
                              </span>
                            ) : (
                              <span className="shrink-0 text-[11px] text-zinc-500">선택</span>
                            )}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {canEditDays && dayEditOpen ? (
        <YouthScheduleDayEditDialog
          open={dayEditOpen}
          onOpenChange={setDayEditOpen}
          audience={scheduleAudience}
          pastDays={fullPastWeekDays}
          currentDays={fullWeekDays}
          nextDays={fullNextWeekDays}
          onApplied={(updates) => {
            for (const update of updates) patchDayContent(update)
            router.refresh()
          }}
          onSignupsChanged={(day, signups) => {
            replaceDaySignups(day, signups)
            router.refresh()
          }}
        />
      ) : null}
    </>
  )

  if (contentOnly) {
    return (
      <div className={cn(className)}>
        {scheduleBody}
        {dialogs}
      </div>
    )
  }

  return (
    <section className={cn(!embedded && MEMBER_PORTAL_SHELL_CLASS, className)}>
      <div className={MEMBER_PORTAL_CARD_CLASS}>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 border-b border-lime-500/15 px-3 py-2.5 text-left sm:px-4"
          onClick={() => setSectionOpen((value) => !value)}
          aria-expanded={sectionOpen}
        >
          <div className="flex min-w-0 items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-lime-400" />
            <h2 className="text-base font-bold text-lime-50 sm:text-lg">{title}</h2>
            {!sectionOpen ? (
              <span className="truncate text-xs text-zinc-500">{collapsedSummary}</span>
            ) : null}
          </div>
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-200',
              sectionOpen && 'rotate-180',
            )}
            aria-hidden
          />
        </button>

        {sectionOpen ? scheduleBody : null}
        {dialogs}
      </div>
    </section>
  )
}

function ParticipationToggle({
  active,
  pending,
  disabled,
  onToggle,
}: {
  active: boolean
  pending: boolean
  disabled: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={active ? '참여 취소' : '참여하기'}
      disabled={disabled || pending}
      onClick={(event) => {
        event.stopPropagation()
        onToggle()
      }}
      className={cn(
        'relative h-8 w-[4.85rem] shrink-0 rounded-full border p-0.5 transition-all duration-300',
        active
          ? 'border-lime-400/70 bg-lime-500/15 shadow-[0_0_14px_rgba(163,230,53,0.38)]'
          : 'border-lime-500/20 bg-black/55',
        (disabled || pending) && 'opacity-60',
      )}
    >
      <span
        className={cn(
          'pointer-events-none absolute top-0.5 bottom-0.5 w-[calc(50%-2px)] rounded-full transition-all duration-300 ease-out',
          active
            ? 'left-0.5 bg-lime-400 shadow-[0_0_10px_rgba(190,242,100,0.75)]'
            : 'left-[calc(50%)] bg-zinc-600/90',
        )}
      />
      <span className="relative z-10 grid h-full grid-cols-2 text-[10px] font-semibold leading-none">
        <span
          className={cn(
            'flex items-center justify-center transition-colors duration-300',
            active ? 'text-black' : 'text-zinc-600',
          )}
        >
          참여
        </span>
        <span
          className={cn(
            'flex items-center justify-center transition-colors duration-300',
            active ? 'text-zinc-500' : 'text-zinc-400',
          )}
        >
          취소
        </span>
      </span>
      {pending ? (
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/35">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-lime-300" />
        </span>
      ) : null}
    </button>
  )
}

function ScheduleRestDayRow({ day }: { day: RunningLeagueTrainingScheduleDayView }) {
  const label = day.is_hidden ? '휴강' : '일정 없음'

  return (
    <div className="flex items-center gap-2 rounded-lg border border-dashed border-zinc-800/80 bg-black/20 px-2.5 py-2">
      <span className="flex shrink-0 flex-col items-center gap-0.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-800/80 text-xs font-bold text-zinc-500">
          {day.weekday_label}
        </span>
        {day.schedule_date_label ? (
          <span className="text-[10px] font-medium tabular-nums leading-none text-zinc-600">
            {day.schedule_date_label}
          </span>
        ) : null}
      </span>
      <span className="text-sm text-zinc-500">{label}</span>
    </div>
  )
}

function signupChoicesByTime(
  signups: RunningLeagueTrainingScheduleSignup[],
): Array<{ time: string | null; names: string[] }> {
  const groups = new Map<string, string[]>()
  const untimed: string[] = []
  const sorted = [...signups].sort((a, b) => {
    const at = a.signup_time ?? '99:99'
    const bt = b.signup_time ?? '99:99'
    if (at !== bt) return at.localeCompare(bt)
    return (a.member_name || '').localeCompare(b.member_name || '', 'ko')
  })
  for (const signup of sorted) {
    if (!signup.signup_time) {
      untimed.push(signup.member_name)
      continue
    }
    const names = groups.get(signup.signup_time) ?? []
    names.push(signup.member_name)
    groups.set(signup.signup_time, names)
  }
  const rows = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, names]) => ({ time, names }))
  if (untimed.length > 0) rows.push({ time: null, names: untimed })
  return rows
}

function toggleDisabled({
  isSignedUp,
  canSelfSignup,
  canStaffProxySignup,
  signupClosed,
  staffSignupAnytime = false,
}: {
  isSignedUp: boolean
  canSelfSignup: boolean
  canStaffProxySignup: boolean
  signupClosed: boolean
  staffSignupAnytime?: boolean
}): boolean {
  if (isSignedUp) return !canSelfSignup
  return !(
    (canSelfSignup && !signupClosed) ||
    (canStaffProxySignup && (signupClosed || staffSignupAnytime))
  )
}

function ScheduleDayRow({
  day,
  isNew = false,
  pending,
  showActions,
  canSelfSignup,
  canStaffProxySignup,
  staffSignupAnytime = false,
  isSignedUp,
  signupClosed,
  onOpenParticipants,
  onToggleSignup,
}: {
  day: RunningLeagueTrainingScheduleDayView
  isNew?: boolean
  pending: boolean
  showActions: boolean
  canSelfSignup: boolean
  canStaffProxySignup: boolean
  staffSignupAnytime?: boolean
  isSignedUp: boolean
  signupClosed: boolean
  onOpenParticipants: () => void
  onToggleSignup: () => void
}) {
  return (
    <div className="flex w-full items-center gap-2 rounded-lg border border-lime-500/15 bg-black/35 px-2.5 py-2">
      <button
        type="button"
        onClick={onOpenParticipants}
        className="flex min-w-0 flex-1 items-start gap-2 text-left transition-colors hover:opacity-90"
      >
        <span className="mt-0.5 flex shrink-0 flex-col items-center gap-0.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-lime-500/15 text-xs font-bold text-lime-200">
            {day.weekday_label}
          </span>
          {day.schedule_date_label ? (
            <span className="text-[10px] font-medium tabular-nums leading-none text-zinc-500">
              {day.schedule_date_label}
            </span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-medium leading-snug text-zinc-100">
            <span className="min-w-0">{day.training_summary}</span>
            {isNew ? <EventNewMark /> : null}
          </span>
          {formatTrainingScheduleTimeListLabel(day.training_time) ? (
            <span className="mt-0.5 block text-[11px] tabular-nums text-lime-200/80">
              {formatTrainingScheduleTimeListLabel(day.training_time)}
            </span>
          ) : null}
          {day.location_label ? (
            <span className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-500">
              <MapPin className="h-3 w-3 shrink-0" />
              {day.location_label}
            </span>
          ) : null}
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            {day.map_href ? (
              <a
                href={day.map_href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => event.stopPropagation()}
                className="inline-flex items-center gap-0.5 rounded-full border border-lime-500/25 px-2 py-0.5 text-[10px] text-lime-200 hover:bg-lime-500/10"
              >
                위치 보기
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px]',
                day.signup_count > 0
                  ? 'border-lime-400/50 bg-lime-500/15 font-medium text-lime-200 shadow-[0_0_10px_rgba(163,230,53,0.25)]'
                  : 'border-zinc-700 text-zinc-400',
              )}
            >
              <Users className="h-3 w-3" />
              {day.signup_count}명 참여
            </span>
            {(day.signups?.length ?? 0) > 0 ? (
              <span className="flex w-full flex-col gap-0.5 pt-0.5">
                {signupChoicesByTime(day.signups).map((group) => (
                  <span
                    key={group.time || 'none'}
                    className="text-[11px] leading-snug text-zinc-300"
                  >
                    {group.time ? (
                      <span className="mr-1 font-semibold tabular-nums text-lime-200">
                        {group.time}
                      </span>
                    ) : null}
                    {group.names.join(', ')}
                  </span>
                ))}
              </span>
            ) : null}
            {isSignedUp ? (
              <span className="inline-flex items-center rounded-full border border-lime-500/35 bg-lime-500/10 px-2 py-0.5 text-[10px] font-medium text-lime-200">
                내 참여
              </span>
            ) : null}
            {signupClosed && !isSignedUp ? (
              <span className="inline-flex items-center rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                신청 마감
              </span>
            ) : null}
          </span>
        </span>
      </button>
      {showActions ? (
        <ParticipationToggle
          active={isSignedUp}
          pending={pending}
          disabled={toggleDisabled({
            isSignedUp,
            canSelfSignup,
            canStaffProxySignup,
            signupClosed,
            staffSignupAnytime,
          })}
          onToggle={onToggleSignup}
        />
      ) : null}
    </div>
  )
}

function DayContentQuickEdit({
  day,
  audience,
  onSaved,
}: {
  day: RunningLeagueTrainingScheduleDayView
  audience: TrainingScheduleAudience
  onSaved?: (update: TrainingScheduleDayContentUpdate) => void
}) {
  const [summary, setSummary] = useState(day.training_summary)
  const [trainingTime, setTrainingTime] = useState(day.training_time ?? '')
  const [locationLabel, setLocationLabel] = useState(day.location_label)
  const [mapUrl, setMapUrl] = useState(day.naver_map_url ?? '')
  const [locationPresets, setLocationPresets] = useState<CenterTrainingScheduleLocationPreset[]>(
    [],
  )
  const [placesOpen, setPlacesOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [activeField, setActiveField] = useState<
    'summary' | 'time' | 'location' | 'map' | null
  >(null)
  const summaryRef = useRef<HTMLTextAreaElement>(null)
  const locationRef = useRef<HTMLInputElement>(null)
  const mapRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setSummary(day.training_summary)
    setTrainingTime(serializeTrainingScheduleTimes(day.training_time) ?? '')
    setLocationLabel(day.location_label)
    setMapUrl(day.naver_map_url ?? '')
    setPlacesOpen(false)
    setActiveField(null)
  }, [day.id, day.training_summary, day.training_time, day.location_label, day.naver_map_url])

  useEffect(() => {
    if (activeField === 'summary') summaryRef.current?.focus()
    if (activeField === 'location') locationRef.current?.focus()
    if (activeField === 'map') mapRef.current?.focus()
  }, [activeField])

  useEffect(() => {
    let cancelled = false
    void listCenterTrainingScheduleLocationPresets(audience)
      .then((rows) => {
        if (!cancelled) setLocationPresets(rows)
      })
      .catch(() => {
        if (!cancelled) setLocationPresets([])
      })
    return () => {
      cancelled = true
    }
  }, [audience])

  async function save() {
    const date = day.schedule_date?.slice(0, 10)
    if (!date) {
      toast.error('날짜가 있는 일정만 수정할 수 있습니다.')
      return
    }
    const time = serializeTrainingScheduleTimes(trainingTime)
    setSaving(true)
    try {
      const update: TrainingScheduleDayContentUpdate = {
        schedule_date: date,
        weekday: day.weekday,
        training_summary: summary,
        location_label: locationLabel,
        naver_map_url: mapUrl,
        training_time: time || null,
        is_hidden: day.is_hidden,
      }
      const result = await updateSelectedTrainingScheduleDays([update], audience)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      onSaved?.(update)
      toast.success(
        audience === 'youth_athletics'
          ? '이 날짜 스케줄을 수정했습니다. 육상 포털에 반영됩니다.'
          : '이 날짜 스케줄을 수정했습니다. 러닝 포털에 반영됩니다.',
      )
    } finally {
      setSaving(false)
    }
  }

  const previewClass =
    'w-full rounded-md border border-lime-500/20 bg-black/40 px-3 py-2 text-left text-sm text-zinc-100'

  return (
    <div className="space-y-2">
      <label className="text-xs font-medium text-zinc-400">수업 내용</label>
      {activeField === 'summary' ? (
        <Textarea
          ref={summaryRef}
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
          rows={3}
          disabled={saving}
          className="min-h-[72px] border-lime-500/20 bg-black/40 text-sm text-zinc-100"
        />
      ) : (
        <button
          type="button"
          disabled={saving}
          onClick={() => setActiveField('summary')}
          className={cn(previewClass, !summary && 'text-zinc-500')}
        >
          {summary || '눌러서 수업 내용 수정'}
        </button>
      )}
      <label className="text-xs font-medium text-zinc-400">시간</label>
      {activeField === 'time' ? (
        <ScheduleTimeListEditor
          value={trainingTime}
          disabled={saving}
          autoFocus
          onChange={setTrainingTime}
        />
      ) : (
        <button
          type="button"
          disabled={saving}
          onClick={() => setActiveField('time')}
          className={cn(previewClass, 'tabular-nums', !trainingTime && 'text-zinc-500')}
        >
          {formatTrainingScheduleTimeListLabel(trainingTime) || '눌러서 시간 추가'}
        </button>
      )}
      <label className="text-xs font-medium text-zinc-400">장소</label>
      {activeField === 'location' ? (
        <Input
          ref={locationRef}
          value={locationLabel}
          disabled={saving}
          onChange={(event) => setLocationLabel(event.target.value)}
          placeholder="장소"
          className="h-8 border-lime-500/20 bg-black/40 text-sm text-zinc-100"
        />
      ) : (
        <button
          type="button"
          disabled={saving}
          onClick={() => setActiveField('location')}
          className={cn(previewClass, !locationLabel && 'text-zinc-500')}
        >
          {locationLabel || '눌러서 장소 수정'}
        </button>
      )}
      {activeField === 'map' ? (
        <Input
          ref={mapRef}
          value={mapUrl}
          disabled={saving}
          onChange={(event) => setMapUrl(event.target.value)}
          placeholder="네이버 지도 URL"
          className="h-8 border-lime-500/20 bg-black/40 text-sm text-zinc-100"
        />
      ) : (
        <button
          type="button"
          disabled={saving}
          onClick={() => setActiveField('map')}
          className={cn(previewClass, 'truncate', !mapUrl && 'text-zinc-500')}
        >
          {mapUrl || '눌러서 지도 링크 수정'}
        </button>
      )}
      <div className="space-y-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 border-lime-500/25"
          disabled={saving || locationPresets.length === 0}
          onClick={() => setPlacesOpen((value) => !value)}
        >
          <FolderOpen className="mr-1 h-3.5 w-3.5" />
          {locationPresets.length === 0 ? '저장된 장소 없음' : '장소 불러오기'}
          {locationPresets.length > 0 ? (
            <ChevronDown className={cn('ml-1 h-3.5 w-3.5', placesOpen && 'rotate-180')} />
          ) : null}
        </Button>
        {placesOpen && locationPresets.length > 0 ? (
          <ul className="max-h-36 overflow-y-auto rounded-md border border-lime-500/20">
            {locationPresets.map((preset) => (
              <li key={preset.id} className="border-b border-lime-500/15 last:border-b-0">
                <button
                  type="button"
                  className="flex w-full flex-col items-start gap-0.5 px-2.5 py-2 text-left hover:bg-lime-500/10"
                  onClick={() => {
                    setLocationLabel(preset.location_label)
                    setMapUrl(preset.naver_map_url)
                    setPlacesOpen(false)
                    toast.success(`${preset.location_label} 장소를 불러왔습니다.`)
                  }}
                >
                  <span className="text-sm font-medium text-zinc-100">{preset.location_label}</span>
                  {preset.naver_map_url ? (
                    <span className="max-w-full truncate text-[11px] text-zinc-500">
                      {preset.naver_map_url}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <Button
        type="button"
        size="sm"
        className="h-8"
        disabled={saving}
        onClick={() => void save()}
      >
        {saving ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
        저장
      </Button>
    </div>
  )
}

function ParticipantsDialog({
  day,
  isSignedUp,
  onOpenChange,
  onToggleSignup,
  pending,
  showActions,
  canSelfSignup,
  canStaffProxySignup,
  canStaffRemoveSignup,
  staffSignupAnytime = false,
  signupClosed,
  canEditContent = false,
  scheduleAudience = 'adult_running',
  onContentSaved,
  onRequestRemoveSignup,
}: {
  day: RunningLeagueTrainingScheduleDayView | null
  isSignedUp: boolean
  onOpenChange: (open: boolean) => void
  onToggleSignup: () => void
  pending: boolean
  showActions: boolean
  canSelfSignup: boolean
  canStaffProxySignup: boolean
  canStaffRemoveSignup: boolean
  staffSignupAnytime?: boolean
  signupClosed: boolean
  canEditContent?: boolean
  scheduleAudience?: TrainingScheduleAudience
  onContentSaved?: (update: TrainingScheduleDayContentUpdate) => void
  onRequestRemoveSignup: (signup: RunningLeagueTrainingScheduleSignup) => void
}) {
  return (
    <Dialog open={day != null} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[min(90vh,720px)] max-w-sm overflow-y-auto border-lime-500/25 bg-zinc-950"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        {day ? (
          <>
            <DialogHeader>
              <DialogTitle className="text-lime-100">
                {day.weekday_label}요일 참여 명단
                {day.schedule_date_label ? (
                  <span className="ml-1.5 text-sm font-normal text-zinc-400">
                    {day.schedule_date_label}
                  </span>
                ) : null}
              </DialogTitle>
              {canEditContent ? (
                <DialogDescription className="text-left text-zinc-400">
                  수정할 칸을 누르면 입력할 수 있습니다.
                </DialogDescription>
              ) : (
                <DialogDescription className="text-left text-zinc-400">
                  {day.training_summary}
                </DialogDescription>
              )}
            </DialogHeader>

            {canEditContent ? (
              <DayContentQuickEdit
                day={day}
                audience={scheduleAudience}
                onSaved={onContentSaved}
              />
            ) : null}

            <div className="space-y-2">
              {signupClosed && !isSignedUp ? (
                <p className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-100/90">
                  {trainingScheduleSignupClosedMessage(day.weekday)}
                </p>
              ) : null}
              {(day.signups?.length ?? 0) === 0 ? (
                <p className="py-4 text-center text-sm text-zinc-500">
                  아직 참여 신청한 회원이 없습니다.
                </p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto">
                  {[...(day.signups ?? [])]
                    .sort((a, b) => {
                      const at = a.signup_time || '99:99'
                      const bt = b.signup_time || '99:99'
                      if (at !== bt) return at.localeCompare(bt)
                      return (a.signed_at || '').localeCompare(b.signed_at || '')
                    })
                    .map((signup) => (
                    <li
                      key={`${signup.member_id}-${signup.signed_at}`}
                      className="flex items-center gap-2 rounded-md border border-lime-500/15 bg-black/40 px-3 py-2 text-sm text-zinc-200"
                    >
                      <span className="min-w-0 flex-1 truncate">{signup.member_name}</span>
                      {signup.signup_time ? (
                        <span className="shrink-0 rounded-full border border-lime-500/40 bg-lime-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-lime-200">
                          {signup.signup_time}
                        </span>
                      ) : null}
                      {canStaffRemoveSignup ? (
                        <button
                          type="button"
                          aria-label={`${signup.member_name} 참여 취소`}
                          disabled={pending}
                          onClick={() => onRequestRemoveSignup(signup)}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-zinc-700 text-zinc-400 transition-colors hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {day.map_href ? (
                  <Button asChild variant="outline" size="sm" className="border-lime-500/25">
                    <a href={day.map_href} target="_blank" rel="noopener noreferrer">
                      <MapPin className="mr-1 h-3.5 w-3.5" />
                      위치 보기
                    </a>
                  </Button>
                ) : null}
                {showActions ? (
                  <ParticipationToggle
                    active={isSignedUp}
                    pending={pending}
                    disabled={toggleDisabled({
                      isSignedUp,
                      canSelfSignup,
                      canStaffProxySignup,
                      signupClosed,
                      staffSignupAnytime,
                    })}
                    onToggle={onToggleSignup}
                  />
                ) : null}
              </div>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

'use client'

import {
  Children,
  Suspense,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import Link from 'next/link'
import { format, parseISO } from 'date-fns'
import {
  Activity,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  LineChart,
  Trophy,
  User,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ExtendMonthlyPlanButton } from '@/components/sessions/extend-monthly-plan-button'
import { MemberRunningLeagueRankings, MemberPortalBrandHeader } from '@/components/dashboard/member-running-league-rankings'
import { PortalHeaderWatchConnect } from '@/components/dashboard/portal-header-watch-connect'
import { MemberPortalNoticePanel } from '@/components/dashboard/member-portal-notice-panel'
import { MemberPortalAccordionMenus } from '@/components/dashboard/member-portal-accordion-menus'
import { RunningPortalManageLink } from '@/components/dashboard/running-portal-manage-link'
import {
  MemberRunningLeagueTrainingSchedule,
} from '@/components/dashboard/member-running-league-training-schedule'
import { MemberMarathonSchedule } from '@/components/dashboard/member-marathon-schedule'
import { RunningBadgeShelfSection } from '@/components/dashboard/running-badge-shelf'
import { MemberRunningShoesSection } from '@/components/dashboard/member-running-shoes-section'
import { RunningStoryCardProvider } from '@/components/dashboard/running-story-card-context'
import { FeaturedRunningBadgeMark, FeaturedRunningBadgeProvider } from '@/components/dashboard/featured-running-badge'
import { RunningPortalWeightPanel } from '@/components/dashboard/running-portal-weight-panel'
import { MemberEventBoard } from '@/components/dashboard/member-event-board'
import { MemberMileageLogCard } from '@/components/dashboard/member-mileage-log-card'
import { MonthlyRunningRecapButton } from '@/components/dashboard/monthly-running-recap-dialog'
import { RunningOnboardingBanner } from '@/components/dashboard/running-onboarding-banner'
import { TeamBattlePanel } from '@/components/dashboard/team-battle-panel'
import {
  RunningPortalSegmentTabs,
  useRunningPortalTab,
} from '@/components/dashboard/running-portal-segment-tabs'
import { TrainingLabView } from '@/components/pace/training-lab-view'
import { MemberWeeklyTrainingPlan } from '@/components/running-portal/member-weekly-training-plan'
import { SHOW_WEEKLY_TRAINING_PREVIEW } from '@/lib/running-portal-feature-flags'
import type { WeeklyTrainingPreview } from '@/lib/running-portal-training-preview'
import type { VdotDetailData } from '@/lib/vdot-detail-data'
import type { MemberRunningLeagueHome } from '@/lib/actions/running-league'
import type { AdultRunningPortalDisplaySettings } from '@/lib/actions/adult-running-portal-settings'
import type { CenterRunningTrainingScheduleBundle } from '@/lib/actions/center-running-training-schedule'
import type { CenterMarathonScheduleBundle } from '@/lib/actions/center-marathon-schedule'
import type { MemberPortalData, MemberPortalSessionStatus } from '@/lib/member-portal-types'
import { MEMBER_REPORT_MIN_RECORDS } from '@/lib/member-portal-summary'
import { portalStatusToneClass } from '@/lib/member-portal-status'
import type { Member } from '@/lib/types'
import { formatPackageExpiryDateLabel } from '@/lib/session-package-utils'
import { MEMBER_PORTAL_SHELL_CLASS } from '@/lib/running-league/member-portal-layout'
import { isAdultRunningSport } from '@/lib/adult-member-programs'
import { isYouthAthleticsClassSport } from '@/lib/youth-athletics-class'
import { trainingContentKeys } from '@/lib/portal-update-keys'
import { cn } from '@/lib/utils'

interface MemberMyPageProps {
  data: MemberPortalData
  role?: string | null
  runningLeagueHome?: MemberRunningLeagueHome | null
  centerTrainingSchedule?: CenterRunningTrainingScheduleBundle | null
  marathonSchedule?: CenterMarathonScheduleBundle | null
  portalDisplay?: AdultRunningPortalDisplaySettings | null
  adminPreview?: boolean
  runningLeagueHref?: string
  showRunningPortal?: boolean
  /** 관리자·승인된 포털 관리 강사만 true — DOM에 관리 링크 노출 */
  canManageRunningPortal?: boolean
  /** 관리자·강사 — 그래프 날짜 클릭으로 회원 출석 수정 */
  canStaffManageAttendance?: boolean
  /** 마라톤 일정 관리 링크 (관리자) */
  showMarathonManageLink?: boolean
  /** 관리자·강사 — 대회 상단 고정 */
  canPinMarathonEvents?: boolean
  /** 관리자만 — 회원 포털에서 월정액 1개월 추가 */
  canExtendMonthlyPlan?: boolean
  /** 관리자 — 이겨라 팀전 설정 */
  canManageTeamBattle?: boolean
  /** home: 회원 홈. portal: 러닝 포털 탭 */
  surface?: 'home' | 'portal'
  /** 트레이닝 랩 탭 데이터 — 「트레이닝 랩」 탭을 열 때만 서버에서 불러온다 (그 외에는 null) */
  trainingLab?: VdotDetailData | null
  /** 러닝 포털 「이번 주 훈련 스케줄」 미리보기 — 회원 PB·프로필 기반 순수 계산 결과 (1단계) */
  weeklyTrainingPreview?: WeeklyTrainingPreview | null
}

function formatSportProfile(member: Member): string | null {
  const parts = [member.sport, member.grade].filter((value) => value?.trim())
  return parts.length > 0 ? parts.join(' · ') : null
}

function formatTodayRecordSummary(recorded: boolean): string {
  return recorded ? '완료' : '입력 필요'
}

function formatRemainingSessionsHint(sessionStatus: MemberPortalSessionStatus): string {
  if (sessionStatus.kind === 'monthly') {
    return sessionStatus.expiresAt
      ? `만료일 ${formatPackageExpiryDateLabel(sessionStatus.expiresAt)}`
      : '만료일 미지정'
  }
  if (!sessionStatus.isUsable) return '수업권 확인 필요'
  return '수업권 정상'
}

function formatSessionStatusValue(sessionStatus: MemberPortalSessionStatus): string {
  if (sessionStatus.kind === 'monthly') {
    return sessionStatus.remainingPeriodLabel
  }
  if (!sessionStatus.isUsable) return '수업권 확인 필요'
  return '정상 이용 중'
}

function monthlySessionStatusToneClass(
  sessionStatus: Extract<MemberPortalSessionStatus, { kind: 'monthly' }>,
): string {
  const days = sessionStatus.daysUntilExpiry
  if (days != null && days < 0) return 'text-destructive'
  if (days != null && days <= 7) return 'text-amber-300'
  return 'text-primary'
}

function formatTodayRecordHint(recorded: boolean): string {
  return recorded ? '오늘 상태 저장됨' : '훈련 전 상태 체크'
}

function resolveProfileAside(data: MemberPortalData) {
  const { summary, sessionStatus } = data

  if (sessionStatus.kind === 'monthly') {
    return {
      label: '수업 상태',
      value: sessionStatus.remainingPeriodLabel,
      valueClassName: monthlySessionStatusToneClass(sessionStatus),
      hint: sessionStatus.expiresAt
        ? `만료일 ${formatPackageExpiryDateLabel(sessionStatus.expiresAt)}`
        : '만료일 미지정',
    }
  }

  if (!sessionStatus.isUsable) {
    return {
      label: '수업 상태',
      value: formatSessionStatusValue(sessionStatus),
      valueClassName: 'text-amber-300',
      hint: '센터에 문의해주세요',
    }
  }

  const { athleteStatus } = summary
  return {
    label: '선수 상태',
    value: athleteStatus.label,
    valueClassName: portalStatusToneClass(athleteStatus.tone),
    hint: athleteStatus.hint,
  }
}

function formatPortalDay(value: string | null | undefined): string {
  if (!value) return '기록 없음'
  try {
    const date = parseISO(value.slice(0, 10))
    if (Number.isNaN(date.getTime())) return '기록 없음'
    return format(date, 'M/d')
  } catch {
    return '기록 없음'
  }
}

export function MemberMyPage({
  data,
  role,
  runningLeagueHome,
  centerTrainingSchedule,
  marathonSchedule = null,
  portalDisplay,
  adminPreview = false,
  runningLeagueHref = '/dashboard/my/running-league',
  showRunningPortal = false,
  canManageRunningPortal = false,
  canStaffManageAttendance = false,
  showMarathonManageLink = false,
  canPinMarathonEvents = false,
  canExtendMonthlyPlan = false,
  canManageTeamBattle = false,
  surface = 'portal',
  trainingLab = null,
  weeklyTrainingPreview = null,
}: MemberMyPageProps) {
  const { member, summary, sessionStatus } = data
  const isAdultMember =
    showRunningPortal ||
    ((role === 'adult_member' || isAdultRunningSport(member.sport)) &&
      !isYouthAthleticsClassSport(member.sport))
  const showRunningPortalSection = showRunningPortal || isAdultMember
  const instructorName = member.primary_instructor?.name ?? '자율배정'
  const sportProfile = formatSportProfile(member)
  const todayRecordLabel = formatTodayRecordSummary(summary.todayRecorded)
  const reportReady = summary.wellnessRecordCount >= MEMBER_REPORT_MIN_RECORDS
  const profileAside = showRunningPortalSection
    ? null
    : resolveProfileAside(data)
  const trainingScheduleDays = centerTrainingSchedule?.days
  const trainingSchedulePreviousWeekDays =
    centerTrainingSchedule?.previousWeekDays
  const trainingScheduleNextWeekDays = centerTrainingSchedule?.nextWeekDays
  const trainingScheduleReady = centerTrainingSchedule?.tableReady ?? true
  const trainingUpdateIds = useMemo(
    () =>
      trainingContentKeys([
        trainingScheduleDays,
        trainingSchedulePreviousWeekDays,
        trainingScheduleNextWeekDays,
      ]),
    [trainingScheduleDays, trainingScheduleNextWeekDays, trainingSchedulePreviousWeekDays],
  )
  const canStaffProxySignup =
    canStaffManageAttendance ||
    role === 'admin' ||
    role === 'instructor'
  const monthlyExtendButton =
    canExtendMonthlyPlan &&
    sessionStatus.kind === 'monthly' &&
    sessionStatus.packageId ? (
      <ExtendMonthlyPlanButton packageId={sessionStatus.packageId} className="mt-2" />
    ) : null

  return (
    <div className="mx-auto w-full max-w-[1120px] space-y-4 sm:space-y-6">
      {!isAdultMember ? (
        <div className="space-y-1 sm:space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary sm:text-[11px]">
            ONESTEP ATHLETE REPORT
          </p>
          <h1 className="text-xl font-bold sm:text-2xl lg:text-3xl">내 선수 리포트</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            오늘 상태를 기록하면 코치가 훈련 강도와 회복 상태를 더 정확히 확인할 수 있습니다.
          </p>
        </div>
      ) : null}

      {isAdultMember && surface === 'portal' ? (
        <RunningStoryCardProvider memberId={member.id} memberName={member.name}>
        <section className={cn(MEMBER_PORTAL_SHELL_CLASS, 'flex flex-col gap-2.5 sm:gap-4')}>
          <MemberPortalBrandHeader
            leagueLabel={portalDisplay?.leagueLabel}
            portalTitle={portalDisplay?.portalTitle}
            headerStyle={portalDisplay?.headerStyle}
            runningLeagueHome={runningLeagueHome}
            rankingReferenceDate={portalDisplay?.rankingReferenceDate}
            rankingCycleStartDate={portalDisplay?.rankingCycleStartDate}
            beatRivalMemberId={
              portalDisplay?.beatRivalMemberId ??
              runningLeagueHome?.league?.beat_rival_member_id ??
              null
            }
            showWatchConnect={!adminPreview}
            action={
              canManageRunningPortal ? <RunningPortalManageLink compact /> : undefined
            }
          />
          <Suspense fallback={null}>
            <RunningOnboardingBanner memberId={member.id} />
          </Suspense>
          <MonthlyRunningRecapButton memberId={member.id} />
          {SHOW_WEEKLY_TRAINING_PREVIEW && weeklyTrainingPreview ? (
            <MemberWeeklyTrainingPlan preview={weeklyTrainingPreview} adminPreview={adminPreview} />
          ) : null}
          <MemberPortalAccordionMenus
            trainingUpdateIds={trainingUpdateIds}
            hasNotice={Boolean(portalDisplay?.notice?.trim())}
            hasMarathon
            notice={
              <MemberPortalNoticePanel notice={portalDisplay?.notice} contentOnly />
            }
            training={
              <MemberRunningLeagueTrainingSchedule
                days={trainingScheduleDays}
                previousWeekDays={trainingSchedulePreviousWeekDays}
                nextWeekDays={trainingScheduleNextWeekDays}
                tableReady={trainingScheduleReady}
                canParticipate={!adminPreview}
                readOnly={adminPreview && !canStaffProxySignup}
                canStaffProxySignup={canStaffProxySignup}
                canEditDays={canStaffProxySignup}
                scheduleAudience="adult_running"
                embedded
                contentOnly
                trackPortalReads
              />
            }
            marathon={
              marathonSchedule ? (
                <MemberMarathonSchedule
                  bundle={marathonSchedule}
                  canParticipate={!adminPreview}
                  readOnly={adminPreview}
                  embedded
                  contentOnly
                  showManageLink={showMarathonManageLink}
                  canPinEvents={canPinMarathonEvents}
                  canStaffAddParticipants={canPinMarathonEvents}
                />
              ) : (
                <p className="rounded-xl border border-border/60 px-4 py-8 text-center text-sm text-muted-foreground">
                  등록된 대회 일정이 없습니다.
                </p>
              )
            }
            weight={
              <RunningPortalWeightPanel
                memberId={member.id}
                profileHeightCm={member.height_cm}
                readOnly={adminPreview}
                bodyHref={
                  adminPreview ? `/dashboard/members/${member.id}/body` : '/dashboard/my/body'
                }
              />
            }
            board={<MemberEventBoard />}
            insertAfterButtons={
              <Suspense fallback={<div className="h-12 animate-pulse rounded-2xl bg-muted/40" />}>
                <AdultRunningPortalTabs
                  memberId={member.id}
                  adminPreview={adminPreview}
                  runningLeagueHome={runningLeagueHome}
                  runningLeagueHref={runningLeagueHref}
                  portalDisplay={portalDisplay}
                  canManageTeamBattle={canManageTeamBattle}
                  canStaffManageAttendance={canStaffManageAttendance}
                  part="tabs"
                />
              </Suspense>
            }
          />
          <Suspense fallback={null}>
            <AdultRunningPortalTabs
              memberId={member.id}
              adminPreview={adminPreview}
              runningLeagueHome={runningLeagueHome}
              runningLeagueHref={runningLeagueHref}
              portalDisplay={portalDisplay}
              canManageTeamBattle={canManageTeamBattle}
              canStaffManageAttendance={canStaffManageAttendance}
              trainingLab={trainingLab}
              part="panels"
            />
          </Suspense>
        </section>
        </RunningStoryCardProvider>
      ) : null}

      {isAdultMember && surface === 'home' && !adminPreview ? (
        <div className="flex justify-end">
          <PortalHeaderWatchConnect />
        </div>
      ) : null}

      {isAdultMember && surface === 'home' ? (
        <FeaturedRunningBadgeProvider>
        <section className="space-y-4 sm:space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold sm:text-lg">내 회원 정보</h2>
            <p className="text-xs text-muted-foreground sm:text-sm">
              수업권·출석·컨디션 등 센터 이용 정보입니다.
            </p>
          </div>

          <MemberSummaryCardCarousel>
            <ProfileSummaryCard
              memberId={member.id}
              name={member.name}
              sportProfile={sportProfile}
              school={member.school}
              instructorName={instructorName}
              compact
              className="w-[min(46vw,180px)] shrink-0 snap-start lg:w-auto lg:min-w-0"
            />
            <SummaryCard
              title={sessionStatus.kind === 'monthly' ? '수업권 남은 기간' : '남은 수업'}
              icon={<CreditCard className="h-3.5 w-3.5 shrink-0 opacity-70" />}
              value={
                sessionStatus.kind === 'monthly'
                  ? sessionStatus.remainingPeriodLabel
                  : `${sessionStatus.remainingSessions ?? 0}회`
              }
              valueClassName={
                sessionStatus.kind === 'monthly'
                  ? monthlySessionStatusToneClass(sessionStatus)
                  : !sessionStatus.isUsable
                    ? 'text-amber-300'
                    : undefined
              }
              hint={formatRemainingSessionsHint(sessionStatus)}
              footer={monthlyExtendButton}
              compact
              className="w-[min(46vw,180px)] shrink-0 snap-start lg:w-auto lg:min-w-0"
            />
            <SummaryCard
              title="최근 출석일"
              icon={<CalendarDays className="h-3.5 w-3.5 shrink-0 opacity-70" />}
              value={
                formatPortalDay(summary.recentAttendanceDate)
              }
              hint="센터 출석 기준"
              compact
              className="w-[min(46vw,180px)] shrink-0 snap-start lg:w-auto lg:min-w-0"
            />
            <SummaryCard
              title="최근 컨디션"
              icon={<Activity className="h-3.5 w-3.5 shrink-0 opacity-70" />}
              value={summary.recentCondition.label}
              valueClassName={portalStatusToneClass(summary.recentCondition.tone)}
              hint={summary.recentCondition.hint}
              compact
              className="w-[min(46vw,180px)] shrink-0 snap-start lg:w-auto lg:min-w-0"
            />
            <SummaryCard
              title="오늘 기록"
              icon={<ClipboardCheck className="h-3.5 w-3.5 shrink-0 opacity-70" />}
              value={todayRecordLabel}
              valueClassName={
                summary.todayRecorded ? 'text-emerald-300' : 'text-amber-300'
              }
              hint={formatTodayRecordHint(summary.todayRecorded)}
              actionHref="/dashboard/my/body#report-top"
              actionLabel={summary.todayRecorded ? '수정하기' : '입력하기'}
              actionEmphasis={!summary.todayRecorded}
              compact
              className="w-[min(46vw,180px)] shrink-0 snap-start lg:w-auto lg:min-w-0"
            />
          </MemberSummaryCardCarousel>

          <Card className="border-primary/20 bg-gradient-to-br from-primary/10 to-transparent">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="space-y-1">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <Trophy className="h-4 w-4 text-primary" />
                  러닝 챌린지
                </p>
                <p className="text-xs text-muted-foreground sm:text-sm">
                  출석·목표·기록·마일리지·회복관리 점수와 순위를 확인하세요.
                </p>
              </div>
              <Button asChild className="min-h-11 w-full shrink-0 sm:w-auto">
                <Link href="/dashboard/running-portal">
                  러닝포털 열기
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </section>
        </FeaturedRunningBadgeProvider>
      ) : isAdultMember ? null : (
        <>
          <Card className="border-primary/20 bg-primary/5">
            <CardContent className="p-4 sm:p-6">
              <div className="grid gap-4 md:grid-cols-2 md:items-center md:gap-8">
                <div className="space-y-1.5">
                  <p className="text-xl font-bold lg:text-2xl">
                    {member.name}
                    {' 선수'}
                  </p>
                  {sportProfile ? (
                    <p className="text-sm text-foreground/90 lg:text-base">{sportProfile}</p>
                  ) : null}
                  {member.school ? (
                    <p className="text-sm text-muted-foreground lg:text-base">{member.school}</p>
                  ) : null}
                  <p className="text-sm text-muted-foreground">
                    담당 코치:{' '}
                    <span className="font-medium text-foreground">{instructorName}</span>
                  </p>
                </div>
                <div className="rounded-lg border border-border/50 bg-background/30 px-3.5 py-3 md:border-l md:border-y-0 md:border-r-0 md:bg-transparent md:pl-8">
                  {profileAside ? (
                    <>
                      <p className="text-xs font-medium text-muted-foreground">
                        {profileAside.label}
                      </p>
                      <p
                        className={cn(
                          'mt-0.5 text-lg font-semibold text-foreground lg:text-xl',
                          profileAside.valueClassName,
                        )}
                      >
                        {profileAside.value}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{profileAside.hint}</p>
                      {sessionStatus.kind === 'monthly' ? monthlyExtendButton : null}
                      {!sessionStatus.isUsable ? (
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="mt-3 min-h-10 w-full border-primary/30 bg-background/50 sm:w-auto"
                        >
                          <Link href="/dashboard/my/sessions#lesson-records">
                            수업권 확인하러 가기
                            <ChevronRight className="ml-1 h-4 w-4" />
                          </Link>
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            <SummaryCard
              title={sessionStatus.kind === 'monthly' ? '남은 기간' : '남은 수업'}
              icon={<CreditCard className="h-3.5 w-3.5 shrink-0 opacity-70" />}
              value={
                sessionStatus.kind === 'monthly'
                  ? sessionStatus.remainingPeriodLabel
                  : `${sessionStatus.remainingSessions ?? 0}회`
              }
              valueClassName={
                sessionStatus.kind === 'monthly'
                  ? monthlySessionStatusToneClass(sessionStatus)
                  : !sessionStatus.isUsable
                    ? 'text-amber-300'
                    : undefined
              }
              hint={formatRemainingSessionsHint(sessionStatus)}
              footer={monthlyExtendButton}
            />
            <SummaryCard
              title="최근 출석일"
              icon={<CalendarDays className="h-3.5 w-3.5 shrink-0 opacity-70" />}
              value={
                formatPortalDay(summary.recentAttendanceDate)
              }
              hint="센터 출석 기준"
            />
            <SummaryCard
              title="최근 컨디션"
              icon={<Activity className="h-3.5 w-3.5 shrink-0 opacity-70" />}
              value={summary.recentCondition.label}
              valueClassName={portalStatusToneClass(summary.recentCondition.tone)}
              hint={summary.recentCondition.hint}
            />
            <SummaryCard
              title="오늘 기록"
              icon={<ClipboardCheck className="h-3.5 w-3.5 shrink-0 opacity-70" />}
              value={todayRecordLabel}
              valueClassName={
                summary.todayRecorded ? 'text-emerald-300' : 'text-amber-300'
              }
              hint={formatTodayRecordHint(summary.todayRecorded)}
              actionHref="/dashboard/my/body#report-top"
              actionLabel={summary.todayRecorded ? '수정하기' : '입력하기'}
              actionEmphasis={!summary.todayRecorded}
            />
          </div>
        </>
      )}

      {!isAdultMember ? (
      <Card className="border-primary/15">
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="min-w-0 space-y-2">
            <p className="text-base font-semibold lg:text-lg">오늘 관리</p>
            {summary.todayRecorded ? (
              <>
                <p className="text-sm font-medium text-foreground lg:text-base">
                  오늘 상태 기록이 완료되었습니다.
                </p>
                <p className="text-sm leading-relaxed text-muted-foreground lg:text-base">
                  코치가 훈련 강도와 회복 상태를 확인할 수 있습니다.
                </p>
                {summary.todayRecordSummary ? (
                  <p className="text-sm leading-relaxed text-foreground/90">
                    <span className="font-medium text-foreground">기록 요약: </span>
                    {summary.todayRecordSummary}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground lg:text-base">
                  오늘 컨디션 기록이 아직 없습니다.
                </p>
                <p className="text-sm leading-relaxed text-muted-foreground lg:text-base">
                  훈련 전 수면, 피로도, 통증, 식사 상태를 기록해주세요.
                </p>
                <p className="text-xs text-muted-foreground">기록 예상 시간: 약 30초</p>
              </>
            )}
          </div>

          <Button asChild className="min-h-11 w-full shrink-0 sm:w-auto sm:min-w-[200px]">
            <Link href="/dashboard/my/body#report-top" scroll={false}>
              {summary.todayRecorded ? '오늘 기록 수정하기' : '오늘 상태 기록하기'}
              <ChevronRight className="ml-1 h-4 w-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>
      ) : null}

      {!isAdultMember ? (
      <Card className="border-border/70">
        <CardHeader className="pb-2 sm:px-6">
          <CardTitle className="flex items-center gap-2 text-base lg:text-lg">
            <LineChart className="h-4 w-4 text-primary" />
            내 리포트
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 p-4 sm:p-6 sm:pt-0">
          <p className="text-sm leading-relaxed text-muted-foreground">
            최근 기록이 3회 이상 쌓이면 컨디션 변화와 코치 체크를 확인할 수 있습니다.
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border/60 bg-muted/10 px-3 py-2.5">
              <p className="text-xs text-muted-foreground">최근 기록</p>
              <p className="mt-0.5 text-lg font-bold tabular-nums">
                {summary.wellnessRecordCount}회
              </p>
            </div>
            <div className="rounded-lg border border-border/60 bg-muted/10 px-3 py-2.5">
              <p className="text-xs text-muted-foreground">최근 컨디션</p>
              <p
                className={cn(
                  'mt-0.5 text-lg font-bold',
                  portalStatusToneClass(summary.recentCondition.tone),
                )}
              >
                {summary.recentCondition.label}
              </p>
            </div>
          </div>

          {!reportReady ? (
            <p className="text-sm font-medium text-amber-200/90">
              3회 이상 기록하면 컨디션 흐름을 확인할 수 있습니다.
            </p>
          ) : null}

          {reportReady ? (
            <Button
              asChild
              variant="outline"
              className="min-h-11 w-full border-border/70 bg-background/40 sm:w-auto sm:min-w-[180px]"
            >
              <Link href="/dashboard/my/body#report-top" scroll={false}>
                리포트 확인하기
                <ChevronRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          ) : null}
        </CardContent>
      </Card>
      ) : null}
    </div>
  )
}

function TrainingLabTabPanel({
  memberId,
  adminPreview,
  trainingLab,
}: {
  memberId: string
  adminPreview: boolean
  trainingLab: VdotDetailData | null
}) {
  return (
    <div
      className="overflow-hidden rounded-2xl border border-lime-400/25 bg-[#0A0F14] px-3 py-4 sm:px-5 sm:py-6"
      data-testid="portal-training-lab"
    >
      {trainingLab ? (
        <TrainingLabView
          viewerId={memberId}
          runs={trainingLab.runs}
          vdot={trainingLab.vdot}
          vdotHint={trainingLab.vdotHint}
          checklist={trainingLab.checklist}
          defaultRunId={trainingLab.defaultRunId}
          defaultHrMax={trainingLab.defaultHrMax}
          defaultHrRest={trainingLab.garminRestingHr}
          garminMaxHr={trainingLab.garminMaxHr}
          isGarminConnected={trainingLab.isGarminConnected}
          isPreview={adminPreview}
        />
      ) : (
        <div
          className="space-y-3 py-1"
          data-testid="portal-training-lab-loading"
          role="status"
          aria-live="polite"
        >
          <p className="text-[11px] font-extrabold tracking-[0.14em] text-[#A3E635]">
            ONESTEP · TRAINING LAB
          </p>
          <div className="h-7 w-40 max-w-full animate-pulse rounded-lg bg-white/10" />
          <div className="h-4 w-56 max-w-full animate-pulse rounded bg-white/10" />
          <div className="h-32 w-full animate-pulse rounded-2xl bg-white/[0.06]" />
          <p className="text-center text-[12px] font-semibold text-white/50">
            트레이닝 랩을 불러오는 중…
          </p>
        </div>
      )}
    </div>
  )
}

function AdultRunningPortalTabs({
  memberId,
  adminPreview,
  runningLeagueHome,
  runningLeagueHref,
  portalDisplay,
  canManageTeamBattle,
  canStaffManageAttendance,
  trainingLab = null,
  part = 'both',
}: {
  memberId: string
  adminPreview: boolean
  runningLeagueHome?: MemberRunningLeagueHome | null
  runningLeagueHref: string
  portalDisplay?: AdultRunningPortalDisplaySettings | null
  canManageTeamBattle: boolean
  canStaffManageAttendance: boolean
  trainingLab?: VdotDetailData | null
  part?: 'both' | 'tabs' | 'panels'
}) {
  const { tab, setTab } = useRunningPortalTab()

  return (
    <>
      {part !== 'panels' ? <RunningPortalSegmentTabs tab={tab} onTabChange={setTab} /> : null}
      {part === 'tabs' ? null : tab === 'training-lab' ? (
        <TrainingLabTabPanel
          memberId={memberId}
          adminPreview={adminPreview}
          trainingLab={trainingLab}
        />
      ) : null}
      {part !== 'tabs' && tab === 'ranking' ? (
        <div className="flex flex-col gap-2.5 sm:gap-4">
          {runningLeagueHome ? (
            <MemberRunningLeagueRankings
              pb5kLeaderboard={runningLeagueHome.pb5kLeaderboard}
              pb10kLeaderboard={runningLeagueHome.pb10kLeaderboard}
              pbHalfLeaderboard={runningLeagueHome.pbHalfLeaderboard}
              pbFullLeaderboard={runningLeagueHome.pbFullLeaderboard}
              mileageLeaderboard={runningLeagueHome.mileageLeaderboard}
              scoreLeaderboard={runningLeagueHome.scoreLeaderboard}
              rankingBundle={runningLeagueHome.rankingBundle}
              participant={runningLeagueHome.participant}
              pbRecords={runningLeagueHome.pbRecords}
              mileageLogs={runningLeagueHome.mileageLogs}
              tableReady={runningLeagueHome.tableReady}
              readOnly={adminPreview}
              rankingsError={runningLeagueHome.rankingsError}
              highlightMemberId={memberId}
              runningLeagueDetailHref={runningLeagueHref}
              beatRivalMemberId={
                portalDisplay?.beatRivalMemberId ??
                runningLeagueHome.league?.beat_rival_member_id ??
                null
              }
              portalLeagueLabel={portalDisplay?.leagueLabel}
              portalTitle={portalDisplay?.portalTitle}
              portalRankingReferenceDate={portalDisplay?.rankingReferenceDate ?? null}
              portalRankingCycleStartDate={portalDisplay?.rankingCycleStartDate ?? null}
              portalRankingCaption={portalDisplay?.rankingCaption ?? null}
              portalHeaderStyle={portalDisplay?.headerStyle}
              portalRankingCaptionStyle={portalDisplay?.rankingCaptionStyle}
              canManageTeamBattle={canManageTeamBattle}
              hideTeamBattle
              showBrandHeader={false}
              showPortalShell={false}
              canStaffManageAttendance={canStaffManageAttendance}
            />
          ) : null}
          {runningLeagueHome && !adminPreview ? (
            <MemberMileageLogCard
              participant={runningLeagueHome.participant}
              mileageLogs={runningLeagueHome.mileageLogs}
              tableReady={runningLeagueHome.tableReady}
              variant="embedded"
              portalRecordReady={runningLeagueHome.tableReady}
            />
          ) : null}
        </div>
      ) : null}
      {part !== 'tabs' && tab === 'battle' ? (
        <div className="overflow-hidden rounded-xl border border-lime-400/30 bg-zinc-950/90">
          <TeamBattlePanel
            highlightMemberId={memberId}
            canManage={canManageTeamBattle}
          />
        </div>
      ) : null}
      {part !== 'tabs' && tab === 'gear' ? (
        <div className="flex flex-col gap-2.5 sm:gap-4">
          <RunningBadgeShelfSection memberId={memberId} celebrate={!adminPreview} />
          <MemberRunningShoesSection memberId={memberId} readOnly={adminPreview} />
        </div>
      ) : null}
    </>
  )
}

function MemberSummaryCardCarousel({ children }: { children: ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const itemCount = Children.count(children)

  useEffect(() => {
    const container = scrollRef.current
    if (!container || itemCount === 0) return

    const updateActiveIndex = () => {
      const firstItem = container.children[0] as HTMLElement | undefined
      if (!firstItem) return

      const gapValue = getComputedStyle(container).gap.split(' ')[0]
      const gap = Number.parseFloat(gapValue) || 10
      const step = firstItem.offsetWidth + gap
      if (step <= 0) return

      const nextIndex = Math.round(container.scrollLeft / step)
      setActiveIndex(Math.min(Math.max(nextIndex, 0), itemCount - 1))
    }

    updateActiveIndex()
    container.addEventListener('scroll', updateActiveIndex, { passive: true })
    window.addEventListener('resize', updateActiveIndex)

    return () => {
      container.removeEventListener('scroll', updateActiveIndex)
      window.removeEventListener('resize', updateActiveIndex)
    }
  }, [itemCount])

  function scrollToIndex(index: number) {
    const container = scrollRef.current
    if (!container) return

    const target = container.children[index] as HTMLElement | undefined
    target?.scrollIntoView({
      behavior: 'smooth',
      inline: 'start',
      block: 'nearest',
    })
  }

  return (
    <div className="space-y-2 lg:space-y-0">
      <div
        ref={scrollRef}
        className={cn(
          'flex gap-2.5 overflow-x-auto pb-0.5 pr-1 snap-x snap-mandatory',
          '[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          'lg:grid lg:grid-cols-5 lg:gap-3 lg:overflow-visible lg:snap-none lg:pr-0',
        )}
      >
        {children}
      </div>

      <div className="flex items-center justify-center gap-1.5 pt-0.5 lg:hidden">
        {Array.from({ length: itemCount }, (_, index) => (
          <button
            key={index}
            type="button"
            onClick={() => scrollToIndex(index)}
            className={cn(
              'h-1.5 rounded-full transition-all duration-200',
              index === activeIndex
                ? 'w-3.5 bg-zinc-400'
                : 'w-1.5 bg-zinc-600/70',
            )}
            aria-label={`회원 정보 ${index + 1}번째 카드`}
          />
        ))}
      </div>
    </div>
  )
}

function ProfileSummaryCard({
  memberId,
  name,
  sportProfile,
  school,
  instructorName,
  compact = false,
  className,
}: {
  memberId: string
  name: string
  sportProfile: string | null
  school?: string | null
  instructorName: string
  compact?: boolean
  className?: string
}) {
  const metaLine = [
    sportProfile,
    school?.trim() || null,
    `담당 코치: ${instructorName}`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Card
      className={cn(
        compact ? 'h-full' : 'h-full md:h-[158px]',
        className,
      )}
    >
      <CardContent
        className={cn(
          'grid h-full gap-0',
          compact
            ? 'min-h-[108px] grid-rows-[auto_1fr_auto] px-3 py-3'
            : 'min-h-[132px] grid-rows-[auto_1fr_auto] px-3.5 py-3.5 sm:px-4 sm:py-4 md:min-h-0',
        )}
      >
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <User className="h-3.5 w-3.5 shrink-0 opacity-70" />
          <span className="truncate">내 정보</span>
        </p>
        <p
          className={cn(
            'flex min-w-0 items-center gap-1.5 font-bold leading-none',
            compact ? 'text-xl' : 'text-2xl md:text-[26px]',
          )}
        >
          <span className="truncate">{name}</span>
          <FeaturedRunningBadgeMark memberId={memberId} size={20} />
        </p>
        <p className="min-w-0 break-keep text-xs leading-snug text-muted-foreground md:text-[13px]">
          {metaLine}
        </p>
      </CardContent>
    </Card>
  )
}

function SummaryCard({
  title,
  icon,
  value,
  valueClassName,
  hint,
  actionHref,
  actionLabel,
  actionEmphasis = false,
  compact = false,
  className,
  footer,
}: {
  title: string
  icon: ReactNode
  value: string
  valueClassName?: string
  hint: string
  actionHref?: string
  actionLabel?: string
  actionEmphasis?: boolean
  compact?: boolean
  className?: string
  footer?: ReactNode
}) {
  const hasAction = Boolean(actionHref && actionLabel)
  const hasFooter = Boolean(footer)

  return (
    <Card
      className={cn(
        compact ? 'h-full' : 'h-full md:h-[158px]',
        className,
      )}
    >
      <CardContent
        className={cn(
          'grid h-full gap-0',
          compact
            ? cn(
                'min-h-[108px] px-3 py-3',
                hasAction || hasFooter
                  ? 'grid-rows-[auto_1fr_auto_auto] gap-y-1.5'
                  : 'grid-rows-[auto_1fr_auto]',
              )
            : cn(
                'min-h-[132px] px-3.5 py-3.5 sm:px-4 sm:py-4 md:min-h-0',
                hasAction || hasFooter
                  ? 'grid-rows-[auto_1fr_auto_auto] gap-y-1.5'
                  : 'grid-rows-[auto_1fr_auto]',
              ),
        )}
      >
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          {icon}
          <span className="truncate">{title}</span>
        </p>
        <p
          className={cn(
            'flex items-center font-bold leading-none tabular-nums',
            compact ? 'text-xl' : 'text-2xl md:text-[26px]',
            valueClassName,
          )}
        >
          {value}
        </p>
        <p className="text-xs leading-snug text-muted-foreground md:text-[13px]">
          {hint}
        </p>
        {footer}
        {hasAction ? (
          <Button
            asChild
            size="sm"
            variant={actionEmphasis ? 'default' : 'outline'}
            className={cn(
              'w-full justify-center',
              compact ? 'h-8 px-2 text-xs' : 'h-9 text-xs sm:text-sm',
            )}
          >
            <Link href={actionHref!} scroll={false}>
              {actionLabel}
              <ChevronRight className="ml-0.5 h-3.5 w-3.5 shrink-0" />
            </Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  )
}

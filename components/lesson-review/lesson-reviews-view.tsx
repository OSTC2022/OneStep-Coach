'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, RefreshCw, Search, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  searchMembersForLevel,
  sendLessonReviewNotifications,
  setLessonReviewAutoSend,
  setManualMemberLevel,
  type LessonReviewDashboard,
  type LessonReviewDashboardRecipient,
  type LessonReviewSettingsInfo,
  type MemberLevelRow,
} from '@/lib/actions/lesson-review'
import { LESSON_REVIEW_TEMPLATE_BODY } from '@/lib/lesson-review/messaging'
import { LEVEL_LABELS, type MemberLevel } from '@/lib/lesson-review/types'
import { cn } from '@/lib/utils'
import { LessonAftercareLauncher } from '@/components/lesson-aftercare/lesson-aftercare-launcher'
import {
  ConditionBadge,
  formatDateTimeShort,
  formatKoreanDate,
  IntensityBadge,
  NotifyBadge,
} from './shared'

type Props = {
  dashboard: LessonReviewDashboard
  settings: LessonReviewSettingsInfo
  manualLevels: MemberLevelRow[]
  days: number
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card/60 p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {sub ? <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p> : null}
    </div>
  )
}

function pctLabel(value: number | null): string {
  return value == null ? '-' : `${value}%`
}

export function LessonReviewsView({ dashboard, settings, manualLevels, days }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [autoSend, setAutoSend] = useState(settings.autoSendEnabled)

  if (!settings.ready || !dashboard.ok) {
    const message = !dashboard.ok ? dashboard.error : '레슨 리포트 테이블이 아직 없습니다.'
    return (
      <div className="space-y-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
        <p className="font-semibold text-amber-200">아직 사용할 수 없습니다</p>
        <p className="text-amber-100/90">{message}</p>
        <p className="text-xs text-muted-foreground">
          Supabase 대시보드 → SQL Editor 에서 <code>supabase/add-lesson-review-system.sql</code> 을 한 번 실행하면
          바로 사용할 수 있습니다. (새 lesson_ 테이블만 만들며 기존 데이터는 바뀌지 않습니다)
        </p>
      </div>
    )
  }

  function send(ids: { reviewId?: string; reviewMemberIds?: string[] }) {
    startTransition(async () => {
      const res = await sendLessonReviewNotifications(ids)
      if (!res.ok) {
        toast.error('발송 실패', { description: res.error })
        return
      }
      const d = res.delivery
      toast.success(
        `${res.sendMode.mode === 'mock' ? '모의 ' : ''}발송 처리: 성공 ${d.sent + d.mock} · 실패 ${d.failed} · 불가 ${d.skipped}${d.already ? ` · 이미 발송 ${d.already}` : ''}`,
      )
      router.refresh()
    })
  }

  function toggleAutoSend(next: boolean) {
    setAutoSend(next)
    startTransition(async () => {
      const res = await setLessonReviewAutoSend(next)
      if (!res.ok) {
        setAutoSend(!next)
        toast.error('설정 저장 실패', { description: res.error })
        return
      }
      toast.success(next ? '자동 발송을 켰습니다' : '자동 발송을 껐습니다')
      router.refresh()
    })
  }

  const { totals } = dashboard
  const canSend = (r: LessonReviewDashboardRecipient) =>
    r.notifyStatus === 'pending' ||
    r.notifyStatus === 'failed' ||
    r.notifyStatus === 'skipped' ||
    (settings.sendMode.mode === 'live' && r.notifyStatus === 'mock_sent')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <LessonAftercareLauncher />
        <span
          className={cn(
            'rounded-full border px-2.5 py-1 text-xs font-semibold',
            settings.sendMode.mode === 'live'
              ? 'border-red-500/40 bg-red-500/10 text-red-300'
              : 'border-violet-500/40 bg-violet-500/10 text-violet-300',
          )}
        >
          {settings.sendMode.mode === 'live' ? '실제 발송' : '모의 발송 (실제 발송 OFF)'}
        </span>
        <span
          className={cn(
            'rounded-full border px-2.5 py-1 text-xs font-semibold',
            autoSend
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-border bg-muted/40 text-muted-foreground',
          )}
        >
          자동 발송 {autoSend ? 'ON' : 'OFF'}
        </span>
        <div className="ml-auto flex items-center gap-1.5 text-xs">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => router.push(`/dashboard/lesson-reviews?days=${d}`)}
              className={cn(
                'rounded-md border px-2 py-1',
                days === d ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-muted',
              )}
            >
              최근 {d}일
            </button>
          ))}
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => router.refresh()} aria-label="새로고침">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="종료한 레슨" value={`${totals.lessons}`} sub="레슨 그룹 수" />
        <StatCard label="출석 인원(리포트 대상)" value={`${totals.attendees}`} />
        <StatCard
          label="알림톡 발송 성공률"
          value={pctLabel(totals.notifyRate)}
          sub={`${totals.notifySucceeded} / ${totals.notifyTried}`}
        />
        <StatCard
          label="리포트 열람률"
          value={pctLabel(totals.viewRate)}
          sub={`${totals.viewed} / ${totals.notifySucceeded}`}
        />
        <StatCard
          label="자율 훈련 완료율"
          value={pctLabel(totals.completionRate)}
          sub={`${totals.completed} / ${totals.attendees}`}
        />
      </div>

      <Tabs defaultValue="lessons">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="lessons">레슨별 현황</TabsTrigger>
          <TabsTrigger value="members">회원별 최근 훈련</TabsTrigger>
          <TabsTrigger value="alerts">
            피로·통증 {dashboard.conditionAlerts.length > 0 ? `(${dashboard.conditionAlerts.length})` : ''}
          </TabsTrigger>
          <TabsTrigger value="unviewed">
            미확인 {dashboard.unviewed.length > 0 ? `(${dashboard.unviewed.length})` : ''}
          </TabsTrigger>
          <TabsTrigger value="settings">설정</TabsTrigger>
        </TabsList>

        {/* ── 레슨별 */}
        <TabsContent value="lessons" className="space-y-3">
          {dashboard.reviews.length === 0 && (
            <p className="rounded-md border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
              아직 종료한 레슨이 없습니다. 수업현황에서 「레슨 종료」 버튼을 눌러 시작하세요.
            </p>
          )}
          {dashboard.reviews.map((review) => {
            const sendable = review.recipients.filter(canSend)
            return (
              <section key={review.id} className="rounded-lg border border-border bg-card/50">
                <header className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
                  <span className="text-sm font-semibold">
                    {formatKoreanDate(review.lessonDate)}
                    {review.startTime ? ` ${review.startTime.slice(0, 5)}` : ''}
                  </span>
                  <span className="text-sm text-primary">{review.trainingLabel}</span>
                  <IntensityBadge intensity={review.intensity} />
                  {review.instructorName && (
                    <span className="text-xs text-muted-foreground">{review.instructorName} 강사</span>
                  )}
                  {review.focusLabels.length > 0 && (
                    <span className="text-xs text-muted-foreground">· {review.focusLabels.join(', ')}</span>
                  )}
                  <span className="ml-auto text-xs text-muted-foreground">출석 {review.recipients.length}명</span>
                  {sendable.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      disabled={pending}
                      onClick={() => send({ reviewId: review.id })}
                    >
                      {pending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Send className="mr-1 h-3 w-3" />}
                      미발송 {sendable.length}명 발송
                    </Button>
                  )}
                </header>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-muted-foreground">
                      <tr className="border-b border-border/60 text-left">
                        <th className="px-3 py-1.5 font-medium">회원</th>
                        <th className="px-2 py-1.5 font-medium">수준</th>
                        <th className="px-2 py-1.5 font-medium">알림톡</th>
                        <th className="px-2 py-1.5 font-medium">열람</th>
                        <th className="px-2 py-1.5 font-medium">자율 훈련</th>
                        <th className="px-2 py-1.5 font-medium">컨디션</th>
                        <th className="px-2 py-1.5" />
                      </tr>
                    </thead>
                    <tbody>
                      {review.recipients.map((r) => (
                        <tr key={r.id} className="border-b border-border/40 last:border-0">
                          <td className="px-3 py-1.5 font-medium">{r.memberName}</td>
                          <td className="px-2 py-1.5 text-muted-foreground">{r.levelLabel}</td>
                          <td className="px-2 py-1.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <NotifyBadge status={r.notifyStatus} />
                              {r.notifyAttempts > 0 && (
                                <span className="text-[10px] text-muted-foreground">{r.notifyAttempts}회</span>
                              )}
                            </div>
                            {r.notifyLastError && (
                              <p className="mt-0.5 max-w-[16rem] text-[10px] text-red-300">{r.notifyLastError}</p>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-muted-foreground">
                            {r.viewedAt ? `${formatDateTimeShort(r.viewedAt)} (${r.viewCount})` : '미열람'}
                          </td>
                          <td className="px-2 py-1.5">{r.completedAt ? '완료' : '-'}</td>
                          <td className="px-2 py-1.5">{r.condition ? <ConditionBadge condition={r.condition} /> : '-'}</td>
                          <td className="px-2 py-1.5 text-right">
                            {canSend(r) && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-6 px-2 text-[11px]"
                                disabled={pending}
                                onClick={() => send({ reviewMemberIds: [r.id] })}
                              >
                                {r.notifyStatus === 'failed' ? '재발송' : '발송'}
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )
          })}
        </TabsContent>

        {/* ── 회원별 최근 훈련 */}
        <TabsContent value="members">
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr className="border-b border-border text-left">
                  <th className="px-3 py-2 font-medium">회원</th>
                  <th className="px-2 py-2 font-medium">최근 레슨</th>
                  <th className="px-2 py-2 font-medium">훈련</th>
                  <th className="px-2 py-2 font-medium">강도</th>
                  <th className="px-2 py-2 font-medium">자율 훈련</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.recentByMember.map((row) => (
                  <tr key={row.memberId} className="border-b border-border/40 last:border-0">
                    <td className="px-3 py-1.5 font-medium">{row.memberName}</td>
                    <td className="px-2 py-1.5">{formatKoreanDate(row.lessonDate)}</td>
                    <td className="px-2 py-1.5">{row.trainingLabel}</td>
                    <td className="px-2 py-1.5">
                      <IntensityBadge intensity={row.intensity} />
                    </td>
                    <td className="px-2 py-1.5">{row.completed ? '완료' : '미완료'}</td>
                  </tr>
                ))}
                {dashboard.recentByMember.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-muted-foreground">
                      기록이 없습니다.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* ── 피로/통증 */}
        <TabsContent value="alerts">
          <div className="space-y-2">
            {dashboard.conditionAlerts.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/50 px-3 py-2 text-sm">
                <span className="font-semibold">{r.memberName}</span>
                {r.condition && <ConditionBadge condition={r.condition} />}
                <span className="text-xs text-muted-foreground">
                  {formatKoreanDate(r.lessonDate)} 레슨 · 등록 {formatDateTimeShort(r.conditionAt)}
                </span>
                {r.conditionNote && <span className="text-xs">“{r.conditionNote}”</span>}
              </div>
            ))}
            {dashboard.conditionAlerts.length === 0 && (
              <p className="rounded-md border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                피로·통증을 등록한 회원이 없습니다.
              </p>
            )}
          </div>
        </TabsContent>

        {/* ── 미확인 */}
        <TabsContent value="unviewed">
          <div className="space-y-2">
            {dashboard.unviewed.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/50 px-3 py-2 text-sm">
                <span className="font-semibold">{r.memberName}</span>
                <span className="text-xs text-muted-foreground">
                  {formatKoreanDate(r.lessonDate)} 레슨 · 발송 {formatDateTimeShort(r.notifySentAt)}
                </span>
                <NotifyBadge status={r.notifyStatus} />
              </div>
            ))}
            {dashboard.unviewed.length === 0 && (
              <p className="rounded-md border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                {dashboard.totals.notifySucceeded === 0
                  ? '아직 발송된 리포트가 없습니다.'
                  : '모든 발송 리포트가 열람되었습니다.'}
              </p>
            )}
          </div>
        </TabsContent>

        {/* ── 설정 */}
        <TabsContent value="settings" className="space-y-4">
          <section className="space-y-3 rounded-lg border border-border bg-card/50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">알림톡 자동 발송</p>
                <p className="text-xs text-muted-foreground">
                  켜면 「레슨 종료」 확정 시 출석 회원에게 바로 발송합니다. 끄면 발송 대기로 저장됩니다.
                </p>
              </div>
              <Switch checked={autoSend} onCheckedChange={toggleAutoSend} disabled={pending} />
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3 text-xs">
              <p className="font-semibold">
                현재 발송 방식: {settings.sendMode.mode === 'live' ? '실제 발송' : '모의 발송'}
              </p>
              <p className="mt-0.5 text-muted-foreground">{settings.sendMode.reason}</p>
              <p className="mt-2">
                템플릿 ID 설정: {settings.templateIdConfigured ? '있음' : '없음'}
                {settings.templateStatus ? ` · 상태 ${settings.templateStatus}` : ''}
                {settings.templateName ? ` · ${settings.templateName}` : ''}
              </p>
              {settings.templateError && <p className="mt-1 text-red-300">{settings.templateError}</p>}
              <p className="mt-2 text-muted-foreground">
                실제 발송은 승인된 알림톡 템플릿이 준비된 뒤에만 켜집니다.
              </p>
            </div>
          </section>

          <section className="space-y-2 rounded-lg border border-border bg-card/50 p-4">
            <p className="text-sm font-semibold">알림톡 템플릿 본문 (Solapi 등록용)</p>
            <pre className="whitespace-pre-wrap rounded-md border border-border bg-muted/30 p-3 text-xs leading-relaxed">
              {LESSON_REVIEW_TEMPLATE_BODY}
            </pre>
            <p className="text-[11px] text-muted-foreground">
              변수: #{'{회원명}'} #{'{레슨일자}'} #{'{훈련유형}'} #{'{리포트ID}'} · 버튼(웹링크):{' '}
              <code>https://사이트주소/dashboard/my/lessons/#{'{리포트ID}'}</code>
            </p>
          </section>

          <MemberLevelPanel initial={manualLevels} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function MemberLevelPanel({ initial }: { initial: MemberLevelRow[] }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Array<{ id: string; name: string; sport: string | null }>>([])
  const [searching, setSearching] = useState(false)

  async function search() {
    if (!query.trim()) return
    setSearching(true)
    setResults(await searchMembersForLevel(query))
    setSearching(false)
  }

  function save(memberId: string, level: number | null) {
    startTransition(async () => {
      const res = await setManualMemberLevel(memberId, level)
      if (!res.ok) {
        toast.error('저장 실패', { description: res.error })
        return
      }
      toast.success(level == null ? '수동 지정을 해제했습니다' : '수준을 저장했습니다')
      setResults([])
      router.refresh()
    })
  }

  return (
    <section className="space-y-3 rounded-lg border border-border bg-card/50 p-4">
      <div>
        <p className="text-sm font-semibold">회원 훈련 수준 직접 지정</p>
        <p className="text-xs text-muted-foreground">
          지정하지 않으면 러닝 기록(5K 환산)으로 자동 판정하고, 기록이 없으면 걷기·가벼운 조깅 위주의 보수적 가이드를
          제공합니다.
        </p>
      </div>
      <div className="flex gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void search()}
          placeholder="회원 이름 검색"
          className="h-8 text-xs"
        />
        <Button size="sm" variant="outline" className="h-8" onClick={() => void search()} disabled={searching}>
          <Search className="h-3.5 w-3.5" />
        </Button>
      </div>
      {results.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border text-xs">
          {results.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
              <span className="font-medium">{m.name}</span>
              <span className="text-muted-foreground">{m.sport ?? ''}</span>
              <span className="ml-auto flex gap-1">
                {([1, 2, 3, 4, 5] as MemberLevel[]).map((lv) => (
                  <Button key={lv} size="sm" variant="outline" className="h-6 px-2 text-[11px]" disabled={pending} onClick={() => save(m.id, lv)}>
                    {lv}
                  </Button>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {initial.length > 0 && (
        <ul className="divide-y divide-border rounded-md border border-border text-xs">
          {initial.map((row) => (
            <li key={row.memberId} className="flex items-center gap-2 px-3 py-1.5">
              <span className="font-medium">{row.memberName}</span>
              <span className="text-primary">{LEVEL_LABELS[row.level as MemberLevel] ?? row.level}</span>
              <Button size="sm" variant="ghost" className="ml-auto h-6 px-2 text-[11px]" disabled={pending} onClick={() => save(row.memberId, null)}>
                해제
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

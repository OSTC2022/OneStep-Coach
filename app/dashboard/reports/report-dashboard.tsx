'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type {
  InstructorPayrollRow,
  MonthlyRevenueDetail,
  MonthlyRevenueTrendPoint,
} from '@/lib/actions/reports'
import {
  deleteMonthlyRevenueLine,
  getMonthlyRevenueDetail,
  updateMonthlyRevenueLine,
  type MonthlyRevenueLine,
} from '@/lib/actions/reports'
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  CalendarCheck,
  Users,
  UserPlus,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'

interface ReportDashboardProps {
  selectedMonth: string
  previousMonth: string
  isCurrentMonth: boolean
  daysInSelectedMonth: number
  stats: {
    thisMonthRevenue: number
    lastMonthRevenue: number
    thisMonthLessons: number
    lastMonthLessons: number
    totalMembers: number
    activeMembers: number
    newMembersThisMonth: number
    totalInstructorPay: number
  }
  instructorStats: { name: string; count: number }[]
  instructorPayroll: InstructorPayrollRow[]
  sportStats: Record<string, number>
  monthlyRevenueTrend: MonthlyRevenueTrendPoint[]
}

const revenueChartConfig = {
  revenue: {
    label: '매출',
    theme: {
      light: '#84cc16',
      dark: '#a3e635',
    },
  },
} satisfies ChartConfig

function formatMonthTitle(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number)
  if (!year || !month) return monthKey
  return `${year}년 ${month}월`
}

function shiftMonthKey(monthKey: string, direction: 'prev' | 'next'): string {
  const [year, month] = monthKey.split('-').map(Number)
  const date = new Date(year, month - 1 + (direction === 'next' ? 1 : -1), 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function currentMonthKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function ReportDashboard({
  selectedMonth,
  previousMonth,
  isCurrentMonth,
  daysInSelectedMonth,
  stats,
  instructorStats,
  instructorPayroll,
  sportStats,
  monthlyRevenueTrend,
}: ReportDashboardProps) {
  const router = useRouter()
  const [detailMonth, setDetailMonth] = useState<string | null>(null)
  const monthTitle = formatMonthTitle(selectedMonth)
  const previousMonthTitle = formatMonthTitle(previousMonth)
  const periodLabel = isCurrentMonth ? '이번 달' : monthTitle

  const revenueChange =
    stats.lastMonthRevenue > 0
      ? (
          ((stats.thisMonthRevenue - stats.lastMonthRevenue) /
            stats.lastMonthRevenue) *
          100
        ).toFixed(1)
      : '0'
  const lessonsChange =
    stats.lastMonthLessons > 0
      ? (
          ((stats.thisMonthLessons - stats.lastMonthLessons) /
            stats.lastMonthLessons) *
          100
        ).toFixed(1)
      : '0'

  const sortedSports = Object.entries(sportStats).sort((a, b) => b[1] - a[1])
  const totalSportMembers = Object.values(sportStats).reduce(
    (sum, count) => sum + count,
    0,
  )

  const chartData = monthlyRevenueTrend.map((point) => ({
    ...point,
    shortLabel: `${Number(point.month.slice(5))}월`,
    revenueManwon: Math.round(point.revenue / 10000),
  }))

  function goToMonth(month: string) {
    if (!month) return
    router.push(`/dashboard/reports?month=${month}`)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="지난 달"
            onClick={() => goToMonth(shiftMonthKey(selectedMonth, 'prev'))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Input
            type="month"
            value={selectedMonth}
            onChange={(event) => goToMonth(event.target.value)}
            className="w-auto"
          />
          <Button
            variant="outline"
            size="icon"
            aria-label="다음 달"
            disabled={selectedMonth >= currentMonthKey()}
            onClick={() => goToMonth(shiftMonthKey(selectedMonth, 'next'))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <Button
          variant="outline"
          disabled={isCurrentMonth}
          onClick={() => goToMonth(currentMonthKey())}
        >
          이번 달
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {periodLabel} 매출
            </CardTitle>
            <DollarSign className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {(stats.thisMonthRevenue / 10000).toLocaleString()}만원
            </div>
            <div className="mt-1 flex items-center gap-1">
              {Number(revenueChange) >= 0 ? (
                <>
                  <TrendingUp className="h-4 w-4 text-green-400" />
                  <span className="text-xs text-green-400">+{revenueChange}%</span>
                </>
              ) : (
                <>
                  <TrendingDown className="h-4 w-4 text-red-400" />
                  <span className="text-xs text-red-400">{revenueChange}%</span>
                </>
              )}
              <span className="text-xs text-muted-foreground">
                vs {previousMonthTitle}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {periodLabel} 수업
            </CardTitle>
            <CalendarCheck className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.thisMonthLessons}회</div>
            <div className="mt-1 flex items-center gap-1">
              {Number(lessonsChange) >= 0 ? (
                <>
                  <TrendingUp className="h-4 w-4 text-green-400" />
                  <span className="text-xs text-green-400">+{lessonsChange}%</span>
                </>
              ) : (
                <>
                  <TrendingDown className="h-4 w-4 text-red-400" />
                  <span className="text-xs text-red-400">{lessonsChange}%</span>
                </>
              )}
              <span className="text-xs text-muted-foreground">
                vs {previousMonthTitle}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              활성 회원
            </CardTitle>
            <Users className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.activeMembers}명</div>
            <p className="mt-1 text-xs text-muted-foreground">
              전체 {stats.totalMembers}명 중 (현재)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              신규 회원
            </CardTitle>
            <UserPlus className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">
              {stats.newMembersThisMonth}명
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{periodLabel} 가입</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" />
            월별 매출 추이
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {formatMonthTitle(monthlyRevenueTrend[0]?.month ?? selectedMonth)} ~{' '}
            {monthTitle} (만원) · 막대를 누르면 결제 상세
          </p>
        </CardHeader>
        <CardContent>
          {chartData.every((point) => point.revenue === 0) ? (
            <p className="py-10 text-center text-muted-foreground">
              표시할 매출 데이터가 없습니다.
            </p>
          ) : (
            <ChartContainer
              config={revenueChartConfig}
              className="aspect-[2/1] w-full max-md:aspect-[5/3]"
            >
              <BarChart
                data={chartData}
                margin={{ left: 4, right: 8, top: 8, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="shortLabel"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={40}
                  tickFormatter={(value) => `${value}`}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(value, _name, item) => {
                        const revenue = Number(
                          item?.payload?.revenue ?? Number(value) * 10000,
                        )
                        return (
                          <div className="flex flex-col gap-0.5">
                            <span className="font-medium">
                              {item?.payload?.label}
                            </span>
                            <span>{revenue.toLocaleString()}원</span>
                          </div>
                        )
                      }}
                    />
                  }
                />
                <Bar
                  dataKey="revenueManwon"
                  fill="var(--color-revenue)"
                  radius={[4, 4, 0, 0]}
                  cursor="pointer"
                  onClick={(bar) => {
                    const row = bar as {
                      month?: string
                      payload?: { month?: string }
                    }
                    const month = row.payload?.month ?? row.month
                    if (month) setDetailMonth(month)
                  }}
                />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <MonthlyRevenueDetailDialog
        month={detailMonth}
        onOpenChange={(open) => {
          if (!open) setDetailMonth(null)
        }}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              강사별 수업 현황 ({periodLabel})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {instructorStats.length === 0 ? (
              <p className="py-8 text-center text-muted-foreground">
                데이터가 없습니다.
              </p>
            ) : (
              <div className="space-y-4">
                {instructorStats
                  .sort((a, b) => b.count - a.count)
                  .map((instructor, index) => {
                    const maxCount = Math.max(
                      ...instructorStats.map((item) => item.count),
                    )
                    const percentage = (instructor.count / maxCount) * 100

                    return (
                      <div key={index} className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{instructor.name}</span>
                          <span className="font-bold text-primary">
                            {instructor.count}회
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-secondary">
                          <div
                            className="h-full rounded-full bg-primary max-md:transition-none md:transition-all md:duration-200"
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              종목별 회원 분포
            </CardTitle>
            <p className="text-sm text-muted-foreground">현재 활성 회원 기준</p>
          </CardHeader>
          <CardContent>
            {sortedSports.length === 0 ? (
              <p className="py-8 text-center text-muted-foreground">
                데이터가 없습니다.
              </p>
            ) : (
              <div className="space-y-4">
                {sortedSports.slice(0, 6).map(([sport, count], index) => {
                  const percentage = (
                    (count / totalSportMembers) *
                    100
                  ).toFixed(1)

                  return (
                    <div key={index} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{sport}</span>
                          <Badge variant="secondary" className="text-xs">
                            {percentage}%
                          </Badge>
                        </div>
                        <span className="text-muted-foreground">{count}명</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-primary/70 max-md:transition-none md:transition-all md:duration-200"
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>강사료 정산 ({periodLabel})</CardTitle>
          <p className="text-sm text-muted-foreground">
            같은 시간대 인원 기준 · 평일 3만/주말 4만 시작 + 추가 인원당 1만
          </p>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>강사</TableHead>
                <TableHead className="text-center">출석</TableHead>
                <TableHead className="hidden text-center sm:table-cell">
                  평일 타임
                </TableHead>
                <TableHead className="hidden text-center sm:table-cell">
                  주말 타임
                </TableHead>
                <TableHead className="text-right">강사료</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {instructorPayroll.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-8 text-center text-muted-foreground"
                  >
                    출석 수업이 없습니다.
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {instructorPayroll.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/dashboard/instructors?pay=${row.id}`}
                          className="text-primary hover:underline"
                        >
                          {row.name}
                        </Link>
                      </TableCell>
                      <TableCell className="text-center">
                        {row.totalLessons}
                      </TableCell>
                      <TableCell className="hidden text-center sm:table-cell">
                        {row.weekdaySlots}
                      </TableCell>
                      <TableCell className="hidden text-center sm:table-cell">
                        {row.weekendSlots}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {row.totalPay.toLocaleString()}원
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-secondary/50">
                    <TableCell className="font-bold">합계</TableCell>
                    <TableCell className="text-center font-bold">
                      {instructorPayroll.reduce(
                        (sum, row) => sum + row.totalLessons,
                        0,
                      )}
                    </TableCell>
                    <TableCell className="hidden text-center font-bold sm:table-cell">
                      {instructorPayroll.reduce(
                        (sum, row) => sum + row.weekdaySlots,
                        0,
                      )}
                    </TableCell>
                    <TableCell className="hidden text-center font-bold sm:table-cell">
                      {instructorPayroll.reduce(
                        (sum, row) => sum + row.weekendSlots,
                        0,
                      )}
                    </TableCell>
                    <TableCell className="text-right font-bold text-primary">
                      {stats.totalInstructorPay.toLocaleString()}원
                    </TableCell>
                  </TableRow>
                </>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>월간 요약 ({periodLabel})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-secondary/50 p-4 text-center">
              <p className="text-sm text-muted-foreground">평균 일일 수업</p>
              <p className="mt-1 text-xl font-bold">
                {(stats.thisMonthLessons / Math.max(1, daysInSelectedMonth)).toFixed(
                  1,
                )}
                회
              </p>
            </div>
            <div className="rounded-lg bg-secondary/50 p-4 text-center">
              <p className="text-sm text-muted-foreground">회원당 평균 수업</p>
              <p className="mt-1 text-xl font-bold">
                {stats.activeMembers > 0
                  ? (stats.thisMonthLessons / stats.activeMembers).toFixed(1)
                  : '0'}
                회
              </p>
            </div>
            <div className="rounded-lg bg-secondary/50 p-4 text-center">
              <p className="text-sm text-muted-foreground">회원 유지율</p>
              <p className="mt-1 text-xl font-bold">
                {stats.totalMembers > 0
                  ? ((stats.activeMembers / stats.totalMembers) * 100).toFixed(1)
                  : '0'}
                %
              </p>
            </div>
            <div className="rounded-lg bg-secondary/50 p-4 text-center">
              <p className="text-sm text-muted-foreground">수업당 평균 매출</p>
              <p className="mt-1 text-xl font-bold">
                {stats.thisMonthLessons > 0
                  ? Math.round(
                      stats.thisMonthRevenue / stats.thisMonthLessons,
                    ).toLocaleString()
                  : '0'}
                원
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function won(amount: number) {
  return `${amount.toLocaleString('ko-KR')}원`
}

const REVENUE_METHOD_OPTIONS = [
  { value: 'none', label: '미지정' },
  { value: 'card', label: '카드' },
  { value: 'cash', label: '현금' },
  { value: 'transfer', label: '계좌이체' },
  { value: 'mixed', label: '복합결제' },
] as const

function MonthlyRevenueDetailDialog({
  month,
  onOpenChange,
}: {
  month: string | null
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [detail, setDetail] = useState<MonthlyRevenueDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    if (!month) {
      setDetail(null)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    void getMonthlyRevenueDetail(month)
      .then((result) => {
        if (cancelled) return
        if (result.error || !result.data) {
          setDetail(null)
          setError(result.error ?? '매출 상세를 불러오지 못했습니다.')
          return
        }
        setDetail(result.data)
      })
      .catch(() => {
        if (!cancelled) setError('매출 상세를 불러오지 못했습니다.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [month])

  async function reloadDetail() {
    if (!month) return
    const result = await getMonthlyRevenueDetail(month)
    if (result.error || !result.data) {
      setError(result.error ?? '매출 상세를 불러오지 못했습니다.')
      return
    }
    setDetail(result.data)
    router.refresh()
  }

  async function handleSave(line: MonthlyRevenueLine, draft: RevenueLineDraft) {
    const amount = Math.round(Number(draft.amount))
    if (!draft.paidAt || !Number.isFinite(amount) || amount <= 0) {
      toast.error('날짜와 금액을 확인해 주세요.')
      return
    }
    setBusyId(line.id)
    try {
      const result = await updateMonthlyRevenueLine({
        lineId: line.id,
        amount,
        paidAt: draft.paidAt,
        paymentMethod: draft.method === 'none' ? null : draft.method,
      })
      if (result.error) {
        toast.error(result.error)
        return
      }
      toast.success('매출을 수정했습니다.')
      await reloadDetail()
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(line: MonthlyRevenueLine) {
    const message =
      line.source === '수업권'
        ? `${line.memberName} ${won(line.amount)} 결제를 매출에서 빼면 수업권도 휴지통으로 이동합니다. 계속할까요?`
        : `${line.memberName} ${won(line.amount)} 연장 결제만 매출에서 지웁니다. 수업권은 그대로 둡니다. 계속할까요?`
    if (!window.confirm(message)) return
    setBusyId(line.id)
    try {
      const result = await deleteMonthlyRevenueLine(line.id)
      if (result.error) {
        toast.error(result.error)
        return
      }
      toast.success('매출에서 뺐습니다.')
      await reloadDetail()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Dialog open={Boolean(month)} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(88dvh,760px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="shrink-0 border-b px-5 py-4 text-left">
          <DialogTitle>{detail?.label ?? formatMonthTitle(month ?? '')} 매출</DialogTitle>
          <DialogDescription>
            잘못 올라간 결제는 금액을 고치거나 매출에서 뺄 수 있습니다. 수업권을 빼면 그 수업권은 휴지통으로 갑니다.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              불러오는 중…
            </div>
          ) : error ? (
            <p className="py-12 text-center text-sm text-destructive">{error}</p>
          ) : detail ? (
            <>
              <div>
                <p className="text-2xl font-bold">{won(detail.total)}</p>
                <p className="text-xs text-muted-foreground">
                  결제 {detail.lines.length}건
                </p>
              </div>

              <BucketRow title="매출 출처" buckets={detail.bySource} />
              <BucketRow title="결제 수단" buckets={detail.byMethod} />
              <BucketRow title="종목" buckets={detail.bySport} />

              {detail.lines.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  이 달에 잡힌 결제가 없습니다.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>날짜</TableHead>
                      <TableHead>회원</TableHead>
                      <TableHead>출처</TableHead>
                      <TableHead>수단</TableHead>
                      <TableHead className="text-right">금액</TableHead>
                      <TableHead className="w-24 text-right">관리</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detail.lines.map((line) => (
                      <RevenueLineEditor
                        key={line.id}
                        line={line}
                        busy={busyId === line.id}
                        disabled={busyId != null}
                        onSave={(draft) => handleSave(line, draft)}
                        onDelete={() => handleDelete(line)}
                      />
                    ))}
                  </TableBody>
                </Table>
              )}
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}

type RevenueLineDraft = {
  paidAt: string
  amount: string
  method: string
}

function RevenueLineEditor({
  line,
  busy,
  disabled,
  onSave,
  onDelete,
}: {
  line: MonthlyRevenueLine
  busy: boolean
  disabled: boolean
  onSave: (draft: RevenueLineDraft) => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    setEditing(false)
  }, [line.id, line.amount, line.paidAt, line.paymentMethodCode])
  const [draft, setDraft] = useState<RevenueLineDraft>({
    paidAt: line.paidAt,
    amount: String(line.amount),
    method: line.paymentMethodCode || 'none',
  })

  function startEdit() {
    setDraft({
      paidAt: line.paidAt,
      amount: String(line.amount),
      method: line.paymentMethodCode || 'none',
    })
    setEditing(true)
  }

  if (editing) {
    return (
      <TableRow>
        <TableCell colSpan={6} className="bg-muted/30">
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1 text-[11px] text-muted-foreground">
              날짜
              <Input
                type="date"
                value={draft.paidAt}
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, paidAt: event.target.value }))
                }
                className="h-8 w-[9.5rem] text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px] text-muted-foreground">
              금액
              <Input
                inputMode="numeric"
                value={draft.amount}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    amount: event.target.value.replace(/[^\d]/g, ''),
                  }))
                }
                className="h-8 w-28 text-xs"
              />
            </label>
            <label className="space-y-1 text-[11px] text-muted-foreground">
              수단
              <Select
                value={draft.method}
                onValueChange={(value) =>
                  setDraft((prev) => ({ ...prev, method: value }))
                }
              >
                <SelectTrigger className="h-8 w-28 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REVENUE_METHOD_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <Button
              type="button"
              size="sm"
              className="h-8"
              disabled={busy}
              onClick={() => onSave(draft)}
            >
              저장
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              취소
            </Button>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {line.memberName} · {line.source}
            {line.source === '월정액 연장'
              ? ' · 수단은 이 수업권의 결제 수단도 함께 바뀝니다.'
              : ''}
          </p>
        </TableCell>
      </TableRow>
    )
  }

  return (
    <TableRow>
      <TableCell className="whitespace-nowrap text-xs">
        {line.paidAt.slice(5).replace('-', '/')}
      </TableCell>
      <TableCell>
        <div className="min-w-0">
          {line.memberId ? (
            <Link
              href={`/dashboard/members/${line.memberId}`}
              className="font-medium hover:underline"
            >
              {line.memberName}
            </Link>
          ) : (
            <span className="font-medium">{line.memberName}</span>
          )}
          <p className="text-[11px] text-muted-foreground">
            {[line.sport, line.planLabel].filter(Boolean).join(' · ') || '—'}
          </p>
        </div>
      </TableCell>
      <TableCell>
        <Badge variant="secondary">
          {line.planLabel.startsWith('월정액') && line.source === '수업권'
            ? '월정액'
            : line.source}
        </Badge>
      </TableCell>
      <TableCell className="text-xs">{line.paymentMethod}</TableCell>
      <TableCell className="text-right font-medium tabular-nums">
        {won(line.amount)}
      </TableCell>
      <TableCell className="text-right">
        <div className="flex justify-end gap-1">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            disabled={disabled}
            onClick={startEdit}
            aria-label="수정"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-destructive"
            disabled={disabled}
            onClick={onDelete}
            aria-label="삭제"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  )
}

function BucketRow({
  title,
  buckets,
}: {
  title: string
  buckets: MonthlyRevenueDetail['bySource']
}) {
  if (buckets.length === 0) return null
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <div className="flex flex-wrap gap-2">
        {buckets.map((bucket) => (
          <div
            key={bucket.label}
            className="rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs"
          >
            <span className="font-medium">{bucket.label}</span>
            <span className="ml-1.5 tabular-nums">{won(bucket.amount)}</span>
            <span className="ml-1 text-muted-foreground">{bucket.count}건</span>
          </div>
        ))}
      </div>
    </div>
  )
}

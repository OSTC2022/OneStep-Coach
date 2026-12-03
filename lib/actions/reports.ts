'use server'

import { createClient } from '@/lib/supabase/server'
import { createStaffDataClient } from '@/lib/supabase/staff-data-client'
import { buildInstructorPayroll } from '@/lib/instructor-pay'
import { INSTRUCTOR_LIST_SELECT } from '@/lib/supabase-selects'
import {
  isSessionPackageTrashEnabled,
  sumSessionPackageRevenue,
} from '@/lib/actions/sessions'
import { listPackageExtensionPayments } from '@/lib/session-package-utils'

export type InstructorPayrollRow = {
  id: string
  name: string
  totalLessons: number
  weekdaySlots: number
  weekendSlots: number
  weekdayPay: number
  weekendPay: number
  totalPay: number
}

export type MonthlyRevenueTrendPoint = {
  month: string
  label: string
  revenue: number
}

export type MonthlyRevenueLine = {
  id: string
  memberId: string | null
  memberName: string
  sport: string | null
  paidAt: string
  amount: number
  source: '수업권' | '월정액 연장'
  paymentMethod: string | null
  sessions: number | null
}

export type MonthlyRevenueBucket = {
  label: string
  amount: number
  count: number
}

export type MonthlyRevenueDetail = {
  month: string
  label: string
  total: number
  lines: MonthlyRevenueLine[]
  bySource: MonthlyRevenueBucket[]
  byMethod: MonthlyRevenueBucket[]
  bySport: MonthlyRevenueBucket[]
}

export type ReportDashboardData = {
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

function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

function formatMonthLabel(year: number, month: number): string {
  return `${year}년 ${month}월`
}

function parseMonthKey(monthKey?: string | null): { year: number; month: number } {
  const now = new Date()
  const match = monthKey?.trim().match(/^(\d{4})-(\d{2})$/)
  if (!match) {
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  }
  const year = Number(match[1])
  const month = Number(match[2])
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  }
  return { year, month }
}

function getMonthRange(year: number, month: number) {
  const start = new Date(year, month - 1, 1)
  const end = new Date(year, month, 0)
  return {
    startKey: formatLocalDateKey(start),
    endKey: formatLocalDateKey(end),
    monthKey: formatMonthKey(year, month),
    label: formatMonthLabel(year, month),
    dayCount: end.getDate(),
  }
}

function shiftMonth(year: number, month: number, delta: number) {
  const date = new Date(year, month - 1 + delta, 1)
  return { year: date.getFullYear(), month: date.getMonth() + 1 }
}

export async function getReportDashboardData(
  monthKey?: string | null,
): Promise<ReportDashboardData> {
  const supabase = await createClient()
  const now = new Date()
  const current = { year: now.getFullYear(), month: now.getMonth() + 1 }
  const selected = parseMonthKey(monthKey)
  const previous = shiftMonth(selected.year, selected.month, -1)

  const selectedRange = getMonthRange(selected.year, selected.month)
  const previousRange = getMonthRange(previous.year, previous.month)
  const isCurrentMonth =
    selected.year === current.year && selected.month === current.month

  const daysInSelectedMonth = isCurrentMonth
    ? Math.max(1, now.getDate())
    : selectedRange.dayCount

  const trendMonths = Array.from({ length: 12 }, (_, index) => {
    const point = shiftMonth(selected.year, selected.month, index - 11)
    return getMonthRange(point.year, point.month)
  })

  const nextMonthAfterSelected = shiftMonth(selected.year, selected.month, 1)
  const nextMonthStartKey = getMonthRange(
    nextMonthAfterSelected.year,
    nextMonthAfterSelected.month,
  ).startKey

  const [
    thisMonthRevenue,
    lastMonthRevenue,
    thisMonthLessonsRes,
    lastMonthLessonsRes,
    totalMembersRes,
    activeMembersRes,
    newMembersRes,
    instructorLessonsRes,
    payrollLessonsRes,
    instructorsRes,
    memberSportsRes,
    ...trendRevenues
  ] = await Promise.all([
    sumSessionPackageRevenue({
      paidFrom: selectedRange.startKey,
      paidTo: `${selectedRange.endKey}T23:59:59.999`,
    }),
    sumSessionPackageRevenue({
      paidFrom: previousRange.startKey,
      paidTo: `${previousRange.endKey}T23:59:59.999`,
    }),
    supabase
      .from('lessons')
      .select('id, attendance_status, lesson_date, instructor_id')
      .gte('lesson_date', selectedRange.startKey)
      .lte('lesson_date', selectedRange.endKey),
    supabase
      .from('lessons')
      .select('id, attendance_status, lesson_date, instructor_id')
      .gte('lesson_date', previousRange.startKey)
      .lte('lesson_date', previousRange.endKey),
    supabase
      .from('members')
      .select('id', { count: 'exact', head: true })
      .is('deleted_at', null),
    supabase
      .from('members')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true)
      .is('deleted_at', null),
    supabase
      .from('members')
      .select('id', { count: 'exact', head: true })
      .gte('registered_at', selectedRange.startKey)
      .lt('registered_at', nextMonthStartKey)
      .is('deleted_at', null),
    supabase
      .from('lessons')
      .select(
        'instructor_id, instructor:instructors(name), attendance_status',
      )
      .gte('lesson_date', selectedRange.startKey)
      .lte('lesson_date', selectedRange.endKey)
      .eq('attendance_status', 'present'),
    supabase
      .from('lessons')
      .select(
        'id, lesson_date, start_time, instructor_id, attendance_status, lesson_type, member_id, session_deducted, end_time, special_note, event_status, event_type, created_at, lesson_sessions(checked_in_at)',
      )
      .gte('lesson_date', selectedRange.startKey)
      .lte('lesson_date', selectedRange.endKey)
      .neq('event_type', 'recurring_master')
      .not('instructor_id', 'is', null),
    supabase
      .from('instructors')
      .select(INSTRUCTOR_LIST_SELECT)
      .eq('is_active', true),
    supabase
      .from('members')
      .select('sport')
      .eq('is_active', true)
      .is('deleted_at', null),
    ...trendMonths.map((range) =>
      sumSessionPackageRevenue({
        paidFrom: range.startKey,
        paidTo: `${range.endKey}T23:59:59.999`,
      }),
    ),
  ])

  const instructorStatsMap: Record<string, { name: string; count: number }> = {}
  instructorLessonsRes.data?.forEach((lesson) => {
    if (lesson.instructor_id && lesson.instructor) {
      const instructorData = lesson.instructor as { name: string }
      if (!instructorStatsMap[lesson.instructor_id]) {
        instructorStatsMap[lesson.instructor_id] = {
          name: instructorData.name,
          count: 0,
        }
      }
      instructorStatsMap[lesson.instructor_id].count++
    }
  })

  const sportStats: Record<string, number> = {}
  memberSportsRes.data?.forEach((member) => {
    const sport = member.sport || '미지정'
    sportStats[sport] = (sportStats[sport] || 0) + 1
  })

  const thisMonthLessons = thisMonthLessonsRes.data ?? []
  const lastMonthLessons = lastMonthLessonsRes.data ?? []
  const instructors = instructorsRes.data ?? []
  const instructorPayroll = buildInstructorPayroll(
    instructors,
    payrollLessonsRes.data ?? [],
  ).filter((row) => row.totalPay > 0 || row.totalLessons > 0)
  const totalInstructorPay = instructorPayroll.reduce(
    (sum, row) => sum + row.totalPay,
    0,
  )

  const monthlyRevenueTrend: MonthlyRevenueTrendPoint[] = trendMonths.map(
    (range, index) => ({
      month: range.monthKey,
      label: range.label,
      revenue: Number(trendRevenues[index]) || 0,
    }),
  )

  return {
    selectedMonth: selectedRange.monthKey,
    previousMonth: previousRange.monthKey,
    isCurrentMonth,
    daysInSelectedMonth,
    stats: {
      thisMonthRevenue,
      lastMonthRevenue,
      thisMonthLessons: thisMonthLessons.filter(
        (l) => l.attendance_status === 'present' && l.instructor_id,
      ).length,
      lastMonthLessons: lastMonthLessons.filter(
        (l) => l.attendance_status === 'present' && l.instructor_id,
      ).length,
      totalMembers: totalMembersRes.count ?? 0,
      activeMembers: activeMembersRes.count ?? 0,
      newMembersThisMonth: newMembersRes.count ?? 0,
      totalInstructorPay,
    },
    instructorStats: Object.values(instructorStatsMap),
    instructorPayroll,
    sportStats,
    monthlyRevenueTrend,
  }
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  card: '카드',
  cash: '현금',
  transfer: '계좌이체',
  mixed: '복합결제',
}

function paymentMethodLabel(value: string | null | undefined): string {
  if (!value) return '미지정'
  return PAYMENT_METHOD_LABELS[value] ?? value
}

function memberFields(member: unknown): {
  id: string | null
  name: string
  sport: string | null
} {
  const row = Array.isArray(member) ? member[0] : member
  if (!row || typeof row !== 'object') {
    return { id: null, name: '이름 없음', sport: null }
  }
  const record = row as { id?: string; name?: string; sport?: string | null }
  return {
    id: record.id ?? null,
    name: record.name?.trim() || '이름 없음',
    sport: record.sport?.trim() || null,
  }
}

function bucketBy(
  lines: MonthlyRevenueLine[],
  key: (line: MonthlyRevenueLine) => string,
): MonthlyRevenueBucket[] {
  const map = new Map<string, MonthlyRevenueBucket>()
  for (const line of lines) {
    const label = key(line)
    const current = map.get(label) ?? { label, amount: 0, count: 0 }
    current.amount += line.amount
    current.count += 1
    map.set(label, current)
  }
  return Array.from(map.values()).sort((a, b) => b.amount - a.amount)
}

type RevenuePackageRow = {
  id: string
  member_id: string | null
  total_sessions: number | null
  price: number | null
  paid_at: string | null
  payment_method: string | null
  note: string | null
  member: { id?: string; name?: string; sport?: string | null } | { id?: string; name?: string; sport?: string | null }[] | null
}

/** 월 그래프 막대 — 그달 결제자·매출 출처 */
export async function getMonthlyRevenueDetail(
  monthKey: string,
): Promise<{ data?: MonthlyRevenueDetail; error?: string }> {
  const parsed = parseMonthKey(monthKey)
  const range = getMonthRange(parsed.year, parsed.month)
  const paidFrom = range.startKey
  const paidTo = `${range.endKey}T23:59:59.999`

  const supabase = await createStaffDataClient()
  const trashEnabled = await isSessionPackageTrashEnabled()
  const select =
    'id, member_id, total_sessions, price, paid_at, payment_method, note, member:members(id, name, sport)'

  let purchaseQuery = supabase
    .from('session_packages')
    .select(select)
    .not('price', 'is', null)
    .gte('paid_at', paidFrom)
    .lte('paid_at', paidTo)
    .order('paid_at', { ascending: false })
    .limit(1000)

  let extensionQuery = supabase
    .from('session_packages')
    .select(select)
    .like('note', '%[[ext:%')
    .limit(2000)

  if (trashEnabled) {
    purchaseQuery = purchaseQuery.is('deleted_at', null)
    extensionQuery = extensionQuery.is('deleted_at', null)
  }

  let [purchases, extensions] = await Promise.all([purchaseQuery, extensionQuery])

  if (
    purchases.error?.code === '42703' ||
    purchases.error?.message?.includes('deleted_at') ||
    extensions.error?.code === '42703' ||
    extensions.error?.message?.includes('deleted_at')
  ) {
    ;[purchases, extensions] = await Promise.all([
      supabase
        .from('session_packages')
        .select(select)
        .not('price', 'is', null)
        .gte('paid_at', paidFrom)
        .lte('paid_at', paidTo)
        .order('paid_at', { ascending: false })
        .limit(1000),
      supabase
        .from('session_packages')
        .select(select)
        .like('note', '%[[ext:%')
        .limit(2000),
    ])
  }

  if (purchases.error || extensions.error) {
    console.error('getMonthlyRevenueDetail:', purchases.error ?? extensions.error)
    return { error: '매출 상세를 불러오지 못했습니다.' }
  }

  const lines: MonthlyRevenueLine[] = []

  for (const row of (purchases.data ?? []) as RevenuePackageRow[]) {
    const amount = Number(row.price) || 0
    if (amount <= 0) continue
    const member = memberFields(row.member)
    lines.push({
      id: `pkg:${row.id}`,
      memberId: row.member_id ?? member.id,
      memberName: member.name,
      sport: member.sport,
      paidAt: (row.paid_at ?? paidFrom).slice(0, 10),
      amount,
      source: '수업권',
      paymentMethod: paymentMethodLabel(row.payment_method),
      sessions: row.total_sessions,
    })
  }

  for (const row of (extensions.data ?? []) as RevenuePackageRow[]) {
    const member = memberFields(row.member)
    listPackageExtensionPayments(row.note).forEach((payment, index) => {
      if (payment.date < paidFrom || payment.date > range.endKey) return
      lines.push({
        id: `ext:${row.id}:${payment.date}:${payment.amount}:${index}`,
        memberId: row.member_id ?? member.id,
        memberName: member.name,
        sport: member.sport,
        paidAt: payment.date,
        amount: payment.amount,
        source: '월정액 연장',
        paymentMethod: paymentMethodLabel(row.payment_method),
        sessions: null,
      })
    })
  }

  lines.sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.amount - a.amount)

  const total = lines.reduce((sum, line) => sum + line.amount, 0)

  return {
    data: {
      month: range.monthKey,
      label: range.label,
      total,
      lines,
      bySource: bucketBy(lines, (line) => line.source),
      byMethod: bucketBy(lines, (line) => line.paymentMethod ?? '미지정'),
      bySport: bucketBy(lines, (line) => line.sport || '종목 없음'),
    },
  }
}

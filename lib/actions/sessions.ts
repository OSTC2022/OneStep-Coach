'use server'

import { getKstDateKey, shiftDateKey } from '@/lib/date'

import { requireRole } from '@/lib/actions/auth'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createStaffDataClient } from '@/lib/supabase/staff-data-client'
import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import type { SessionPackage, SessionPackageFormData } from '@/lib/types'
import {
  SESSION_PACKAGE_DETAIL_SELECT,
  SESSION_PACKAGE_DETAIL_SELECT_NO_PAUSE,
  SESSION_PACKAGE_LIST_SELECT,
  SESSION_PACKAGE_LIST_SELECT_LEGACY,
  SESSION_PACKAGE_LIST_SELECT_NO_PAUSE,
} from '@/lib/supabase-selects'
import { LIST_PAGE_SIZE } from '@/lib/list-pagination'
import {
  addDaysToDate,
  addMonthsToDate,
  diffCalendarDays,
  isMonthlyPlanPackage,
  isPackageUsableForLesson,
  isSessionPackagePaused,
  parseMonthlyPlanMonthsFromNote,
  calculateMonthlyPlanExpiryDate,
  calculateMonthlyRecurringExpiryDate,
  isMonthlyRecurringPlan,
  resolvePackagePeriodExpiryDate,
  appendPackageExtensionMarker,
  preservePackageExtensionMarkers,
  sumPackageExtensionAmounts,
} from '@/lib/session-package-utils'
import {
  pickSessionPackageIdForDeduction,
  type SessionPackageDeductionCandidate,
} from '@/lib/session-package-deduction'
import { settleNegativePackagesForNewPackage } from '@/lib/session-package-rollover'
import { fetchLastLessonDateByMember } from '@/lib/member-list-sort'

export type SessionPackageListOrderBy = 'created_at' | 'recent_lesson'

function mapSessionPackageError(message: string): string {
  if (message.includes('row-level security') || message.includes('permission denied')) {
    return (
      '수업권 저장 권한이 없습니다. .env.local에 SUPABASE_SERVICE_ROLE_KEY가 있는지 확인하거나, ' +
      'Supabase SQL Editor에서 supabase/fix-session-packages-rls.sql 을 실행해주세요.'
    )
  }
  if (message.includes("Could not find the table 'public.session_packages'")) {
    return 'session_packages 테이블이 없습니다. supabase/fix-session-packages.sql 을 실행해주세요.'
  }
  return message
}

function getSessionWriteClient() {
  try {
    return createServiceRoleClient()
  } catch {
    return null
  }
}

async function sessionWriteClient() {
  return getSessionWriteClient() ?? (await createClient())
}

const SESSION_PACKAGE_TRASH_SETUP_MESSAGE =
  '휴지통 기능을 사용하려면 Supabase SQL Editor에서 supabase/add-session-packages-deleted-at.sql 을 실행해주세요.'

const SESSION_PACKAGE_PAUSE_SETUP_MESSAGE =
  '월정액 일시정지 기능을 사용하려면 Supabase SQL Editor에서 supabase/add-session-package-pause.sql 을 실행해주세요.'

/** deleted_at 컬럼 존재 여부 — 매 요청 프로브 대신 짧게 캐시 */
let sessionPackageTrashEnabledCache: { value: boolean; at: number } | null = null
const SESSION_PACKAGE_TRASH_CACHE_MS = 5 * 60 * 1000

/** FULL / NO_PAUSE / LEGACY 스키마 모드 — 매 요청 폴백 재시도 방지 */
type PackageSelectMode = 'full' | 'no_pause' | 'legacy'
let packageSelectModeCache: { mode: PackageSelectMode; at: number } | null = null
const PACKAGE_SELECT_MODE_CACHE_MS = 10 * 60 * 1000

let monthlyRevenueCache: { value: number; at: number; monthKey: string } | null = null
const MONTHLY_REVENUE_CACHE_MS = 60 * 1000

/** 최근 수업순 정렬 시 전체 테이블 스캔 대신 윈도우 상한 */
const RECENT_LESSON_PACKAGE_SCAN_LIMIT = 200

function isPauseColumnMissingError(message?: string, code?: string) {
  return Boolean(
    message?.includes('paused_at') || message?.includes('total_paused_days'),
  )
}

function isDeletedAtMissingError(message?: string, code?: string) {
  if (isPauseColumnMissingError(message, code)) return false
  return code === '42703' || Boolean(message?.includes('deleted_at'))
}

function withDeletedAtDefault<T extends Record<string, unknown>>(row: T) {
  return {
    ...row,
    deleted_at: (row.deleted_at as string | null | undefined) ?? null,
    paused_at: (row.paused_at as string | null | undefined) ?? null,
    total_paused_days: (row.total_paused_days as number | null | undefined) ?? 0,
  }
}

function applyTrashFilter<T extends { is: (col: string, val: null) => T; not: (col: string, op: string, val: null) => T }>(
  query: T,
  trash?: boolean,
): T {
  if (trash) {
    return query.not('deleted_at', 'is', null)
  }
  return query.is('deleted_at', null)
}

export async function isSessionPackageTrashEnabled(): Promise<boolean> {
  const mode = getCachedPackageSelectMode()
  if (mode === 'full' || mode === 'no_pause') return true
  if (mode === 'legacy') return false

  const now = Date.now()
  if (
    sessionPackageTrashEnabledCache &&
    now - sessionPackageTrashEnabledCache.at < SESSION_PACKAGE_TRASH_CACHE_MS
  ) {
    return sessionPackageTrashEnabledCache.value
  }

  try {
    const supabase = await createStaffDataClient()
    const { error } = await supabase.from('session_packages').select('deleted_at').limit(1)
    const enabled = !error || !isDeletedAtMissingError(error.message, error.code)
    sessionPackageTrashEnabledCache = { value: enabled, at: now }
    return enabled
  } catch {
    sessionPackageTrashEnabledCache = { value: false, at: now }
    return false
  }
}

export async function getDeletedSessionPackagesCount(memberId?: string): Promise<number> {
  try {
    const supabase = await createStaffDataClient()
    let query = supabase
      .from('session_packages')
      .select('id', { count: 'exact', head: true })
      .not('deleted_at', 'is', null)

    if (memberId) {
      query = query.eq('member_id', memberId)
    }

    const { count, error } = await query

    if (error) return 0
    return count ?? 0
  } catch {
    return 0
  }
}

async function fetchSessionPackageRows(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  options: {
    memberId?: string
    isActive?: boolean
    trash?: boolean
    limit?: number
    offset?: number
    orderBy?: 'created_at' | 'deleted_at' | 'remaining_sessions'
    orderAsc?: boolean
    withCount?: boolean
    remainingMin?: number
    remainingMax?: number
    select: string
    useTrashFilter: boolean
  },
) {
  let query = supabase
    .from('session_packages')
    .select(options.select, options.withCount ? { count: 'exact' } : undefined)

  if (options.useTrashFilter) {
    query = applyTrashFilter(query, options.trash)
  } else if (options.trash) {
    return { data: null, error: null, count: 0 }
  }

  const orderBy = options.orderBy ?? 'created_at'
  const orderAsc = options.orderAsc ?? false
  query = query.order(orderBy, { ascending: orderAsc })

  if (options.memberId) {
    query = query.eq('member_id', options.memberId)
  }

  if (options.isActive !== undefined) {
    query = query.eq('is_active', options.isActive)
  }

  if (options.remainingMin != null) {
    query = query.gte('remaining_sessions', options.remainingMin)
  }

  if (options.remainingMax != null) {
    query = query.lte('remaining_sessions', options.remainingMax)
  }

  if (options.limit != null) {
    const offset = options.offset ?? 0
    query = query.range(offset, offset + options.limit - 1)
  }

  return query
}

function resolvePackageSelect(
  mode: PackageSelectMode,
  includeMemberJoin: boolean,
): string {
  if (!includeMemberJoin) {
    if (mode === 'full') return SESSION_PACKAGE_DETAIL_SELECT
    if (mode === 'no_pause') return SESSION_PACKAGE_DETAIL_SELECT_NO_PAUSE
    return 'id, member_id, total_sessions, remaining_sessions, price, paid_at, expires_at, payment_method, is_active, created_at, note'
  }
  if (mode === 'full') return SESSION_PACKAGE_LIST_SELECT
  if (mode === 'no_pause') return SESSION_PACKAGE_LIST_SELECT_NO_PAUSE
  return SESSION_PACKAGE_LIST_SELECT_LEGACY
}

function getCachedPackageSelectMode(): PackageSelectMode | null {
  if (
    packageSelectModeCache &&
    Date.now() - packageSelectModeCache.at < PACKAGE_SELECT_MODE_CACHE_MS
  ) {
    return packageSelectModeCache.mode
  }
  return null
}

function rememberPackageSelectMode(mode: PackageSelectMode) {
  packageSelectModeCache = { mode, at: Date.now() }
}

async function fetchSessionPackages(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  options?: {
    memberId?: string
    isActive?: boolean
    trash?: boolean
    limit?: number
    offset?: number
    orderBy?: 'created_at' | 'deleted_at' | 'remaining_sessions'
    orderAsc?: boolean
    withCount?: boolean
    remainingMin?: number
    remainingMax?: number
    /** 회원 상세처럼 member_id가 이미 있을 때 members 조인 생략 */
    skipMemberJoin?: boolean
  },
) {
  const includeMemberJoin = !options?.skipMemberJoin
  const cachedMode = getCachedPackageSelectMode()
  const allModes: PackageSelectMode[] = ['full', 'no_pause', 'legacy']
  const startIdx = cachedMode ? Math.max(0, allModes.indexOf(cachedMode)) : 0
  const tryModes = allModes.slice(startIdx)

  let lastError: { message: string; code?: string } | null = null

  for (const mode of tryModes) {
    const result = await fetchSessionPackageRows(supabase, {
      ...options,
      orderBy:
        mode === 'legacy' && options?.orderBy === 'deleted_at'
          ? 'created_at'
          : (options?.orderBy ?? 'created_at'),
      remainingMin: options?.remainingMin,
      remainingMax: options?.remainingMax,
      orderAsc: options?.orderAsc ?? false,
      withCount: options?.withCount,
      select: resolvePackageSelect(mode, includeMemberJoin),
      useTrashFilter: mode !== 'legacy',
    })

    if (!result.error) {
      rememberPackageSelectMode(mode)
      const rows = (result.data ?? []).map((row) =>
        withDeletedAtDefault(
          mode === 'legacy'
            ? ({ ...row, deleted_at: null } as Record<string, unknown>)
            : (row as Record<string, unknown>),
        ),
      )
      return {
        data: rows,
        error: null,
        count: result.count,
        trashEnabled: mode !== 'legacy',
      }
    }

    lastError = result.error
    const pauseMissing = isPauseColumnMissingError(result.error.message, result.error.code)
    const deletedMissing = isDeletedAtMissingError(result.error.message, result.error.code)

    if (mode === 'full' && pauseMissing) continue
    if ((mode === 'full' || mode === 'no_pause') && deletedMissing) continue
    break
  }

  return { data: null, error: lastError, count: 0, trashEnabled: false }
}

/** 캘린더 수업 수정용 — 최소 컬럼·무카운트·무조인 빠른 조회 */
export type LessonSessionPackageOption = {
  id: string
  total_sessions: number
  remaining_sessions: number
  note: string | null
  is_active: boolean
  expires_at: string | null
  created_at: string
  paid_at: string | null
  paused_at?: string | null
}

const LESSON_PACKAGE_PICKER_SELECT =
  'id, total_sessions, remaining_sessions, note, is_active, expires_at, created_at, paid_at, paused_at'
const LESSON_PACKAGE_PICKER_SELECT_NO_PAUSE =
  'id, total_sessions, remaining_sessions, note, is_active, expires_at, created_at, paid_at'

const pickerPackageCache = new Map<
  string,
  { at: number; data: LessonSessionPackageOption[] }
>()
const PICKER_PACKAGE_CACHE_MS = 20_000

export async function getMemberSessionPackagesForLessonPicker(
  memberId: string,
): Promise<LessonSessionPackageOption[]> {
  const id = memberId.trim()
  if (!id) return []

  const cached = pickerPackageCache.get(id)
  if (cached && Date.now() - cached.at < PICKER_PACKAGE_CACHE_MS) {
    return cached.data
  }

  const supabase = await createStaffDataClient()

  let data: LessonSessionPackageOption[] | null = null
  let error: { message: string; code?: string } | null = null

  let effectiveMode = getCachedPackageSelectMode() ?? 'full'
  const select =
    effectiveMode === 'legacy' || effectiveMode === 'no_pause'
      ? LESSON_PACKAGE_PICKER_SELECT_NO_PAUSE
      : LESSON_PACKAGE_PICKER_SELECT

  {
    let query = supabase
      .from('session_packages')
      .select(select)
      .eq('member_id', id)
      .order('created_at', { ascending: true })
      .limit(80)

    if (effectiveMode !== 'legacy') {
      query = query.is('deleted_at', null)
    }

    const primary = await query
    data = (primary.data as LessonSessionPackageOption[] | null) ?? null
    error = primary.error
  }

  if (error && isPauseColumnMissingError(error.message, error.code)) {
    effectiveMode = 'no_pause'
    rememberPackageSelectMode('no_pause')
    const fallback = await supabase
      .from('session_packages')
      .select(LESSON_PACKAGE_PICKER_SELECT_NO_PAUSE)
      .eq('member_id', id)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(80)
    data = ((fallback.data ?? []) as Omit<LessonSessionPackageOption, 'paused_at'>[]).map(
      (row) => ({ ...row, paused_at: null }),
    )
    error = fallback.error
  }

  if (error && isDeletedAtMissingError(error.message, error.code)) {
    effectiveMode = 'legacy'
    rememberPackageSelectMode('legacy')
    const legacy = await supabase
      .from('session_packages')
      .select(LESSON_PACKAGE_PICKER_SELECT_NO_PAUSE)
      .eq('member_id', id)
      .order('created_at', { ascending: true })
      .limit(80)
    data = ((legacy.data ?? []) as Omit<LessonSessionPackageOption, 'paused_at'>[]).map(
      (row) => ({ ...row, paused_at: null }),
    )
    error = legacy.error
  }

  if (error) {
    console.error('getMemberSessionPackagesForLessonPicker', error)
    throw new Error(
      error.message?.includes('session_packages')
        ? '수업권을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'
        : `수업권을 불러오지 못했습니다: ${error.message}`,
    )
  }

  // 폴백으로 성공한 경우(full → no_pause/legacy) 'full'로 되돌리지 않는다.
  if (effectiveMode === 'full' && !error) {
    rememberPackageSelectMode('full')
  }

  const result = (data ?? []).map((row) => ({
    ...row,
    paused_at: row.paused_at ?? null,
  }))
  pickerPackageCache.set(id, { at: Date.now(), data: result })
  return result
}

export async function getSessionPackages(options?: {
  memberId?: string
  isActive?: boolean
  trash?: boolean
  limit?: number
  offset?: number
  orderBy?: 'created_at' | 'deleted_at' | 'remaining_sessions'
  orderAsc?: boolean
  remainingMin?: number
  remainingMax?: number
  /** 기본 true. 회원 상세 등 페이지네이션 없는 조회는 false 권장 */
  withCount?: boolean
  skipMemberJoin?: boolean
}): Promise<{ data: SessionPackage[]; count: number; trashEnabled: boolean }> {
  const supabase = await createStaffDataClient()
  const trashEnabled = options?.trash ? await isSessionPackageTrashEnabled() : true

  if (options?.trash && !trashEnabled) {
    return { data: [], count: 0, trashEnabled: false }
  }

  const withCount = options?.withCount ?? true
  const skipMemberJoin = options?.skipMemberJoin ?? false

  const { data, error, count } = await fetchSessionPackages(supabase, {
    ...options,
    withCount,
    skipMemberJoin,
  })

  if (error) {
    console.error('Error fetching session packages:', error)
    return { data: [], count: 0, trashEnabled }
  }

  return {
    data: (data ?? []) as SessionPackage[],
    count: count ?? data?.length ?? 0,
    trashEnabled,
  }
}

async function countDeductedLessonsForPackage(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  packageId: string,
  memberId: string,
) {
  const { count: linkedCount, error: linkedError } = await supabase
    .from('lessons')
    .select('id', { count: 'exact', head: true })
    .eq('session_package_id', packageId)
    .eq('session_deducted', true)

  if (linkedError) {
    throw new Error(linkedError.message)
  }

  let deductedCount = linkedCount ?? 0

  let packageCountQuery = supabase
    .from('session_packages')
    .select('id', { count: 'exact', head: true })
    .eq('member_id', memberId)

  const trashEnabled = await isSessionPackageTrashEnabled()
  if (trashEnabled) {
    packageCountQuery = packageCountQuery.is('deleted_at', null)
  }

  const { count: packageCount } = await packageCountQuery

  if ((packageCount ?? 0) <= 1) {
    const { count: orphanCount } = await supabase
      .from('lessons')
      .select('id', { count: 'exact', head: true })
      .eq('member_id', memberId)
      .eq('session_deducted', true)
      .is('session_package_id', null)

    deductedCount += orphanCount ?? 0
  }

  return deductedCount
}

/** 차감·복구 시 현재 잔여 횟수 기준으로 ±1 (수동 수정값 유지) */
export async function adjustSessionPackageRemaining(
  packageId: string,
  delta: number,
  client?: Awaited<ReturnType<typeof createStaffDataClient>>,
): Promise<{ remaining?: number; error?: string }> {
  const supabase = client ?? (await createStaffDataClient())

  let { data: pkg, error: pkgError } = await supabase
    .from('session_packages')
    .select(
      'id, member_id, total_sessions, remaining_sessions, note, expires_at, is_active, paused_at',
    )
    .eq('id', packageId)
    .single()

  if (pkgError && isPauseColumnMissingError(pkgError.message, pkgError.code)) {
    ;({ data: pkg, error: pkgError } = await supabase
      .from('session_packages')
      .select(
        'id, member_id, total_sessions, remaining_sessions, note, expires_at, is_active',
      )
      .eq('id', packageId)
      .single())
  }

  if (pkgError || !pkg) {
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  try {
    if (isMonthlyPlanPackage(pkg.note)) {
      // 일시정지 중에는 is_active를 건드리지 않음 (paused_at이 이용 불가 판단)
      if (isSessionPackagePaused(pkg as { paused_at?: string | null })) {
        return { remaining: 0 }
      }

      const stillActive = isPackageUsableForLesson({
        is_active: pkg.is_active,
        remaining_sessions: 0,
        note: pkg.note,
        expires_at: pkg.expires_at,
        paused_at: (pkg as { paused_at?: string | null }).paused_at,
      })

      if (stillActive !== pkg.is_active) {
        const { error: updateError } = await supabase
          .from('session_packages')
          .update({ is_active: stillActive })
          .eq('id', packageId)

        if (updateError) {
          return { error: mapSessionPackageError(updateError.message) }
        }
      }

      return { remaining: 0 }
    }

    let newRemaining = pkg.remaining_sessions + delta
    if (delta > 0) {
      newRemaining = Math.min(pkg.total_sessions, newRemaining)
    }

    const { error: updateError } = await supabase
      .from('session_packages')
      .update({
        remaining_sessions: newRemaining,
        is_active: newRemaining > 0,
      })
      .eq('id', packageId)

    if (updateError) {
      return { error: mapSessionPackageError(updateError.message) }
    }

    const { error: syncError } = await supabase.rpc('sync_member_remaining_sessions', {
      p_member_id: pkg.member_id,
    })
    if (syncError) {
      console.warn('sync_member_remaining_sessions:', syncError.message)
    }

    return { remaining: newRemaining }
  } catch (error) {
    const message = error instanceof Error ? error.message : '잔여 횟수 변경 실패'
    return { error: message }
  }
}

/** 차감된 수업 수 기준으로 잔여 횟수 재계산 (관리자 수동 재계산용) */
export async function reconcileSessionPackageRemaining(
  packageId: string,
  client?: Awaited<ReturnType<typeof createStaffDataClient>>,
): Promise<{ remaining?: number; error?: string }> {
  const supabase = client ?? (await createStaffDataClient())

  let { data: pkg, error: pkgError } = await supabase
    .from('session_packages')
    .select('id, member_id, total_sessions, note, expires_at, is_active, paused_at')
    .eq('id', packageId)
    .single()

  if (pkgError && isPauseColumnMissingError(pkgError.message, pkgError.code)) {
    ;({ data: pkg, error: pkgError } = await supabase
      .from('session_packages')
      .select('id, member_id, total_sessions, note, expires_at, is_active')
      .eq('id', packageId)
      .single())
  }

  if (pkgError || !pkg) {
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  try {
    if (isMonthlyPlanPackage(pkg.note)) {
      if (isSessionPackagePaused(pkg as { paused_at?: string | null })) {
        return { remaining: 0 }
      }

      const stillActive = isPackageUsableForLesson({
        is_active: pkg.is_active,
        remaining_sessions: 0,
        note: pkg.note,
        expires_at: pkg.expires_at,
        paused_at: (pkg as { paused_at?: string | null }).paused_at,
      })

      const { error: updateError } = await supabase
        .from('session_packages')
        .update({ is_active: stillActive })
        .eq('id', packageId)

      if (updateError) {
        return { error: mapSessionPackageError(updateError.message) }
      }

      return { remaining: 0 }
    }

    const deductedCount = await countDeductedLessonsForPackage(
      supabase,
      packageId,
      pkg.member_id,
    )
    const remaining = Math.max(0, pkg.total_sessions - deductedCount)

    const { error: updateError } = await supabase
      .from('session_packages')
      .update({
        remaining_sessions: remaining,
        is_active: remaining > 0,
      })
      .eq('id', packageId)

    if (updateError) {
      return { error: mapSessionPackageError(updateError.message) }
    }

    const { error: syncError } = await supabase.rpc('sync_member_remaining_sessions', {
      p_member_id: pkg.member_id,
    })
    if (syncError) {
      console.warn('sync_member_remaining_sessions:', syncError.message)
    }

    return { remaining }
  } catch (error) {
    const message = error instanceof Error ? error.message : '잔여 횟수 계산 실패'
    return { error: message }
  }
}

function getCurrentMonthStartKey() {
  return `${getKstDateKey().slice(0, 7)}-01`
}

export type RecentSessionPayment = {
  id: string
  total_sessions: number
  price: number | null
  paid_at: string | null
  created_at: string
  payment_method: string | null
  member: { name: string } | null
}

async function fetchSessionRevenueRows(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  options?: { paidFrom?: string; paidTo?: string },
) {
  const trashEnabled = await isSessionPackageTrashEnabled()

  let query = supabase
    .from('session_packages')
    .select('price')
    .not('price', 'is', null)

  if (trashEnabled) {
    query = query.is('deleted_at', null)
  }

  if (options?.paidFrom) {
    query = query.gte('paid_at', options.paidFrom)
  }

  if (options?.paidTo) {
    query = query.lte('paid_at', options.paidTo)
  }

  let { data, error } = await query.limit(1000)

  if (error?.code === '42703' || error?.message?.includes('deleted_at')) {
    let legacy = supabase.from('session_packages').select('price').not('price', 'is', null)
    if (options?.paidFrom) legacy = legacy.gte('paid_at', options.paidFrom)
    if (options?.paidTo) legacy = legacy.lte('paid_at', options.paidTo)
    const retry = await legacy.limit(1000)
    data = retry.data
    error = retry.error
  }

  if (error) {
    console.error('Error summing session revenue:', error)
    return []
  }

  return data ?? []
}

async function sumStoredPackageExtensionRevenue(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  options?: { paidFrom?: string; paidTo?: string },
): Promise<number> {
  const trashEnabled = await isSessionPackageTrashEnabled()
  let query = supabase
    .from('session_packages')
    .select('note')
    .like('note', '%[[ext:%')

  if (trashEnabled) {
    query = query.is('deleted_at', null)
  }

  let { data, error } = await query.limit(2000)

  if (error?.code === '42703' || error?.message?.includes('deleted_at')) {
    const retry = await supabase
      .from('session_packages')
      .select('note')
      .like('note', '%[[ext:%')
      .limit(2000)
    data = retry.data
    error = retry.error
  }

  if (error) {
    console.error('Error summing package extension revenue:', error)
    return 0
  }

  return (data ?? []).reduce(
    (sum, row) =>
      sum +
      sumPackageExtensionAmounts(row.note, {
        from: options?.paidFrom,
        to: options?.paidTo,
      }),
    0,
  )
}

export async function sumSessionPackageRevenue(options?: {
  paidFrom?: string
  paidTo?: string
}): Promise<number> {
  const supabase = await createStaffDataClient()
  const [rows, extensionRevenue] = await Promise.all([
    fetchSessionRevenueRows(supabase, options),
    sumStoredPackageExtensionRevenue(supabase, options),
  ])
  return (
    rows.reduce((sum, row) => sum + (Number(row.price) || 0), 0) + extensionRevenue
  )
}

/** 대시보드·세션/결제 공통 — 이번 달 결제 합계 (휴지통 제외, 60초 캐시) */
export async function getMonthlySessionRevenue(): Promise<number> {
  const monthKey = getCurrentMonthStartKey()
  const now = Date.now()
  if (
    monthlyRevenueCache &&
    monthlyRevenueCache.monthKey === monthKey &&
    now - monthlyRevenueCache.at < MONTHLY_REVENUE_CACHE_MS
  ) {
    return monthlyRevenueCache.value
  }

  const value = await sumSessionPackageRevenue({ paidFrom: monthKey })
  monthlyRevenueCache = { value, at: now, monthKey }
  return value
}

export async function getRecentSessionPayments(
  limit = 6,
): Promise<RecentSessionPayment[]> {
  const supabase = await createStaffDataClient()
  const trashEnabled = await isSessionPackageTrashEnabled()

  let query = supabase
    .from('session_packages')
    .select(
      'id, total_sessions, price, paid_at, created_at, payment_method, member:members(name)',
    )
    .order('paid_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(limit)

  if (trashEnabled) {
    query = query.is('deleted_at', null)
  }

  let { data, error } = await query

  if (error?.code === '42703' || error?.message?.includes('deleted_at')) {
    const legacy = await supabase
      .from('session_packages')
      .select(
        'id, total_sessions, price, paid_at, created_at, payment_method, member:members(name)',
      )
      .order('created_at', { ascending: false })
      .limit(limit)
    data = legacy.data
    error = legacy.error
  }

  if (error) {
    console.error('Error fetching recent session payments:', error)
    return []
  }

  return (data ?? []) as RecentSessionPayment[]
}

export async function getSessionPackagesPage(options?: {
  memberId?: string
  limit?: number
  offset?: number
  orderBy?: SessionPackageListOrderBy
  lowRemaining?: boolean
}): Promise<{ data: SessionPackage[]; count: number }> {
  const orderBy = options?.orderBy ?? 'created_at'
  const limit = options?.limit ?? LIST_PAGE_SIZE
  const offset = options?.offset ?? 0
  const useRecentLessonSort = orderBy === 'recent_lesson'

  if (options?.lowRemaining) {
    const { data } = await getSessionPackages({
      memberId: options.memberId,
      isActive: true,
      remainingMin: 1,
      remainingMax: 3,
      orderBy: 'remaining_sessions',
      orderAsc: true,
      limit: 1000,
      withCount: false,
    })
    const packages = data
      .filter((pkg) => !isMonthlyPlanPackage(pkg.note))
      .sort((a, b) => {
        const remainingCmp = a.remaining_sessions - b.remaining_sessions
        if (remainingCmp !== 0) return remainingCmp
        return (a.member?.name ?? '').localeCompare(b.member?.name ?? '', 'ko')
      })
    return {
      data: packages.slice(offset, offset + limit),
      count: packages.length,
    }
  }

  if (!useRecentLessonSort) {
    return getSessionPackages({
      memberId: options?.memberId,
      limit,
      offset,
      withCount: true,
    })
  }

  // 최근 수업순: 전체 테이블을 끌어오지 않고 최근 등록 윈도우만 스캔 후 정렬
  const scanLimit = Math.min(
    RECENT_LESSON_PACKAGE_SCAN_LIMIT,
    Math.max(limit + offset + limit, 120),
  )

  const { data, count } = await getSessionPackages({
    memberId: options?.memberId,
    limit: scanLimit,
    offset: 0,
    withCount: true,
  })

  if (data.length === 0) {
    return { data, count }
  }

  const supabase = await createStaffDataClient()
  const memberIds = [...new Set(data.map((pkg) => pkg.member_id))]
  const lastLessonByMember = await fetchLastLessonDateByMember(supabase, memberIds)

  const sorted = [...data].sort((a, b) => {
    const da = lastLessonByMember.get(a.member_id) ?? ''
    const db = lastLessonByMember.get(b.member_id) ?? ''
    const nameA = a.member?.name ?? ''
    const nameB = b.member?.name ?? ''
    if (!da && !db) return nameA.localeCompare(nameB, 'ko')
    if (!da) return 1
    if (!db) return -1
    const cmp = db.localeCompare(da)
    return cmp !== 0 ? cmp : nameA.localeCompare(nameB, 'ko')
  })

  return {
    data: sorted.slice(offset, offset + limit),
    count: count ?? sorted.length,
  }
}

export async function queryActiveSessionPackageId(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  memberId: string,
): Promise<string | null> {
  const trashEnabled = await isSessionPackageTrashEnabled()

  const selectFull =
    'id, remaining_sessions, note, expires_at, is_active, created_at, paid_at, deleted_at, paused_at'
  const selectNoPause =
    'id, remaining_sessions, note, expires_at, is_active, created_at, paid_at, deleted_at'
  const selectLegacy =
    'id, remaining_sessions, note, expires_at, is_active, created_at, paid_at'

  async function run(select: string, useTrashFilter: boolean) {
    let query = supabase
      .from('session_packages')
      .select(select)
      .eq('member_id', memberId)
      .order('created_at', { ascending: true })
      .limit(100)

    if (useTrashFilter && trashEnabled) {
      query = query.is('deleted_at', null)
    }

    return query
  }

  let { data, error } = await run(selectFull, true)

  if (error && isPauseColumnMissingError(error.message, error.code)) {
    const fb = await run(selectNoPause, true)
    data = (fb.data ?? []).map((row) => ({ ...row, paused_at: null })) as typeof data
    error = fb.error
  }

  if (error && isDeletedAtMissingError(error.message, error.code)) {
    const legacy = await run(selectLegacy, false)
    data = (legacy.data ?? []).map((row) => ({
      ...row,
      deleted_at: null,
      paused_at: null,
    })) as typeof data
    error = legacy.error
  }

  if (error) {
    console.error('queryActiveSessionPackageId', error)
    return null
  }
  if (!data?.length) return null

  return pickSessionPackageIdForDeduction(data as SessionPackageDeductionCandidate[])
}

/** 차감 대상 수업권 — 등록 순(FIFO)으로 선택 */
export async function querySessionPackageIdForDeduction(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  memberId: string,
): Promise<string | null> {
  return queryActiveSessionPackageId(supabase, memberId)
}

export async function getActivePackageForMember(memberId: string): Promise<SessionPackage | null> {
  const supabase = await createClient()
  const trashEnabled = await isSessionPackageTrashEnabled()

  let query = supabase
    .from('session_packages')
    .select(SESSION_PACKAGE_DETAIL_SELECT)
    .eq('member_id', memberId)
    .order('created_at', { ascending: true })

  if (trashEnabled) {
    query = query.is('deleted_at', null)
  }

  let { data, error } = await query

  if (error && isPauseColumnMissingError(error.message, error.code)) {
    let fallback = supabase
      .from('session_packages')
      .select(SESSION_PACKAGE_DETAIL_SELECT_NO_PAUSE)
      .eq('member_id', memberId)
      .order('created_at', { ascending: true })
    if (trashEnabled) {
      fallback = fallback.is('deleted_at', null)
    }
    const fb = await fallback
    data = (fb.data ?? []).map((row) => ({
      ...row,
      paused_at: null,
      total_paused_days: 0,
    })) as typeof data
    error = fb.error
  }

  if (error) {
    console.error('Error fetching active package:', error)
    return null
  }

  const rows = (data ?? []).map((row) =>
    withDeletedAtDefault(row as Record<string, unknown>),
  ) as SessionPackage[]

  const packageId = pickSessionPackageIdForDeduction(rows)
  if (!packageId) return null

  return rows.find((pkg) => pkg.id === packageId) ?? null
}

function normalizeOptionalDate(value?: string | null): string | null {
  if (!value?.trim()) return null
  return value.split('T')[0]
}

export async function createSessionPackage(formData: SessionPackageFormData): Promise<{
  data?: SessionPackage
  error?: string
  settlementMessage?: string
}> {
  await requireRole(['admin', 'instructor'])
  const supabase = await sessionWriteClient()

  const totalSessions = formData.total_sessions
  const remainingSessions = formData.remaining_sessions ?? totalSessions
  if (remainingSessions < 0 || remainingSessions > totalSessions) {
    return { error: '잔여 회차는 0 이상 총 회차 이하여야 합니다.' }
  }

  const { data, error } = await supabase
    .from('session_packages')
    .insert({
      member_id: formData.member_id,
      total_sessions: totalSessions,
      remaining_sessions: remainingSessions,
      price: formData.price || null,
      paid_at: normalizeOptionalDate(formData.paid_at),
      expires_at: normalizeOptionalDate(formData.expires_at),
      payment_method: formData.payment_method || null,
      note: formData.note || null,
      is_active: true,
    })
    .select()
    .single()

  if (error) {
    console.error('Error creating session package:', error)
    const message =
      error.code === 'PGRST205'
        ? 'session_packages 테이블이 없습니다. supabase/fix-session-packages.sql 을 실행해주세요.'
        : mapSessionPackageError(error.message)
    return { error: message }
  }

  const pkg = data as SessionPackage

  await supabase.from('session_transactions').insert({
    member_id: formData.member_id,
    session_package_id: pkg.id,
    delta: totalSessions,
    balance_after: remainingSessions,
    reason: 'package_purchase',
    note: formData.note ?? null,
  })

  const settlement = await settleNegativePackagesForNewPackage(supabase, {
    memberId: formData.member_id,
    newPackageId: pkg.id,
    newRemaining: remainingSessions,
    newNote: formData.note ?? null,
  })
  if (settlement) {
    pkg.remaining_sessions = settlement.remaining
    pkg.is_active = settlement.remaining > 0
  }

  const { error: syncError } = await supabase.rpc('sync_member_remaining_sessions', {
    p_member_id: formData.member_id,
  })
  if (syncError) {
    console.warn('sync_member_remaining_sessions:', syncError.message)
  }

  try {
    const remaining = Math.max(0, pkg.remaining_sessions)
    await supabase
      .from('members')
      .update({
        membership_status:
          remaining > 0 || isPackageUsableForLesson({
            remaining_sessions: pkg.remaining_sessions,
            expires_at: formData.expires_at ?? null,
            is_active: pkg.is_active,
            note: formData.note ?? null,
          })
            ? 'active'
            : 'none',
      })
      .eq('id', formData.member_id)
  } catch {
    /* optional column */
  }

  revalidatePath('/dashboard/members')
  revalidatePath(`/dashboard/members/${formData.member_id}`)
  revalidatePath('/dashboard/sessions')
  return {
    data: pkg,
    settlementMessage: settlement?.message,
  }
}

export async function getSessionPackage(id: string): Promise<SessionPackage | null> {
  const supabase = await createStaffDataClient()
  const trashEnabled = await isSessionPackageTrashEnabled()

  let query = supabase
    .from('session_packages')
    .select(SESSION_PACKAGE_DETAIL_SELECT)
    .eq('id', id)

  if (trashEnabled) {
    query = query.is('deleted_at', null)
  }

  let { data, error } = await query.maybeSingle()

  if (error && isPauseColumnMissingError(error.message, error.code)) {
    let fallback = supabase
      .from('session_packages')
      .select(SESSION_PACKAGE_DETAIL_SELECT_NO_PAUSE)
      .eq('id', id)
    if (trashEnabled) {
      fallback = fallback.is('deleted_at', null)
    }
    ;({ data, error } = await fallback.maybeSingle())
  }

  if (error) {
    console.error('Error fetching session package:', error)
    return null
  }

  if (!data) return null
  return withDeletedAtDefault(data as Record<string, unknown>) as SessionPackage
}

export async function updateSessionPackage(
  id: string, 
  updates: Partial<SessionPackageFormData & { remaining_sessions?: number; is_active?: boolean }>
): Promise<{ data?: SessionPackage; error?: string }> {
  const actor = await requireRole(['admin'])
  const supabase = await sessionWriteClient()

  // 기존 값은 한 번에 조회 (note 포함)
  const { data: before } = await supabase
    .from('session_packages')
    .select('member_id, total_sessions, remaining_sessions, note')
    .eq('id', id)
    .maybeSingle()

  const payload = { ...updates }
  if ('paid_at' in updates) {
    payload.paid_at = normalizeOptionalDate(updates.paid_at)
  }
  if ('expires_at' in updates) {
    payload.expires_at = normalizeOptionalDate(updates.expires_at)
  }
  if ('note' in updates) {
    payload.note = preservePackageExtensionMarkers(before?.note, updates.note ?? null)
  }

  const { data, error } = await supabase
    .from('session_packages')
    .update(payload)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    console.error('Error updating session package:', error)
    return { error: mapSessionPackageError(error.message) }
  }

  // 회원 잔여 동기화·이력 기록·캐시 무효화는 응답 뒤로 마룠다 (확인 버튼 응답 지연 방지)
  const updatedPackage = data as SessionPackage
  after(async () => {
    try {
      if (updatedPackage?.member_id) {
        const { error: syncError } = await supabase.rpc('sync_member_remaining_sessions', {
          p_member_id: updatedPackage.member_id,
        })
        if (syncError) {
          console.warn('sync_member_remaining_sessions:', syncError.message)
        }

        if (
          before &&
          (before.remaining_sessions !== updatedPackage.remaining_sessions ||
            before.total_sessions !== updatedPackage.total_sessions)
        ) {
          const { error: txError } = await supabase.from('session_transactions').insert({
            member_id: updatedPackage.member_id,
            session_package_id: updatedPackage.id,
            delta: updatedPackage.remaining_sessions - before.remaining_sessions,
            balance_after: updatedPackage.remaining_sessions,
            reason: 'admin_manual_adjust',
            note: `관리자 수동 수정 · 잔여 ${before.remaining_sessions}→${updatedPackage.remaining_sessions} · 총 ${before.total_sessions}→${updatedPackage.total_sessions}`,
            created_by: actor.id,
          })
          if (txError) {
            console.warn('session_transactions insert:', txError.message)
          }
        }
      }
    } catch (postError) {
      console.warn('updateSessionPackage after:', postError)
    }

    revalidatePath('/dashboard/members')
    if (updatedPackage?.member_id) {
      revalidatePath(`/dashboard/members/${updatedPackage.member_id}`)
    }
    revalidatePath('/dashboard/sessions')
  })

  return { data: updatedPackage }
}

/** 휴지통으로 이동 (소프트 삭제) */
export async function deleteSessionPackage(id: string): Promise<{ error?: string }> {
  await requireRole(['admin'])

  if (!(await isSessionPackageTrashEnabled())) {
    return { error: SESSION_PACKAGE_TRASH_SETUP_MESSAGE }
  }

  const supabase = await sessionWriteClient()

  const { data: pkg, error: fetchError } = await supabase
    .from('session_packages')
    .select('member_id')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()

  if (fetchError) {
    if (isDeletedAtMissingError(fetchError.message, fetchError.code)) {
      return { error: SESSION_PACKAGE_TRASH_SETUP_MESSAGE }
    }
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  if (!pkg) {
    return { error: '수업권을 찾을 수 없거나 이미 삭제되었습니다.' }
  }

  const { error } = await supabase
    .from('session_packages')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .is('deleted_at', null)

  if (error) {
    if (isDeletedAtMissingError(error.message, error.code)) {
      return { error: SESSION_PACKAGE_TRASH_SETUP_MESSAGE }
    }
    console.error('Error moving session package to trash:', error)
    return { error: mapSessionPackageError(error.message) }
  }

  const { error: syncError } = await supabase.rpc('sync_member_remaining_sessions', {
    p_member_id: pkg.member_id,
  })
  if (syncError) {
    console.warn('sync_member_remaining_sessions:', syncError.message)
  }

  revalidatePath('/dashboard/members')
  revalidatePath(`/dashboard/members/${pkg.member_id}`)
  revalidatePath('/dashboard/sessions')
  return {}
}

function resolveMonthlyExpiryForPause(
  note: string | null,
  expiresAt: string | null,
  paidAt: string | null,
): string | null {
  if (expiresAt) return expiresAt.split('T')[0]
  if (!paidAt) return null
  const months = parseMonthlyPlanMonthsFromNote(note)
  if (months != null) return calculateMonthlyPlanExpiryDate(paidAt, months)
  if (isMonthlyRecurringPlan(note)) return calculateMonthlyRecurringExpiryDate(paidAt)
  return null
}

/** 월정액 수업권 일시정지 — 재개 시 정지 일수만큼 만료일 연장 */
export async function pauseSessionPackage(
  id: string,
): Promise<{ data?: SessionPackage; error?: string }> {
  await requireRole(['admin', 'instructor'])
  const supabase = await sessionWriteClient()

  const { data: pkg, error: fetchError } = await supabase
    .from('session_packages')
    .select(
      'id, member_id, note, is_active, paused_at, expires_at, paid_at, total_paused_days, deleted_at',
    )
    .eq('id', id)
    .maybeSingle()

  if (fetchError) {
    if (isPauseColumnMissingError(fetchError.message, fetchError.code)) {
      return { error: SESSION_PACKAGE_PAUSE_SETUP_MESSAGE }
    }
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  if (!pkg || pkg.deleted_at) {
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  if (!isMonthlyPlanPackage(pkg.note)) {
    return { error: '일시정지는 월정액 수업권만 가능합니다.' }
  }

  if (!pkg.is_active) {
    return { error: '종료된 수업권은 일시정지할 수 없습니다.' }
  }

  if (isSessionPackagePaused(pkg)) {
    return { error: '이미 일시정지된 수업권입니다.' }
  }

  const today = getKstDateKey()
  const { data, error } = await supabase
    .from('session_packages')
    .update({ paused_at: today })
    .eq('id', id)
    .select()
    .single()

  if (error) {
    if (isPauseColumnMissingError(error.message, error.code)) {
      return { error: SESSION_PACKAGE_PAUSE_SETUP_MESSAGE }
    }
    console.error('Error pausing session package:', error)
    return { error: mapSessionPackageError(error.message) }
  }

  revalidatePath('/dashboard/members')
  revalidatePath(`/dashboard/members/${pkg.member_id}`)
  revalidatePath('/dashboard/sessions')
  return { data: data as SessionPackage }
}

/** 월정액 일시정지 재개 — 정지 기간만큼 expires_at 연장 */
export async function resumeSessionPackage(
  id: string,
): Promise<{ data?: SessionPackage; error?: string; extendedDays?: number }> {
  await requireRole(['admin', 'instructor'])
  const supabase = await sessionWriteClient()

  const { data: pkg, error: fetchError } = await supabase
    .from('session_packages')
    .select(
      'id, member_id, note, is_active, paused_at, expires_at, paid_at, total_paused_days, deleted_at',
    )
    .eq('id', id)
    .maybeSingle()

  if (fetchError) {
    if (isPauseColumnMissingError(fetchError.message, fetchError.code)) {
      return { error: SESSION_PACKAGE_PAUSE_SETUP_MESSAGE }
    }
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  if (!pkg || pkg.deleted_at) {
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  if (!isMonthlyPlanPackage(pkg.note)) {
    return { error: '일시정지는 월정액 수업권만 가능합니다.' }
  }

  if (!isSessionPackagePaused(pkg)) {
    return { error: '일시정지 상태가 아닙니다.' }
  }

  const today = getKstDateKey()
  const pausedDays = diffCalendarDays(pkg.paused_at!, today)
  if (pausedDays == null || pausedDays < 0) {
    return { error: '일시정지 기간을 계산할 수 없습니다.' }
  }

  const baseExpiry = resolveMonthlyExpiryForPause(pkg.note, pkg.expires_at, pkg.paid_at)
  if (!baseExpiry) {
    return { error: '만료일이 없어 연장할 수 없습니다. 만료일을 먼저 설정해주세요.' }
  }

  const nextExpiry = addDaysToDate(baseExpiry, pausedDays)
  const nextTotalPaused = (pkg.total_paused_days ?? 0) + pausedDays

  const { data, error } = await supabase
    .from('session_packages')
    .update({
      paused_at: null,
      expires_at: nextExpiry,
      total_paused_days: nextTotalPaused,
      is_active: true,
    })
    .eq('id', id)
    .select()
    .single()

  if (error) {
    if (isPauseColumnMissingError(error.message, error.code)) {
      return { error: SESSION_PACKAGE_PAUSE_SETUP_MESSAGE }
    }
    console.error('Error resuming session package:', error)
    return { error: mapSessionPackageError(error.message) }
  }

  revalidatePath('/dashboard/members')
  revalidatePath(`/dashboard/members/${pkg.member_id}`)
  revalidatePath('/dashboard/sessions')
  return { data: data as SessionPackage, extendedDays: pausedDays }
}

function bumpMonthlyPlanNoteMonths(note: string | null | undefined): string | null {
  if (!note) return note ?? null
  const months = parseMonthlyPlanMonthsFromNote(note)
  if (months == null) return note
  return note.replace(/월정액\s*\d+개월/, `월정액 ${months + 1}개월`)
}

/** 월정액 만료일을 기존 기간 끝에 1개월 이어 붙인다. 버튼 누른 날은 쓰지 않는다. 관리자만. */
export async function extendMonthlyPlanByOneMonth(
  id: string,
): Promise<{
  data?: SessionPackage
  error?: string
  expiresAt?: string
  extensionAmount?: number
}> {
  await requireRole(['admin'])
  const packageId = id.trim()
  if (!packageId) return { error: '수업권을 찾을 수 없습니다.' }

  const supabase = await sessionWriteClient()
  const { data: pkg, error: fetchError } = await supabase
    .from('session_packages')
    .select(
      'id, member_id, note, is_active, expires_at, paid_at, created_at, deleted_at, price',
    )
    .eq('id', packageId)
    .maybeSingle()

  if (fetchError || !pkg || pkg.deleted_at) {
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  if (!isMonthlyPlanPackage(pkg.note)) {
    return { error: '1개월 추가는 월정액 수업권만 가능합니다.' }
  }

  const startDate =
    pkg.paid_at?.split('T')[0] || pkg.created_at?.split('T')[0] || null
  const currentExpiry = resolvePackagePeriodExpiryDate({
    note: pkg.note,
    expires_at: pkg.expires_at,
    paid_at: startDate,
  })
  if (!currentExpiry) {
    return {
      error: '시작일이나 만료일이 없어 연장할 수 없습니다. 결제일을 먼저 설정해주세요.',
    }
  }
  const nextExpiry = addMonthsToDate(currentExpiry, 1)
  const extensionAmount = Math.round(Number(pkg.price) || 0)
  const bumpedNote = bumpMonthlyPlanNoteMonths(pkg.note)
  const nextNote =
    extensionAmount > 0
      ? appendPackageExtensionMarker(bumpedNote, getKstDateKey(), extensionAmount)
      : bumpedNote

  const { data, error } = await supabase
    .from('session_packages')
    .update({
      expires_at: nextExpiry,
      note: nextNote,
      is_active: true,
    })
    .eq('id', packageId)
    .select()
    .single()

  if (error) {
    console.error('extendMonthlyPlanByOneMonth', error)
    return { error: mapSessionPackageError(error.message) }
  }

  revalidatePath('/dashboard/members')
  revalidatePath(`/dashboard/members/${pkg.member_id}`)
  revalidatePath(`/dashboard/members/${pkg.member_id}/running-portal`)
  revalidatePath(`/dashboard/members/${pkg.member_id}/weight-portal`)
  revalidatePath(`/dashboard/members/${pkg.member_id}/youth-athletics-portal`)
  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/sessions')
  revalidatePath('/dashboard/reports')
  revalidatePath('/dashboard')
  return {
    data: data as SessionPackage,
    expiresAt: nextExpiry,
    extensionAmount: extensionAmount > 0 ? extensionAmount : undefined,
  }
}

/** 휴지통에서 복구 */
export async function restoreSessionPackage(id: string): Promise<{ error?: string }> {
  await requireRole(['admin'])
  const supabase = await sessionWriteClient()

  const { data: pkg, error: fetchError } = await supabase
    .from('session_packages')
    .select('member_id')
    .eq('id', id)
    .not('deleted_at', 'is', null)
    .maybeSingle()

  if (fetchError || !pkg) {
    if (isDeletedAtMissingError(fetchError?.message, fetchError?.code)) {
      return { error: SESSION_PACKAGE_TRASH_SETUP_MESSAGE }
    }
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  const { error } = await supabase
    .from('session_packages')
    .update({ deleted_at: null })
    .eq('id', id)
    .not('deleted_at', 'is', null)

  if (error) {
    if (isDeletedAtMissingError(error.message, error.code)) {
      return { error: SESSION_PACKAGE_TRASH_SETUP_MESSAGE }
    }
    console.error('Error restoring session package:', error)
    return { error: mapSessionPackageError(error.message) }
  }

  const { error: syncError } = await supabase.rpc('sync_member_remaining_sessions', {
    p_member_id: pkg.member_id,
  })
  if (syncError) {
    console.warn('sync_member_remaining_sessions:', syncError.message)
  }

  revalidatePath('/dashboard/members')
  revalidatePath(`/dashboard/members/${pkg.member_id}`)
  revalidatePath('/dashboard/sessions')
  return {}
}

/** 휴지통에서 영구 삭제 */
export async function permanentlyDeleteSessionPackage(id: string): Promise<{ error?: string }> {
  await requireRole(['admin'])
  const supabase = await sessionWriteClient()

  const { data: pkg, error: fetchError } = await supabase
    .from('session_packages')
    .select('member_id')
    .eq('id', id)
    .not('deleted_at', 'is', null)
    .maybeSingle()

  if (fetchError || !pkg) {
    if (isDeletedAtMissingError(fetchError?.message, fetchError?.code)) {
      return { error: SESSION_PACKAGE_TRASH_SETUP_MESSAGE }
    }
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  const { error } = await supabase
    .from('session_packages')
    .delete()
    .eq('id', id)
    .not('deleted_at', 'is', null)

  if (error) {
    if (isDeletedAtMissingError(error.message, error.code)) {
      return { error: SESSION_PACKAGE_TRASH_SETUP_MESSAGE }
    }
    console.error('Error permanently deleting session package:', error)
    if (error.message.includes('foreign key')) {
      return { error: '연결된 수업 기록이 있어 삭제할 수 없습니다.' }
    }
    return { error: mapSessionPackageError(error.message) }
  }

  const { error: syncError } = await supabase.rpc('sync_member_remaining_sessions', {
    p_member_id: pkg.member_id,
  })
  if (syncError) {
    console.warn('sync_member_remaining_sessions:', syncError.message)
  }

  revalidatePath('/dashboard/members')
  revalidatePath(`/dashboard/members/${pkg.member_id}`)
  revalidatePath('/dashboard/sessions')
  return {}
}

export async function deductSession(packageId: string): Promise<{ data?: SessionPackage; error?: string }> {
  await requireRole(['admin'])
  const supabase = await sessionWriteClient()

  const { data: pkg } = await supabase
    .from('session_packages')
    .select('id, remaining_sessions')
    .eq('id', packageId)
    .single()

  if (!pkg) {
    return { error: '수업권을 찾을 수 없습니다.' }
  }

  return updateSessionPackage(packageId, {
    remaining_sessions: pkg.remaining_sessions - 1,
  })
}

export async function getExpiringPackages(days: number = 7): Promise<SessionPackage[]> {
  const supabase = await createClient()
  const trashEnabled = await isSessionPackageTrashEnabled()

  const futureDate = shiftDateKey(getKstDateKey(), days)

  let query = supabase
    .from('session_packages')
    .select(`${SESSION_PACKAGE_LIST_SELECT}, member:members(id, name, phone)`)
    .eq('is_active', true)
    .lte('expires_at', futureDate)
    .order('expires_at', { ascending: true })
    .limit(50)

  if (trashEnabled) {
    query = query.is('deleted_at', null)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching expiring packages:', error)
    return []
  }

  return data as SessionPackage[]
}

export async function getLowSessionPackages(threshold: number = 3): Promise<SessionPackage[]> {
  const supabase = await createClient()
  const trashEnabled = await isSessionPackageTrashEnabled()

  let query = supabase
    .from('session_packages')
    .select(`${SESSION_PACKAGE_LIST_SELECT}, member:members(id, name, phone)`)
    .eq('is_active', true)
    .lte('remaining_sessions', threshold)
    .gt('remaining_sessions', 0)
    .order('remaining_sessions', { ascending: true })
    .limit(50)

  if (trashEnabled) {
    query = query.is('deleted_at', null)
  }

  const { data, error } = await query

  if (error) {
    console.error('Error fetching low session packages:', error)
    return []
  }

  return data as SessionPackage[]
}

import type { SupabaseClient } from '@supabase/supabase-js'
import { normalizeLessonType } from '@/lib/lesson-types'
import {
  formatOverageSettlementMessage,
  pickNextSessionPackageIdForDeduction,
  type SessionPackageDeductionCandidate,
} from '@/lib/session-package-deduction'
import { isMonthlyPlanPackage } from '@/lib/session-package-utils'

const PACKAGE_SELECT =
  'id, member_id, remaining_sessions, total_sessions, note, expires_at, is_active, created_at, paid_at, deleted_at, paused_at'
const PACKAGE_SELECT_NO_PAUSE =
  'id, member_id, remaining_sessions, total_sessions, note, expires_at, is_active, created_at, paid_at, deleted_at'
const PACKAGE_SELECT_LEGACY =
  'id, member_id, remaining_sessions, total_sessions, note, expires_at, is_active, created_at, paid_at'

type PackageRow = SessionPackageDeductionCandidate & {
  member_id: string
  total_sessions: number
}

function isMissingColumn(message: string | undefined, column: string) {
  return Boolean(message?.includes(column))
}

async function loadMemberPackages(
  supabase: SupabaseClient,
  memberId: string,
): Promise<PackageRow[]> {
  const run = (select: string) =>
    supabase
      .from('session_packages')
      .select(select)
      .eq('member_id', memberId)
      .order('created_at', { ascending: true })
      .limit(100)

  const first = await run(PACKAGE_SELECT)
  let rows: Array<Record<string, unknown>> = []
  let error = first.error

  if (!error) {
    rows = (first.data ?? []) as unknown as Array<Record<string, unknown>>
  } else if (
    isMissingColumn(error.message, 'paused_at') ||
    isMissingColumn(error.message, 'total_paused_days')
  ) {
    const fallback = await run(PACKAGE_SELECT_NO_PAUSE)
    error = fallback.error
    rows = ((fallback.data ?? []) as unknown as Array<Record<string, unknown>>).map((row) => ({
      ...row,
      paused_at: null,
    }))
  }

  if (error && isMissingColumn(error.message, 'deleted_at')) {
    const legacy = await run(PACKAGE_SELECT_LEGACY)
    error = legacy.error
    rows = ((legacy.data ?? []) as unknown as Array<Record<string, unknown>>).map((row) => ({
      ...row,
      deleted_at: null,
      paused_at: null,
    }))
  }

  if (error) {
    console.warn('loadMemberPackages:', error.message)
    return []
  }

  return (rows as unknown as PackageRow[]).filter((pkg) => !pkg.deleted_at)
}

async function preferredPackageIdsForLessonType(
  supabase: SupabaseClient,
  memberId: string,
  lessonType: string | null | undefined,
  packageIds: string[],
): Promise<string[]> {
  if (!lessonType || packageIds.length === 0) return []
  const normalized = normalizeLessonType(lessonType)
  const { data, error } = await supabase
    .from('lessons')
    .select('session_package_id, lesson_type')
    .eq('member_id', memberId)
    .in('session_package_id', packageIds)
    .limit(300)

  if (error || !data) return []

  const matched = new Set<string>()
  for (const row of data) {
    if (!row.session_package_id) continue
    if (normalizeLessonType(row.lesson_type) === normalized) {
      matched.add(row.session_package_id)
    }
  }
  return [...matched]
}

export async function findNextUsablePackageId(
  supabase: SupabaseClient,
  memberId: string,
  currentPackageId: string,
  lessonType?: string | null,
): Promise<string | null> {
  const packages = await loadMemberPackages(supabase, memberId)
  const candidateIds = packages
    .filter((pkg) => pkg.id !== currentPackageId && pkg.remaining_sessions > 0)
    .map((pkg) => pkg.id)
  const preferred = await preferredPackageIdsForLessonType(
    supabase,
    memberId,
    lessonType,
    candidateIds,
  )
  return pickNextSessionPackageIdForDeduction(packages, currentPackageId, preferred)
}

export async function relinkOpenLessonsToPackage(
  supabase: SupabaseClient,
  params: {
    memberId: string
    fromPackageId: string
    toPackageId: string
    fromDate?: string | null
  },
) {
  if (params.fromPackageId === params.toPackageId) return

  let query = supabase
    .from('lessons')
    .update({ session_package_id: params.toPackageId })
    .eq('member_id', params.memberId)
    .eq('session_package_id', params.fromPackageId)
    .eq('session_deducted', false)

  if (params.fromDate) {
    query = query.gte('lesson_date', params.fromDate)
  }

  const { error } = await query
  if (error) {
    console.warn('relinkOpenLessonsToPackage:', error.message)
  }

  const { error: masterError } = await supabase
    .from('lessons')
    .update({ session_package_id: params.toPackageId })
    .eq('member_id', params.memberId)
    .eq('session_package_id', params.fromPackageId)
    .eq('event_type', 'recurring_master')

  if (masterError && !isMissingColumn(masterError.message, 'event_type')) {
    console.warn('relink recurring master:', masterError.message)
  }
}

export async function settleNegativePackagesForNewPackage(
  supabase: SupabaseClient,
  params: {
    memberId: string
    newPackageId: string
    newRemaining: number
    newNote?: string | null
  },
): Promise<{ remaining: number; overage: number; message: string } | null> {
  if (isMonthlyPlanPackage(params.newNote)) return null

  const packages = await loadMemberPackages(supabase, params.memberId)
  const negatives = packages.filter(
    (pkg) =>
      pkg.id !== params.newPackageId &&
      !isMonthlyPlanPackage(pkg.note) &&
      pkg.remaining_sessions < 0,
  )
  if (negatives.length === 0) return null

  const overage = negatives.reduce((sum, pkg) => sum + Math.abs(pkg.remaining_sessions), 0)
  if (overage <= 0) return null

  const remaining = params.newRemaining - overage
  const { error: updateNewError } = await supabase
    .from('session_packages')
    .update({
      remaining_sessions: remaining,
      is_active: remaining > 0,
    })
    .eq('id', params.newPackageId)

  if (updateNewError) {
    console.warn('settle new package:', updateNewError.message)
    return null
  }

  for (const pkg of negatives) {
    const take = Math.abs(pkg.remaining_sessions)
    const { data: deductedLessons } = await supabase
      .from('lessons')
      .select('id, lesson_date, start_time')
      .eq('member_id', params.memberId)
      .eq('session_package_id', pkg.id)
      .eq('session_deducted', true)
      .order('lesson_date', { ascending: false })
      .order('start_time', { ascending: false })
      .limit(take)

    const lessonIds = (deductedLessons ?? []).map((lesson) => lesson.id)
    if (lessonIds.length > 0) {
      await supabase
        .from('lessons')
        .update({ session_package_id: params.newPackageId })
        .in('id', lessonIds)

      await supabase
        .from('lesson_sessions')
        .update({ session_package_id: params.newPackageId })
        .in('lesson_id', lessonIds)
    }

    await supabase
      .from('session_packages')
      .update({ remaining_sessions: 0, is_active: false })
      .eq('id', pkg.id)

    await relinkOpenLessonsToPackage(supabase, {
      memberId: params.memberId,
      fromPackageId: pkg.id,
      toPackageId: params.newPackageId,
    })
  }

  await supabase.from('session_transactions').insert({
    member_id: params.memberId,
    session_package_id: params.newPackageId,
    delta: -overage,
    balance_after: remaining,
    reason: 'overage_settlement',
    note: `이전 초과 사용 ${overage}회 자동 정산`,
  })

  const { error: syncError } = await supabase.rpc('sync_member_remaining_sessions', {
    p_member_id: params.memberId,
  })
  if (syncError) {
    console.warn('sync_member_remaining_sessions:', syncError.message)
  }

  return {
    remaining,
    overage,
    message: formatOverageSettlementMessage(overage, remaining),
  }
}

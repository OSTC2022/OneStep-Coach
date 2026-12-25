'use server'

import { requireRole } from '@/lib/actions/auth'
import {
  listPendingAccounts,
  type PendingAccountRow,
} from '@/lib/actions/auth-registration'
import { getMember, getMembers } from '@/lib/actions/members'
import { getSessionPackages } from '@/lib/actions/sessions'
import { getSessionTransactionsForMember } from '@/lib/actions/lesson-sessions'
import {
  getMemberAccountEmail,
  getMemberLinkedProfileRole,
} from '@/lib/actions/member-account'
import { getInstructors } from '@/lib/actions/instructors'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createStaffDataClient } from '@/lib/supabase/staff-data-client'
import {
  DUPLICATE_MATCH_REASON_LABELS,
  parseDuplicateMatchReason,
  type MemberAccountLinkStatus,
  type MemberMembershipStatus,
  type MemberSourceType,
} from '@/lib/member-account-status'
import { calculateAgeFromBirthDate } from '@/lib/member-utils'
import type {
  AttendanceStatus,
  Member,
  SessionPackage,
  SessionTransaction,
} from '@/lib/types'

/** 사이드바 좌상단 요약 — 가입 대기 수 · 중복 후보 수 */
export type AdminQuickSummary = {
  pendingCount: number
  duplicateCandidateCount: number
}

/** 가입 대기 목록 행 — 대기 계정 정보 + 가입 시 생성된 회원 프로필 보강 */
export type AdminPendingSignup = PendingAccountRow & {
  signupName: string | null
  age: number | null
  sport: string | null
  membershipStatus: MemberMembershipStatus | null
  accountLinkStatus: MemberAccountLinkStatus | null
  duplicateMatchReasonLabel: string | null
  duplicateOfMemberId: string | null
  duplicateOfMemberName: string | null
}

/** 회원 검색 결과 행 */
export type AdminQuickMemberOption = {
  id: string
  name: string
  phone: string | null
  parent_phone: string | null
  sport: string | null
  birth_date: string | null
  age: number | null
  is_active: boolean
  membership_status: MemberMembershipStatus | null
  account_link_status: MemberAccountLinkStatus | null
  primary_instructor_name: string | null
}

export type AdminQuickLesson = {
  id: string
  lesson_date: string
  start_time: string | null
  end_time: string | null
  lesson_type: string | null
  attendance_status: AttendanceStatus | string | null
  session_deducted: boolean | null
  content: string | null
  instructor_name: string | null
}

export type AdminQuickPackage = Pick<
  SessionPackage,
  | 'id'
  | 'total_sessions'
  | 'remaining_sessions'
  | 'price'
  | 'paid_at'
  | 'expires_at'
  | 'payment_method'
  | 'note'
  | 'is_active'
  | 'created_at'
  | 'deleted_at'
>

export type AdminQuickInstructorOption = {
  id: string
  name: string
  calendar_color: string | null
}

export type AdminQuickMemberDetail = {
  member: Member
  packages: AdminQuickPackage[]
  recentLessons: AdminQuickLesson[]
  recentTransactions: SessionTransaction[]
  accountEmail: string | null
  accountEmailSource: 'auth' | 'invite' | null
  linkedProfileRole: string | null
  sourceType: MemberSourceType
  linkStatus: MemberAccountLinkStatus
  membershipStatus: MemberMembershipStatus | null
  duplicateMatchReasonLabel: string | null
  duplicateOfMemberName: string | null
  instructors: AdminQuickInstructorOption[]
}

const EMPTY_SUMMARY: AdminQuickSummary = {
  pendingCount: 0,
  duplicateCandidateCount: 0,
}

export async function getAdminQuickSummary(): Promise<AdminQuickSummary> {
  await requireRole(['admin'])

  let admin: ReturnType<typeof createServiceRoleClient>
  try {
    admin = createServiceRoleClient()
  } catch (error) {
    console.error('getAdminQuickSummary client:', error)
    try {
      const rows = await listPendingAccounts()
      return { ...EMPTY_SUMMARY, pendingCount: rows.length }
    } catch {
      return EMPTY_SUMMARY
    }
  }

  const [pendingRes, duplicateRes] = await Promise.all([
    admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('approval_status', 'pending'),
    admin
      .from('members')
      .select('id', { count: 'exact', head: true })
      .eq('account_link_status', 'duplicate_candidate')
      .is('deleted_at', null),
  ])

  let pendingCount = pendingRes.count ?? 0
  if (pendingRes.error) {
    try {
      pendingCount = (await listPendingAccounts()).length
    } catch {
      pendingCount = 0
    }
  }

  const duplicateCandidateCount = duplicateRes.error
    ? 0
    : duplicateRes.count ?? 0

  return { pendingCount, duplicateCandidateCount }
}

type SignupMemberEnrichRow = {
  id: string
  auth_user_id: string | null
  name: string
  sport: string | null
  birth_date: string | null
  phone: string | null
  parent_phone: string | null
  age: number | null
  membership_status: MemberMembershipStatus | null
  account_link_status: MemberAccountLinkStatus | null
  duplicate_match_reason: string | null
  duplicate_of_member_id: string | null
}

export async function listAdminPendingSignups(): Promise<AdminPendingSignup[]> {
  await requireRole(['admin'])

  const accounts = await listPendingAccounts()
  if (accounts.length === 0) return []

  const accountIds = accounts.map((row) => row.id)
  const admin = createServiceRoleClient()

  const fullSelect =
    'id, auth_user_id, name, sport, birth_date, phone, parent_phone, age, membership_status, account_link_status, duplicate_match_reason, duplicate_of_member_id'
  const legacySelect = 'id, auth_user_id, name, sport, birth_date, phone, parent_phone, age'

  let memberRows: SignupMemberEnrichRow[] = []

  const full = await admin
    .from('members')
    .select(fullSelect)
    .in('auth_user_id', accountIds)

  if (!full.error && full.data) {
    memberRows = full.data as unknown as SignupMemberEnrichRow[]
  } else if (full.error) {
    const legacy = await admin
      .from('members')
      .select(legacySelect)
      .in('auth_user_id', accountIds)
    if (legacy.error) {
      console.error('listAdminPendingSignups members:', legacy.error.message)
    } else {
      memberRows = ((legacy.data ?? []) as Array<Record<string, unknown>>).map(
        (row) => ({
          id: String(row.id),
          auth_user_id: (row.auth_user_id as string | null) ?? null,
          name: String(row.name ?? ''),
          sport: (row.sport as string | null) ?? null,
          birth_date: (row.birth_date as string | null) ?? null,
          phone: (row.phone as string | null) ?? null,
          parent_phone: (row.parent_phone as string | null) ?? null,
          age: typeof row.age === 'number' ? row.age : null,
          membership_status: null,
          account_link_status: null,
          duplicate_match_reason: null,
          duplicate_of_member_id: null,
        }),
      )
    }
  }

  const byAccountId = new Map<string, SignupMemberEnrichRow>()
  for (const row of memberRows) {
    if (row.auth_user_id) byAccountId.set(row.auth_user_id, row)
  }

  const duplicateTargetIds = [
    ...new Set(
      memberRows
        .map((row) => row.duplicate_of_member_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ]
  const duplicateNameById = new Map<string, string>()
  if (duplicateTargetIds.length > 0) {
    const { data: targets } = await admin
      .from('members')
      .select('id, name')
      .in('id', duplicateTargetIds)
    for (const target of targets ?? []) {
      duplicateNameById.set(String(target.id), String(target.name ?? ''))
    }
  }

  return accounts.map((account) => {
    const signupMember = byAccountId.get(account.id) ?? null
    const reasonCode = parseDuplicateMatchReason(
      signupMember?.duplicate_match_reason ?? null,
    )
    const duplicateOfMemberId = signupMember?.duplicate_of_member_id ?? null

    return {
      ...account,
      signupName: signupMember?.name ?? null,
      age:
        signupMember?.age ??
        (signupMember?.birth_date
          ? calculateAgeFromBirthDate(signupMember.birth_date)
          : null),
      sport: signupMember?.sport ?? null,
      membershipStatus: signupMember?.membership_status ?? null,
      accountLinkStatus: signupMember?.account_link_status ?? null,
      duplicateMatchReasonLabel: reasonCode
        ? DUPLICATE_MATCH_REASON_LABELS[reasonCode]
        : null,
      duplicateOfMemberId,
      duplicateOfMemberName: duplicateOfMemberId
        ? duplicateNameById.get(duplicateOfMemberId) ?? null
        : null,
    }
  })
}

export async function searchAdminMembersQuick(
  query: string,
): Promise<AdminQuickMemberOption[]> {
  await requireRole(['admin'])

  const q = query.trim()
  const { data } = await getMembers(
    q
      ? { search: q, limit: 20, orderBy: 'name', orderAsc: true }
      : { limit: 8, orderBy: 'recent_lesson', orderAsc: false },
  )

  return data.map((member) => ({
    id: member.id,
    name: member.name,
    phone: member.phone ?? null,
    parent_phone: member.parent_phone ?? null,
    sport: member.sport ?? null,
    birth_date: member.birth_date ?? null,
    age: member.age ?? null,
    is_active: member.is_active,
    membership_status: member.membership_status ?? null,
    account_link_status: member.account_link_status ?? null,
    primary_instructor_name: member.primary_instructor?.name ?? null,
  }))
}

export async function getAdminMemberQuickDetail(
  memberId: string,
): Promise<AdminQuickMemberDetail | null> {
  await requireRole(['admin'])

  const member = await getMember(memberId)
  if (!member) return null

  const staff = await createStaffDataClient()

  const [
    packagesResult,
    transactions,
    lessonsRes,
    accountEmailInfo,
    linkedProfileRole,
    instructors,
    duplicateTargetRes,
  ] = await Promise.all([
    getSessionPackages({ memberId, withCount: false, skipMemberJoin: true }),
    getSessionTransactionsForMember(memberId, 6),
    staff
      .from('lessons')
      .select(
        'id, lesson_date, start_time, end_time, lesson_type, attendance_status, session_deducted, content, instructor:instructors(id, name)',
      )
      .eq('member_id', memberId)
      .order('lesson_date', { ascending: false })
      .order('start_time', { ascending: false })
      .limit(5),
    getMemberAccountEmail(memberId),
    getMemberLinkedProfileRole(memberId),
    getInstructors({ isActive: true, picker: true }),
    member.duplicate_of_member_id
      ? staff
          .from('members')
          .select('id, name')
          .eq('id', member.duplicate_of_member_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const packages: AdminQuickPackage[] = (packagesResult.data ?? [])
    .filter((pkg) => pkg.deleted_at == null)
    .map((pkg) => ({
      id: pkg.id,
      total_sessions: pkg.total_sessions,
      remaining_sessions: pkg.remaining_sessions,
      price: pkg.price ?? null,
      paid_at: pkg.paid_at ?? null,
      expires_at: pkg.expires_at ?? null,
      payment_method: pkg.payment_method ?? null,
      note: pkg.note ?? null,
      is_active: pkg.is_active,
      created_at: pkg.created_at,
      deleted_at: pkg.deleted_at ?? null,
    }))

  const recentLessons: AdminQuickLesson[] = ((lessonsRes.data ?? []) as Array<
    Record<string, unknown>
  >).map((row) => {
    const instructorRaw = row.instructor as
      | { name?: string | null }
      | Array<{ name?: string | null }>
      | null
    const instructor = Array.isArray(instructorRaw)
      ? instructorRaw[0]
      : instructorRaw
    return {
      id: String(row.id),
      lesson_date: String(row.lesson_date ?? ''),
      start_time: (row.start_time as string | null) ?? null,
      end_time: (row.end_time as string | null) ?? null,
      lesson_type: (row.lesson_type as string | null) ?? null,
      attendance_status: (row.attendance_status as string | null) ?? null,
      session_deducted: (row.session_deducted as boolean | null) ?? null,
      content: (row.content as string | null) ?? null,
      instructor_name: instructor?.name ?? null,
    }
  })

  const reasonCode = parseDuplicateMatchReason(
    member.duplicate_match_reason ?? null,
  )
  const duplicateTargetRow = duplicateTargetRes?.data as
    | { id?: string; name?: string | null }
    | null
    | undefined

  return {
    member,
    packages,
    recentLessons,
    recentTransactions: transactions,
    accountEmail: accountEmailInfo.email,
    accountEmailSource: accountEmailInfo.source,
    linkedProfileRole: linkedProfileRole ?? null,
    sourceType:
      member.source_type === 'self_signup' ? 'self_signup' : 'admin_created',
    linkStatus: member.account_link_status ?? 'unlinked',
    membershipStatus: member.membership_status ?? null,
    duplicateMatchReasonLabel: reasonCode
      ? DUPLICATE_MATCH_REASON_LABELS[reasonCode]
      : null,
    duplicateOfMemberName: duplicateTargetRow?.name ?? null,
    instructors: (instructors ?? []).map((instructor) => ({
      id: instructor.id,
      name: instructor.name,
      calendar_color: instructor.calendar_color ?? null,
    })),
  }
}

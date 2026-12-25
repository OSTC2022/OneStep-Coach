'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  CreditCard,
  History,
  Loader2,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react'
import { useSidebar } from '@/components/ui/sidebar'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { PhoneInput } from '@/components/ui/phone-input'
import { BirthDateInput } from '@/components/members/birth-date-input'
import { SportSelectField } from '@/components/members/sport-select-field'
import { InstructorSelectField } from '@/components/members/instructor-select-field'
import { cn } from '@/lib/utils'
import { formatKoreanPhoneInput } from '@/lib/phone-format'
import {
  AUTO_INSTRUCTOR_ID,
  formatBirthDateDisplay,
  formatMemberAge,
  normalizePrimaryInstructorId,
} from '@/lib/member-utils'
import {
  ACCOUNT_LINK_LABELS,
  MEMBERSHIP_STATUS_LABELS,
  MEMBER_SOURCE_LABELS,
} from '@/lib/member-account-status'
import { formatSessionTransactionReason } from '@/lib/session-package-history'
import { getRoleLabel, profileRoleToAppRole } from '@/lib/roles'
import {
  approveAccount,
  putAccountOnHold,
  rejectAccount,
} from '@/lib/actions/auth-registration'
import { toggleMemberStatus, updateMember } from '@/lib/actions/members'
import {
  getAdminMemberQuickDetail,
  getAdminQuickSummary,
  listAdminPendingSignups,
  searchAdminMembersQuick,
  type AdminPendingSignup,
  type AdminQuickMemberDetail,
  type AdminQuickMemberOption,
  type AdminQuickSummary,
} from '@/lib/actions/admin-quick-access'
import type { SettingsAssignableRole } from '@/lib/settings-accounts-types'
import type { Member } from '@/lib/types'

const LIME = '#A3E635'
const INK = '#0A0F14'

type QuickTab = 'pending' | 'members'

type PendingConfirm = {
  id: string
  kind: 'reject' | 'merge'
}

type MemberFormState = {
  name: string
  phone: string
  parent_phone: string
  birth_date: string
  sport: string
  primary_instructor_id: string
  memo: string
  is_active: boolean
}

function buildMemberForm(member: Member): MemberFormState {
  return {
    name: member.name ?? '',
    phone: member.phone ? formatKoreanPhoneInput(member.phone) : '',
    parent_phone: member.parent_phone
      ? formatKoreanPhoneInput(member.parent_phone)
      : '',
    birth_date: member.birth_date ? member.birth_date.slice(0, 10) : '',
    sport: member.sport ?? '',
    primary_instructor_id: member.primary_instructor_id || AUTO_INSTRUCTOR_ID,
    memo: member.memo ?? '',
    is_active: member.is_active,
  }
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  try {
    return date.toLocaleString('ko-KR', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function formatShortDate(dateKey: string | null | undefined): string {
  if (!dateKey) return '-'
  const [year, month, day] = dateKey.slice(0, 10).split('-')
  if (!year || !month || !day) return dateKey
  return `${Number(month)}/${Number(day)}`
}

function formatTime(time: string | null | undefined): string {
  return time ? time.slice(0, 5) : ''
}

function attendanceLabel(status: string | null | undefined): string {
  switch (status) {
    case 'present':
      return '출석'
    case 'absent':
      return '결석'
    case 'makeup':
      return '보강'
    case 'cancelled':
      return '취소'
    default:
      return status || '-'
  }
}

function resolveRequestedApproveRole(
  account: AdminPendingSignup,
): SettingsAssignableRole | null {
  if (account.role === 'guardian') return 'guardian'
  if (account.role === 'adult_member') return 'adult_member'
  if (account.role === 'coach' || account.role === 'admin') return null
  return 'member'
}

function roleNeedsMemberLink(role: SettingsAssignableRole): boolean {
  return role === 'member' || role === 'adult_member'
}

type AdminQuickAccessContextValue = {
  summary: AdminQuickSummary
  summaryLoaded: boolean
  openPanel: (tab: QuickTab) => void
}

const AdminQuickAccessContext =
  createContext<AdminQuickAccessContextValue | null>(null)

/**
 * 관리자 빠른 메뉴 상태를 대시보드 셸 레벨에서 관리한다.
 * 모바일 사이드바(드로어)는 닫히면 언마운트되므로, 패널(Dialog) 상태가 유지되도록
 * 사이드바 바깥에서 감싼다.
 */
export function AdminQuickAccessProvider({
  enabled,
  children,
}: {
  enabled: boolean
  children: ReactNode
}) {
  const pathname = usePathname()
  const [summary, setSummary] = useState<AdminQuickSummary>({
    pendingCount: 0,
    duplicateCandidateCount: 0,
  })
  const [summaryLoaded, setSummaryLoaded] = useState(false)
  const [dialog, setDialog] = useState<{ tab: QuickTab } | null>(null)

  const refreshSummary = useCallback(async () => {
    try {
      const next = await getAdminQuickSummary()
      setSummary(next)
    } catch (error) {
      console.error('getAdminQuickSummary:', error)
    } finally {
      setSummaryLoaded(true)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    void refreshSummary()
  }, [enabled, refreshSummary, pathname])

  const value = useMemo<AdminQuickAccessContextValue>(
    () => ({
      summary,
      summaryLoaded,
      openPanel: (tab: QuickTab) => setDialog({ tab }),
    }),
    [summary, summaryLoaded],
  )

  return (
    <AdminQuickAccessContext.Provider value={value}>
      {children}
      {enabled && dialog ? (
        <AdminQuickDialog
          initialTab={dialog.tab}
          onClose={() => {
            setDialog(null)
            void refreshSummary()
          }}
          onChanged={() => {
            void refreshSummary()
          }}
        />
      ) : null}
    </AdminQuickAccessContext.Provider>
  )
}

/**
 * 관리자 사이드바 좌상단 — 가입 대기 현황 + 회원 조회·수정 진입 위젯.
 * 다크(#0A0F14) + 라임(#A3E635) 톤의 2줄 요약 카드.
 */
export function AdminQuickAccess() {
  const ctx = useContext(AdminQuickAccessContext)
  const { isMobile, setOpenMobile } = useSidebar()

  if (!ctx) return null

  const { summary, summaryLoaded } = ctx

  function openPanel(tab: QuickTab) {
    if (isMobile) setOpenMobile(false)
    ctx?.openPanel(tab)
  }

  const pendingCount = summary.pendingCount

  return (
    <div className="mt-3 rounded-2xl bg-[#0A0F14] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] ring-1 ring-[#A3E635]/25">
      <button
        type="button"
        onClick={() => openPanel('pending')}
        aria-label={`가입 대기 ${pendingCount}명 — 가입 승인 열기`}
        className="group flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A3E635]/60"
      >
        <span className="flex items-center gap-2 text-[13px] font-semibold text-white">
          <UserPlus className="h-4 w-4 shrink-0 text-[#A3E635]" />
          가입 대기
        </span>
        {!summaryLoaded ? (
          <span className="h-4 w-8 animate-pulse rounded-full bg-white/15" />
        ) : pendingCount > 0 ? (
          <span className="inline-flex items-center rounded-full bg-[#A3E635] px-2 py-0.5 text-[11px] font-extrabold leading-4 text-[#0A0F14] tabular-nums">
            {pendingCount}명
          </span>
        ) : (
          <span className="text-[11px] font-medium text-white/45 tabular-nums">
            0명
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={() => openPanel('members')}
        aria-label="회원 조회·수정 열기"
        className="group flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A3E635]/60"
      >
        <span className="flex items-center gap-2 text-[13px] font-medium text-white/90">
          <Search className="h-4 w-4 shrink-0 text-[#A3E635]" />
          회원 조회·수정
        </span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-white/35 transition-transform group-hover:translate-x-0.5 group-hover:text-[#A3E635]" />
      </button>
    </div>
  )
}

function AdminQuickDialog({
  initialTab,
  onClose,
  onChanged,
}: {
  initialTab: QuickTab
  onClose: () => void
  onChanged: () => void
}) {
  const router = useRouter()
  const { isMobile } = useSidebar()

  const [tab, setTab] = useState<QuickTab>(initialTab)

  // 가입 대기
  const [pending, setPending] = useState<AdminPendingSignup[] | null>(null)
  const [pendingError, setPendingError] = useState<string | null>(null)
  const [pendingRefreshing, setPendingRefreshing] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null)

  // 회원 검색
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<AdminQuickMemberOption[] | null>(null)
  const [searching, setSearching] = useState(false)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  // 회원 상세
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null)
  const [detail, setDetail] = useState<AdminQuickMemberDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [pendingSource, setPendingSource] = useState<AdminPendingSignup | null>(
    null,
  )
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<MemberFormState | null>(null)

  const loadPending = useCallback(async (silent = false) => {
    setPendingError(null)
    if (silent) setPendingRefreshing(true)
    try {
      const rows = await listAdminPendingSignups()
      setPending(rows)
    } catch (error) {
      console.error('listAdminPendingSignups:', error)
      setPendingError('가입 대기 목록을 불러오지 못했습니다.')
    } finally {
      setPendingRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void loadPending()
  }, [loadPending])

  const runSearch = useCallback(async (rawQuery: string) => {
    setSearching(true)
    try {
      const rows = await searchAdminMembersQuick(rawQuery)
      setResults(rows)
    } catch (error) {
      console.error('searchAdminMembersQuick:', error)
      toast.error('회원 검색 실패', {
        description: '검색 중 오류가 발생했습니다.',
      })
    } finally {
      setSearching(false)
    }
  }, [])

  useEffect(() => {
    if (tab !== 'members' || selectedMemberId) return
    const q = query.trim()
    const timer = window.setTimeout(() => {
      void runSearch(q)
    }, q ? 250 : 0)
    return () => window.clearTimeout(timer)
  }, [tab, query, selectedMemberId, runSearch])

  useEffect(() => {
    if (tab !== 'members' || selectedMemberId || isMobile) return
    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [tab, selectedMemberId, isMobile])

  const pendingCount = pending?.length ?? 0

  async function executeApprove(
    account: AdminPendingSignup,
    memberId: string | null,
  ) {
    const role = resolveRequestedApproveRole(account)
    if (!role) {
      toast.info('강사·관리자 권한은 설정 > 가입 승인에서 승인해주세요.')
      return
    }
    setBusyId(account.id)
    try {
      const result = await approveAccount(account.id, role, null, memberId)
      if (result.error) {
        toast.error('승인 실패', { description: result.error })
        return
      }
      const loginHint = result.loginEmail
        ? `로그인: ${result.loginEmail}`
        : '이메일 없이 가입 — 발급된 로그인 ID를 안내해주세요.'
      toast.success(
        `${account.full_name || account.signupName || '회원'} 님 가입을 승인했습니다.`,
        { description: loginHint },
      )
      setPending((prev) =>
        prev ? prev.filter((row) => row.id !== account.id) : prev,
      )
      setConfirm(null)
      if (pendingSource?.id === account.id) {
        setPendingSource(null)
        setSelectedMemberId(null)
        setDetail(null)
        setEditing(false)
        setForm(null)
        setTab('pending')
      }
      onChanged()
      router.refresh()
    } catch (error) {
      console.error('approveAccount:', error)
      toast.error('승인 실패', {
        description: '서버 요청 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
      })
    } finally {
      setBusyId(null)
    }
  }

  function requestApprove(account: AdminPendingSignup) {
    const role = resolveRequestedApproveRole(account)
    if (!role) {
      toast.info('강사·관리자 권한은 설정 > 가입 승인에서 승인해주세요.')
      return
    }
    if (roleNeedsMemberLink(role) && !account.signupMemberId) {
      toast.info(
        '연결할 회원 프로필이 없습니다. 설정 > 가입 승인에서 회원을 연결해 승인해주세요.',
      )
      return
    }
    if (account.accountLinkStatus === 'duplicate_candidate') {
      setConfirm({ id: account.id, kind: 'merge' })
      return
    }
    void executeApprove(account, account.signupMemberId ?? null)
  }

  function confirmApprove(account: AdminPendingSignup) {
    const targetMemberId =
      account.accountLinkStatus === 'duplicate_candidate'
        ? account.duplicateOfMemberId ?? account.signupMemberId ?? null
        : account.signupMemberId ?? null
    void executeApprove(account, targetMemberId)
  }

  async function executeReject(account: AdminPendingSignup) {
    setBusyId(account.id)
    try {
      const result = await rejectAccount(account.id)
      if (result.error) {
        toast.error('거절 실패', { description: result.error })
        return
      }
      toast.success(`${account.full_name || '가입 신청'} 님 가입을 거절했습니다.`)
      setPending((prev) =>
        prev ? prev.filter((row) => row.id !== account.id) : prev,
      )
      setConfirm(null)
      onChanged()
      router.refresh()
    } catch (error) {
      console.error('rejectAccount:', error)
      toast.error('거절 실패', {
        description: '서버 요청 중 오류가 발생했습니다.',
      })
    } finally {
      setBusyId(null)
    }
  }

  async function executeHold(account: AdminPendingSignup) {
    setBusyId(account.id)
    try {
      const result = await putAccountOnHold(account.id)
      if (result.error) {
        toast.error('보류 실패', { description: result.error })
        return
      }
      toast.success(`${account.full_name || '가입 신청'} 님을 보류로 이동했습니다.`, {
        description: '로그인 시 「회원가입 대기중」으로 안내됩니다.',
      })
      setPending((prev) =>
        prev ? prev.filter((row) => row.id !== account.id) : prev,
      )
      setConfirm(null)
      onChanged()
      router.refresh()
    } catch (error) {
      console.error('putAccountOnHold:', error)
      toast.error('보류 실패', {
        description: '서버 요청 중 오류가 발생했습니다.',
      })
    } finally {
      setBusyId(null)
    }
  }

  const openMemberDetail = useCallback(
    async (memberId: string, source: AdminPendingSignup | null) => {
      setTab('members')
      setSelectedMemberId(memberId)
      setPendingSource(source)
      setDetail(null)
      setEditing(false)
      setForm(null)
      setConfirm(null)
      setDetailLoading(true)
      try {
        const next = await getAdminMemberQuickDetail(memberId)
        if (!next) {
          toast.error('회원 정보를 찾을 수 없습니다.')
          setSelectedMemberId(null)
          setPendingSource(null)
          return
        }
        setDetail(next)
        setForm(buildMemberForm(next.member))
      } catch (error) {
        console.error('getAdminMemberQuickDetail:', error)
        toast.error('회원 정보를 불러오지 못했습니다.')
        setSelectedMemberId(null)
        setPendingSource(null)
      } finally {
        setDetailLoading(false)
      }
    },
    [],
  )

  function openPendingAccount(account: AdminPendingSignup) {
    if (!account.signupMemberId) {
      toast.info(
        '가입 시 생성된 회원 프로필이 없습니다. 설정 > 가입 승인에서 권한과 회원을 연결해 승인해주세요.',
      )
      return
    }
    void openMemberDetail(account.signupMemberId, account)
  }

  async function refreshDetail(memberId: string) {
    const next = await getAdminMemberQuickDetail(memberId)
    if (next) {
      setDetail(next)
      setForm(buildMemberForm(next.member))
    }
  }

  async function handleSave(event?: FormEvent) {
    event?.preventDefault()
    if (!detail || !form || saving) return
    const trimmedName = form.name.trim()
    if (!trimmedName) {
      toast.error('이름을 입력해주세요.')
      return
    }
    setSaving(true)
    try {
      const result = await updateMember(detail.member.id, {
        name: trimmedName,
        birth_date: form.birth_date,
        phone: form.phone,
        parent_phone: form.parent_phone,
        sport: form.sport,
        memo: form.memo,
        primary_instructor_id:
          normalizePrimaryInstructorId(form.primary_instructor_id) ?? '',
      })
      if (result.error) {
        toast.error('저장 실패', { description: result.error })
        return
      }
      if (form.is_active !== detail.member.is_active) {
        const statusResult = await toggleMemberStatus(
          detail.member.id,
          form.is_active,
        )
        if (statusResult.error) {
          toast.error('활성 상태 저장 실패', { description: statusResult.error })
          return
        }
      }
      if (result.warning) {
        toast.warning('일부 항목만 저장됨', { description: result.warning })
      } else {
        toast.success('회원 정보가 저장되었습니다.')
      }
      setResults((prev) =>
        prev
          ? prev.map((row) =>
              row.id === detail.member.id
                ? {
                    ...row,
                    name: trimmedName,
                    phone: form.phone.trim() || null,
                    parent_phone: form.parent_phone.trim() || null,
                    sport: form.sport.trim() || null,
                    is_active: form.is_active,
                  }
                : row,
            )
          : prev,
      )
      await refreshDetail(detail.member.id)
      setEditing(false)
      router.refresh()
    } catch (error) {
      console.error('updateMember:', error)
      toast.error('저장 실패', {
        description: '서버 요청 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
      })
    } finally {
      setSaving(false)
    }
  }

  function closeDetail() {
    const backToPending = Boolean(pendingSource)
    setSelectedMemberId(null)
    setDetail(null)
    setPendingSource(null)
    setEditing(false)
    setForm(null)
    setConfirm(null)
    if (backToPending) {
      setTab('pending')
      void loadPending(true)
    }
  }

  function goToTab(next: QuickTab) {
    if (next === tab) return
    setSelectedMemberId(null)
    setDetail(null)
    setPendingSource(null)
    setEditing(false)
    setForm(null)
    setConfirm(null)
    setTab(next)
    if (next === 'pending') void loadPending(true)
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        mobileSheet
        showCloseButton={false}
        className="flex max-h-[min(92dvh,840px)] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
      >
        <DialogTitle className="sr-only">
          관리자 빠른 메뉴 — 가입 대기 및 회원 조회·수정
        </DialogTitle>
        <DialogDescription className="sr-only">
          가입 승인 대기 계정을 확인·승인·보류·거절하고, 회원을 검색해
          정보를 보고 수정합니다.
        </DialogDescription>

        {/* 다크 + 라임 헤더 */}
        <div className="shrink-0 bg-[#0A0F14] px-4 pb-3 pt-4 text-white sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="flex h-7 w-7 items-center justify-center rounded-lg"
                style={{ backgroundColor: LIME, color: INK }}
              >
                <ShieldCheck className="h-4 w-4" />
              </span>
              <p className="text-sm font-semibold">관리자 빠른 메뉴</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="rounded-lg p-1.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="관리자 빠른 메뉴 탭"
            className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-white/[0.06] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'pending'}
              onClick={() => goToTab('pending')}
              className={cn(
                'flex h-9 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold transition-colors',
                tab === 'pending'
                  ? 'text-[#0A0F14]'
                  : 'text-white/65 hover:bg-white/[0.05] hover:text-white',
              )}
              style={tab === 'pending' ? { backgroundColor: LIME } : undefined}
            >
              <UserPlus className="h-3.5 w-3.5" />
              가입 대기
              <span
                className={cn(
                  'rounded-full px-1.5 py-px text-[11px] font-extrabold tabular-nums',
                  tab === 'pending'
                    ? 'bg-[#0A0F14]/15 text-[#0A0F14]'
                    : pendingCount > 0
                      ? 'bg-[#A3E635] text-[#0A0F14]'
                      : 'bg-white/10 text-white/60',
                )}
              >
                {pending === null ? '…' : pendingCount}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'members'}
              onClick={() => goToTab('members')}
              className={cn(
                'flex h-9 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold transition-colors',
                tab === 'members'
                  ? 'text-[#0A0F14]'
                  : 'text-white/65 hover:bg-white/[0.05] hover:text-white',
              )}
              style={tab === 'members' ? { backgroundColor: LIME } : undefined}
            >
              <Search className="h-3.5 w-3.5" />
              회원 조회·수정
            </button>
          </div>
        </div>

        {/* 본문 */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] sm:p-5">
          {tab === 'pending' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  승인 대기 <strong className="text-foreground">{pendingCount}명</strong>
                  {pending && pending.length > 0 ? (
                    <>
                      {' '}
                      · 승인하면 바로 로그인할 수 있습니다.
                    </>
                  ) : null}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0"
                  disabled={pendingRefreshing}
                  onClick={() => void loadPending(true)}
                >
                  {pendingRefreshing ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  새로고침
                </Button>
              </div>

              {pendingError ? (
                <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-6 text-center text-sm text-destructive">
                  {pendingError}
                </div>
              ) : pending === null ? (
                <div className="flex items-center justify-center py-12 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : pending.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border py-12 text-center">
                  <Check className="h-6 w-6 text-[#A3E635]" />
                  <p className="text-sm font-medium text-foreground">
                    가입 대기 중인 계정이 없습니다.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    새 가입 신청이 들어오면 왼쪽 위 배지에 표시됩니다.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {pending.map((account) => (
                    <PendingSignupRow
                      key={account.id}
                      account={account}
                      busy={busyId === account.id}
                      confirm={confirm?.id === account.id ? confirm : null}
                      onRequestApprove={() => requestApprove(account)}
                      onConfirmApprove={() => confirmApprove(account)}
                      onRequestReject={() =>
                        setConfirm({ id: account.id, kind: 'reject' })
                      }
                      onConfirmReject={() => void executeReject(account)}
                      onHold={() => void executeHold(account)}
                      onCancelConfirm={() => setConfirm(null)}
                      onOpenMember={() => openPendingAccount(account)}
                    />
                  ))}
                </ul>
              )}
            </div>
          ) : selectedMemberId ? (
            <MemberDetailPanel
              loading={detailLoading}
              detail={detail}
              pendingSource={pendingSource}
              busy={busyId === pendingSource?.id}
              editBusy={saving}
              editing={editing}
              form={form}
              confirm={confirm}
              onBack={closeDetail}
              onCloseDialog={onClose}
              onStartEdit={() => setEditing(true)}
              onCancelEdit={() => {
                setEditing(false)
                if (detail) setForm(buildMemberForm(detail.member))
              }}
              onChangeForm={(patch) =>
                setForm((prev) => (prev ? { ...prev, ...patch } : prev))
              }
              onSave={handleSave}
              onApprovePending={() => {
                if (pendingSource) {
                  void executeApprove(
                    pendingSource,
                    pendingSource.signupMemberId ?? null,
                  )
                }
              }}
              onRequestMerge={() => {
                if (pendingSource) {
                  setConfirm({ id: pendingSource.id, kind: 'merge' })
                }
              }}
              onConfirmMerge={() => {
                if (pendingSource) confirmApprove(pendingSource)
              }}
              onCancelConfirm={() => setConfirm(null)}
            />
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="이름·전화번호로 회원 검색"
                  aria-label="회원 검색"
                  className="h-10 pl-9 pr-9"
                />
                {searching ? (
                  <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                ) : null}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {query.trim()
                  ? `'${query.trim()}' 검색 결과 ${results?.length ?? 0}명`
                  : '최근 수업이 있는 회원을 먼저 보여줍니다. 이름이나 전화번호를 입력해 찾으세요.'}
              </p>
              {results === null ? (
                <div className="flex items-center justify-center py-12 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : results.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                  검색 결과가 없습니다.
                </div>
              ) : (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                  {results.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => void openMemberDetail(row.id, null)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/50"
                      >
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-foreground">
                              {row.name}
                            </span>
                            {row.sport ? (
                              <span className="text-xs text-muted-foreground">
                                {row.sport}
                              </span>
                            ) : null}
                            {row.birth_date ? (
                              <span className="text-xs text-muted-foreground">
                                {formatMemberAge({
                                  age: row.age,
                                  birth_date: row.birth_date,
                                })}
                              </span>
                            ) : row.age != null ? (
                              <span className="text-xs text-muted-foreground">
                                {row.age}세
                              </span>
                            ) : null}
                            {!row.is_active ? (
                              <Badge variant="secondary" className="text-[10px]">
                                비활성
                              </Badge>
                            ) : null}
                            {row.account_link_status ===
                            'duplicate_candidate' ? (
                              <Badge className="bg-amber-500/15 text-[10px] text-amber-600 hover:bg-amber-500/15 dark:text-amber-400">
                                중복 후보
                              </Badge>
                            ) : null}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {row.phone || '연락처 없음'}
                            {row.parent_phone
                              ? ` · 보호자 ${row.parent_phone}`
                              : ''}
                            {row.primary_instructor_name
                              ? ` · 담당 ${row.primary_instructor_name}`
                              : ''}
                          </span>
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function PendingSignupRow({
  account,
  busy,
  confirm,
  onRequestApprove,
  onConfirmApprove,
  onRequestReject,
  onConfirmReject,
  onHold,
  onCancelConfirm,
  onOpenMember,
}: {
  account: AdminPendingSignup
  busy: boolean
  confirm: PendingConfirm | null
  onRequestApprove: () => void
  onConfirmApprove: () => void
  onRequestReject: () => void
  onConfirmReject: () => void
  onHold: () => void
  onCancelConfirm: () => void
  onOpenMember: () => void
}) {
  const isDuplicate = account.accountLinkStatus === 'duplicate_candidate'
  const displayName =
    account.full_name || account.signupName || '이름 없음'
  const emailLabel =
    account.email ||
    (account.loginEmail ? `로그인 ID: ${account.loginEmail}` : '이메일 없음')

  return (
    <li className="rounded-xl border border-border bg-card p-3 sm:p-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[15px] font-semibold text-foreground">
              {displayName}
            </span>
            <Badge variant="secondary" className="text-[10px]">
              {account.roleLabel}
            </Badge>
            {isDuplicate ? (
              <Badge className="bg-amber-500/15 text-[10px] text-amber-600 hover:bg-amber-500/15 dark:text-amber-400">
                중복 후보
              </Badge>
            ) : null}
          </div>
          <p className="break-all text-xs text-muted-foreground">{emailLabel}</p>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-foreground/80">
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3 w-3 text-muted-foreground" />
              {account.phone || '연락처 없음'}
              {account.parent_phone ? ` · 보호자 ${account.parent_phone}` : ''}
            </span>
            <span className="tabular-nums">
              생년월일 {formatBirthDateDisplay(account.birth_date)}
              {account.birth_date
                ? ` · ${formatMemberAge({
                    age: account.age,
                    birth_date: account.birth_date,
                  })}`
                : account.age != null
                  ? ` · ${account.age}세`
                  : ''}
            </span>
            <span>종목 {account.sport || '-'}</span>
            <span className="tabular-nums">
              신청 {formatDateTime(account.created_at)}
            </span>
          </div>
          {isDuplicate ? (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              중복 후보 · {account.duplicateMatchReasonLabel ?? '유사 정보'}
              {account.duplicateOfMemberName
                ? ` → 기존 회원 ${account.duplicateOfMemberName}`
                : ''}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            className="h-8 font-semibold hover:opacity-90"
            style={{ backgroundColor: LIME, color: INK }}
            disabled={busy}
            onClick={onRequestApprove}
          >
            {busy ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="mr-1 h-3.5 w-3.5" />
            )}
            가입 승인
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8"
            disabled={busy}
            onClick={onOpenMember}
          >
            <Pencil className="mr-1 h-3.5 w-3.5" />
            정보 보기/수정
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 text-muted-foreground"
            disabled={busy}
            onClick={onHold}
          >
            보류
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 text-destructive hover:text-destructive"
            disabled={busy}
            onClick={onRequestReject}
          >
            거절
          </Button>
        </div>
      </div>

      {confirm ? (
        <div
          className={cn(
            'mt-3 rounded-lg border px-3 py-2.5 text-xs',
            confirm.kind === 'reject'
              ? 'border-destructive/40 bg-destructive/5'
              : 'border-amber-500/40 bg-amber-500/10',
          )}
        >
          {confirm.kind === 'reject' ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-foreground">
                정말 거절할까요?{' '}
                <span className="text-muted-foreground">
                  {displayName} 계정은 거절 상태가 되어 로그인할 수 없습니다.
                </span>
              </p>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  className="h-8"
                  disabled={busy}
                  onClick={onConfirmReject}
                >
                  {busy ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  거절 확정
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={busy}
                  onClick={onCancelConfirm}
                >
                  취소
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-foreground">
                중복 후보(
                {account.duplicateMatchReasonLabel ?? '유사 정보'})입니다.{' '}
                {account.duplicateOfMemberName
                  ? `기존 회원 ${account.duplicateOfMemberName} 님과 동일인이라면 연결해 승인합니다.`
                  : '기존 회원과 연결해 승인합니다.'}
              </p>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  className="h-8 font-semibold hover:opacity-90"
                  style={{ backgroundColor: LIME, color: INK }}
                  disabled={busy}
                  onClick={onConfirmApprove}
                >
                  {busy ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="mr-1 h-3.5 w-3.5" />
                  )}
                  기존 회원과 연결해 승인
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={busy}
                  onClick={onOpenMember}
                >
                  회원 정보 보기
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={busy}
                  onClick={onCancelConfirm}
                >
                  취소
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </li>
  )
}

function MemberDetailPanel({
  loading,
  detail,
  pendingSource,
  busy,
  editBusy,
  editing,
  form,
  confirm,
  onBack,
  onCloseDialog,
  onStartEdit,
  onCancelEdit,
  onChangeForm,
  onSave,
  onApprovePending,
  onRequestMerge,
  onConfirmMerge,
  onCancelConfirm,
}: {
  loading: boolean
  detail: AdminQuickMemberDetail | null
  pendingSource: AdminPendingSignup | null
  busy: boolean
  editBusy: boolean
  editing: boolean
  form: MemberFormState | null
  confirm: PendingConfirm | null
  onBack: () => void
  onCloseDialog: () => void
  onStartEdit: () => void
  onCancelEdit: () => void
  onChangeForm: (patch: Partial<MemberFormState>) => void
  onSave: (event?: FormEvent) => void | Promise<void>
  onApprovePending: () => void
  onRequestMerge: () => void
  onConfirmMerge: () => void
  onCancelConfirm: () => void
}) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-14 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        <p className="text-xs">회원 정보를 불러오는 중…</p>
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="space-y-3">
        <Button variant="ghost" size="sm" className="h-8" onClick={onBack}>
          <ArrowLeft className="mr-1 h-3.5 w-3.5" />
          돌아가기
        </Button>
        <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
          회원 정보를 불러오지 못했습니다.
        </div>
      </div>
    )
  }

  const member = detail.member
  const isDuplicateCandidate =
    detail.linkStatus === 'duplicate_candidate' || detail.duplicateOfMemberName != null
  const activePackages = detail.packages
    .filter((pkg) => pkg.is_active !== false && pkg.remaining_sessions > 0)
    .sort((a, b) =>
      String(b.paid_at ?? b.created_at ?? '').localeCompare(
        String(a.paid_at ?? a.created_at ?? ''),
      ),
    )
  const otherPackages = detail.packages
    .filter((pkg) => !(pkg.is_active !== false && pkg.remaining_sessions > 0))
    .sort((a, b) =>
      String(b.paid_at ?? b.created_at ?? '').localeCompare(
        String(a.paid_at ?? a.created_at ?? ''),
      ),
    )
  const remainingTotal = member.remaining_sessions ?? 0
  const backLabel = pendingSource ? '가입 대기로 돌아가기' : '검색으로 돌아가기'
  const pendingIsDuplicate =
    pendingSource?.accountLinkStatus === 'duplicate_candidate'

  return (
    <div className="space-y-3">
      {/* 회원 헤더 */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            aria-label={backLabel}
            onClick={onBack}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="truncate text-base font-bold text-foreground">
                {member.name}
              </h3>
              <Badge
                className={cn(
                  'text-[10px]',
                  member.is_active
                    ? 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-400'
                    : 'bg-muted text-muted-foreground hover:bg-muted',
                )}
                variant="secondary"
              >
                {member.is_active ? '활성' : '비활성'}
              </Badge>
              {detail.membershipStatus ? (
                <Badge variant="outline" className="text-[10px]">
                  {MEMBERSHIP_STATUS_LABELS[detail.membershipStatus]}
                </Badge>
              ) : null}
              {pendingSource ? (
                <Badge
                  className="text-[10px] hover:opacity-100"
                  style={{ backgroundColor: LIME, color: INK }}
                >
                  가입 대기
                </Badge>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {[
                member.sport || '종목 없음',
                member.birth_date || member.age != null
                  ? formatMemberAge({
                      age: member.age,
                      birth_date: member.birth_date,
                    })
                  : null,
                member.primary_instructor?.name
                  ? `담당 ${member.primary_instructor.name}`
                  : '담당 미지정',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-1 pl-9 sm:pl-0">
          {!editing ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              onClick={onStartEdit}
            >
              <Pencil className="mr-1 h-3.5 w-3.5" />
              정보 수정
            </Button>
          ) : null}
          <Link
            href={`/dashboard/members/${member.id}`}
            prefetch={false}
            onClick={onCloseDialog}
            className="inline-flex h-8 items-center rounded-md px-2 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            전체 페이지
          </Link>
        </div>
      </div>

      {/* 가입 대기 출처 배너 */}
      {pendingSource ? (
        <div
          className="rounded-xl p-3 text-white"
          style={{ backgroundColor: INK }}
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <UserPlus className="h-4 w-4" style={{ color: LIME }} />
                가입 대기 계정 — {pendingSource.full_name || '이름 없음'}
              </p>
              <p className="mt-0.5 break-all text-[11px] text-white/60">
                {pendingSource.email ||
                  pendingSource.loginEmail ||
                  '이메일 없음'}{' '}
                · 신청 {formatDateTime(pendingSource.created_at)} ·{' '}
                {pendingSource.roleLabel}
              </p>
              {pendingIsDuplicate ? (
                <p className="mt-1 text-[11px] text-amber-300">
                  중복 후보 ·{' '}
                  {pendingSource.duplicateMatchReasonLabel ?? '유사 정보'}
                  {pendingSource.duplicateOfMemberName
                    ? ` → 기존 회원 ${pendingSource.duplicateOfMemberName}`
                    : ''}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-white/55">
                  아래 회원 정보를 확인·수정한 뒤 승인하세요.
                </p>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              className="h-8 shrink-0 font-semibold hover:opacity-90"
              style={{ backgroundColor: LIME, color: INK }}
              disabled={busy}
              onClick={pendingIsDuplicate ? onRequestMerge : onApprovePending}
            >
              {busy ? (
                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="mr-1 h-3.5 w-3.5" />
              )}
              {pendingIsDuplicate ? '기존 회원과 연결해 승인' : '가입 승인'}
            </Button>
          </div>

          {confirm?.id === pendingSource.id ? (
            <div className="mt-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p>
                  기존 회원{' '}
                  <strong>{pendingSource.duplicateOfMemberName ?? '동일인'}</strong>{' '}
                  님에게 이 로그인 계정을 연결하고 가입 대기 프로필을 하나로
                  합칩니다.
                </p>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 font-semibold hover:opacity-90"
                    style={{ backgroundColor: LIME, color: INK }}
                    disabled={busy}
                    onClick={onConfirmMerge}
                  >
                    {busy ? (
                      <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    연결해 승인
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                    disabled={busy}
                    onClick={onCancelConfirm}
                  >
                    취소
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 기본 정보 (보기 / 수정) */}
      {editing && form ? (
        <form
          onSubmit={(event) => void onSave(event)}
          className="space-y-4 rounded-xl border border-border bg-card p-3 sm:p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="aq-name">이름 *</Label>
              <Input
                id="aq-name"
                value={form.name}
                onChange={(event) => onChangeForm({ name: event.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="aq-phone">전화번호</Label>
              <PhoneInput
                id="aq-phone"
                value={form.phone}
                onChange={(phone) => onChangeForm({ phone })}
                placeholder="010-0000-0000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="aq-parent-phone">보호자 전화번호</Label>
              <PhoneInput
                id="aq-parent-phone"
                value={form.parent_phone}
                onChange={(parent_phone) => onChangeForm({ parent_phone })}
                placeholder="010-0000-0000"
              />
            </div>
            <BirthDateInput
              id="aq-birth-date"
              value={form.birth_date}
              onChange={(birth_date) => onChangeForm({ birth_date })}
            />
            <SportSelectField
              id="aq-sport"
              label="종목"
              value={form.sport}
              onChange={(sport) => onChangeForm({ sport })}
            />
            <InstructorSelectField
              id="aq-instructor"
              label="담당 코치"
              value={form.primary_instructor_id}
              onChange={(primary_instructor_id) =>
                onChangeForm({ primary_instructor_id })
              }
              instructors={detail.instructors}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="aq-memo">메모</Label>
            <Textarea
              id="aq-memo"
              rows={3}
              value={form.memo}
              onChange={(event) => onChangeForm({ memo: event.target.value })}
              placeholder="수업·컨디션 등 메모"
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <div>
              <Label htmlFor="aq-active" className="text-sm">
                활성 회원
              </Label>
              <p className="text-[11px] text-muted-foreground">
                끄면 비활성으로 바뀌고 회원 목록 기본 필터에서 빠집니다.
              </p>
            </div>
            <Switch
              id="aq-active"
              checked={form.is_active}
              onCheckedChange={(checked) => onChangeForm({ is_active: checked })}
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              className="h-9 flex-1 font-semibold hover:opacity-90"
              style={{ backgroundColor: LIME, color: INK }}
              disabled={editBusy}
            >
              {editBusy ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="mr-1.5 h-3.5 w-3.5" />
              )}
              {editBusy ? '저장 중…' : '저장'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 flex-1"
              disabled={editBusy}
              onClick={onCancelEdit}
            >
              취소
            </Button>
          </div>
        </form>
      ) : (
        <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-sm sm:grid-cols-3">
            <InfoItem label="전화번호" value={member.phone || '-'} tabular />
            <InfoItem
              label="보호자 전화번호"
              value={member.parent_phone || '-'}
              tabular
            />
            <InfoItem
              label="생년월일 · 나이"
              value={`${formatBirthDateDisplay(member.birth_date)}${
                member.birth_date
                  ? ` · ${formatMemberAge({
                      age: member.age,
                      birth_date: member.birth_date,
                    })}`
                  : ''
              }`}
            />
            <InfoItem label="종목" value={member.sport || '-'} />
            <InfoItem
              label="담당 코치"
              value={member.primary_instructor?.name || '미지정'}
            />
            <InfoItem
              label="상태"
              value={member.is_active ? '활성' : '비활성'}
            />
            <InfoItem
              label="계정 연동"
              value={`${ACCOUNT_LINK_LABELS[detail.linkStatus] ?? detail.linkStatus}${
                detail.accountEmail ? ` · ${detail.accountEmail}` : ''
              }${detail.linkedProfileRole ? ` (${getRoleLabel(profileRoleToAppRole(detail.linkedProfileRole))})` : ''}`}
            />
            <InfoItem
              label="가입 경로"
              value={MEMBER_SOURCE_LABELS[detail.sourceType] ?? detail.sourceType}
            />
            <InfoItem
              label="등록일"
              value={member.registered_at?.slice(0, 10) || '-'}
              tabular
            />
          </dl>

          {isDuplicateCandidate ? (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <p>
                중복 후보 · {detail.duplicateMatchReasonLabel ?? '유사 정보'}
                {detail.duplicateOfMemberName
                  ? ` → 기존 회원 ${detail.duplicateOfMemberName}`
                  : ''}
                <span className="block text-amber-700/80 dark:text-amber-300/70">
                  회원 상세의 중복 후보 처리에서 기존 회원과 연결(통합)하거나
                  별도 회원으로 유지할 수 있습니다.
                </span>
              </p>
            </div>
          ) : null}

          <div className="mt-3 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">메모</p>
            <p className="mt-0.5 whitespace-pre-wrap break-keep text-sm text-foreground">
              {member.memo?.trim() || '-'}
            </p>
          </div>
        </div>
      )}

      {/* 수업권 · 잔여 */}
      <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <CreditCard className="h-4 w-4 text-primary" />
            수업권 · 잔여
          </p>
          <span className="text-sm text-muted-foreground">
            잔여{' '}
            <strong className="text-base text-foreground tabular-nums">
              {remainingTotal}
            </strong>
            회
          </span>
        </div>
        {detail.packages.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            등록된 수업권이 없습니다.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {[...activePackages, ...otherPackages].slice(0, 4).map((pkg) => (
              <li
                key={pkg.id}
                className={cn(
                  'flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-lg px-2.5 py-1.5 text-xs',
                  pkg.is_active !== false && pkg.remaining_sessions > 0
                    ? 'bg-primary/10'
                    : 'bg-muted/50 text-muted-foreground',
                )}
              >
                <span className="font-medium text-foreground">
                  {pkg.total_sessions}회권 · 잔여 {pkg.remaining_sessions}회
                  {pkg.note ? (
                    <span className="ml-1 font-normal text-muted-foreground">
                      {pkg.note}
                    </span>
                  ) : null}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {[
                    pkg.price != null
                      ? `${pkg.price.toLocaleString('ko-KR')}원`
                      : null,
                    pkg.paid_at ? `결제 ${pkg.paid_at.slice(0, 10)}` : null,
                    pkg.expires_at ? `만료 ${pkg.expires_at.slice(0, 10)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '-'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 최근 수업 */}
      <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <ClipboardList className="h-4 w-4 text-primary" />
          최근 수업
        </p>
        {detail.recentLessons.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            등록된 수업이 없습니다.
          </p>
        ) : (
          <ul className="mt-2 space-y-1">
            {detail.recentLessons.map((lesson) => (
              <li
                key={lesson.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs"
              >
                <span className="text-foreground">
                  <span className="font-medium tabular-nums">
                    {formatShortDate(lesson.lesson_date)}{' '}
                    {formatTime(lesson.start_time)}
                  </span>
                  <span className="ml-1.5 text-muted-foreground">
                    {lesson.lesson_type || '수업'}
                    {lesson.instructor_name
                      ? ` · ${lesson.instructor_name}`
                      : ''}
                  </span>
                </span>
                <span className="text-muted-foreground">
                  {attendanceLabel(lesson.attendance_status)}
                  {lesson.session_deducted ? ' · 차감' : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 최근 차감 · 결제 내역 */}
      <div className="rounded-xl border border-border bg-card p-3 sm:p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <History className="h-4 w-4 text-primary" />
          최근 차감 · 결제 내역
        </p>
        {detail.recentTransactions.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            최근 차감·복구 내역이 없습니다.
          </p>
        ) : (
          <ul className="mt-2 space-y-1">
            {detail.recentTransactions.slice(0, 6).map((tx) => (
              <li
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs"
              >
                <span className="text-foreground">
                  <span className="font-medium tabular-nums">
                    {formatDateTime(tx.created_at)}
                  </span>
                  <span className="ml-1.5 text-muted-foreground">
                    {formatSessionTransactionReason(tx.reason)}
                  </span>
                </span>
                <span
                  className={cn(
                    'tabular-nums',
                    tx.delta > 0
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : 'text-foreground',
                  )}
                >
                  {tx.delta > 0 ? `+${tx.delta}` : tx.delta} → 잔여{' '}
                  {tx.balance_after}
                </span>
              </li>
            ))}
          </ul>
        )}
        {detail.accountEmail ? (
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Mail className="h-3 w-3" />
            로그인 이메일 {detail.accountEmail}
            {detail.accountEmailSource === 'invite' ? ' (초대 이메일)' : ''}
          </p>
        ) : null}
      </div>
    </div>
  )
}

function InfoItem({
  label,
  value,
  tabular = false,
}: {
  label: string
  value: string
  tabular?: boolean
}) {
  return (
    <div className="min-w-0 space-y-0.5">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'break-all text-[13px] font-medium text-foreground',
          tabular && 'tabular-nums',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

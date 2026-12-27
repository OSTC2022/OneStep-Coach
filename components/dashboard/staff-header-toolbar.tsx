'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Activity,
  BarChart3,
  BookOpenCheck,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Dices,
  Eye,
  Flag,
  Gauge,
  LayoutDashboard,
  ListChecks,
  Loader2,
  MessageCircle,
  NotebookPen,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Share2,
  ShoppingBag,
  Trophy,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { StaffToolbarErrorBoundary } from '@/components/dashboard/staff-toolbar-error-boundary'
import { getInstructorForCurrentUser, getInstructors } from '@/lib/actions/instructors'
import {
  getDefaultStaffToolbarOrder,
  getStaffToolbarCatalog,
  moveStaffToolbarItem,
  readStaffToolbarOrder,
  writeStaffToolbarOrder,
  type StaffToolbarCatalogItem,
  type StaffToolbarItemId,
} from '@/lib/staff-toolbar-order'
import type { Instructor, User } from '@/lib/types'
import { cn } from '@/lib/utils'

const TRIGGER = 'h-8 shrink-0 text-xs'

const PAGE_ICONS: Record<string, LucideIcon> = {
  '/dashboard': LayoutDashboard,
  '/dashboard/members': Users,
  '/dashboard/members/new': UserPlus,
  '/dashboard/applications': ClipboardList,
  '/dashboard/shop-admin': ShoppingBag,
  '/dashboard/sessions': CreditCard,
  '/dashboard/lessons': ClipboardList,
  '/dashboard/attendance': CalendarCheck,
  '/dashboard/speed-league': Gauge,
  '/dashboard/instructors': UserCog,
  '/dashboard/reports': BarChart3,
  '/dashboard/adaptive-coaching': Activity,
  '/dashboard/training-planner': CalendarClock,
  '/dashboard/lesson-reviews': ClipboardCheck,
  '/dashboard/my/lessons': BookOpenCheck,
  '/dashboard/settings/center-contact': MessageCircle,
  '/dashboard/running-portal': Trophy,
  '/dashboard/youth-athletics-portal': Flag,
  '/dashboard/running-portal/manage': Dices,
  '/dashboard/settings/adult-running-portal': Eye,
  '/dashboard/settings/running-schedule': CalendarDays,
  '/dashboard/settings/youth-athletics-schedule': CalendarDays,
  '/dashboard/settings/marathon-schedule': Trophy,
  '/dashboard/settings': Settings,
}

function ToolbarFallback({ label }: { label: string }) {
  return (
    <Button type="button" variant="outline" size="sm" className={TRIGGER} disabled>
      <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
      {label}
    </Button>
  )
}

const LessonStatusMemoBoard = dynamic(
  () =>
    import('@/components/lesson-status/lesson-status-memo-board').then(
      (m) => m.LessonStatusMemoBoard,
    ),
  { ssr: false, loading: () => <ToolbarFallback label="메모장" /> },
)

const BookingOfferToolbarButton = dynamic(
  () =>
    import('@/components/dashboard/booking-offer-dialog').then(
      (m) => m.BookingOfferToolbarButton,
    ),
  { ssr: false, loading: () => <ToolbarFallback label="예약 링크" /> },
)

const CoachDayShareToolbarButton = dynamic(
  () =>
    import('@/components/dashboard/coach-day-share-dialog').then(
      (m) => m.CoachDayShareToolbarButton,
    ),
  { ssr: false, loading: () => <ToolbarFallback label="오늘 수업 공유" /> },
)

const RunningScheduleToolbarButton = dynamic(
  () =>
    import('@/components/dashboard/running-schedule-toolbar-button').then(
      (m) => m.RunningScheduleToolbarButton,
    ),
  { ssr: false, loading: () => <ToolbarFallback label="러닝 스케줄" /> },
)

/** 클릭 전까지 메모장 청크를 로드하지 않음 — 초기 메뉴 이동을 막지 않음 */
function LazyMemoBoardButton({ className }: { className?: string }) {
  const [active, setActive] = useState(false)

  useEffect(() => {
    void import('@/components/lesson-status/lesson-status-memo-board')
  }, [])

  if (!active) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(TRIGGER, className)}
        onPointerEnter={() => {
          void import('@/components/lesson-status/lesson-status-memo-board')
        }}
        onClick={() => setActive(true)}
      >
        <NotebookPen className="mr-1 h-3.5 w-3.5" />
        메모장
      </Button>
    )
  }

  return (
    <StaffToolbarErrorBoundary fallbackLabel="메모장">
      <LessonStatusMemoBoard
        triggerClassName={cn(TRIGGER, className)}
        triggerLabel="메모장"
        persistOpen={false}
        defaultOpen
      />
    </StaffToolbarErrorBoundary>
  )
}

/** 첫 화면부터 아이콘 표시 · 클릭 한 번에 다이얼로그 오픈 */
function LazyCoachDayShareButton({
  className,
  currentUserName,
}: {
  className?: string
  currentUserName?: string | null
}) {
  const [active, setActive] = useState(false)
  const [instructors, setInstructors] = useState<Instructor[]>([])
  const [currentInstructorId, setCurrentInstructorId] = useState<string | null>(null)

  useEffect(() => {
    void import('@/components/dashboard/coach-day-share-dialog')
  }, [])

  useEffect(() => {
    if (!active) return
    let cancelled = false
    void Promise.all([
      getInstructors({ isActive: true, calendar: true, limit: 80 }),
      getInstructorForCurrentUser(),
    ])
      .then(([list, current]) => {
        if (cancelled) return
        setInstructors(list)
        setCurrentInstructorId(current?.id ?? null)
      })
      .catch(() => {
        if (!cancelled) {
          setInstructors([])
          setCurrentInstructorId(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [active])

  if (!active) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(TRIGGER, className)}
        onPointerEnter={() => {
          void import('@/components/dashboard/coach-day-share-dialog')
        }}
        onClick={() => setActive(true)}
      >
        <Share2 className="mr-1 h-3.5 w-3.5" />
        오늘 수업 공유
      </Button>
    )
  }

  return (
    <StaffToolbarErrorBoundary fallbackLabel="오늘 수업 공유">
      <CoachDayShareToolbarButton
        triggerClassName={cn(TRIGGER, className)}
        instructors={instructors}
        currentInstructorId={currentInstructorId}
        currentUserName={currentUserName}
        defaultOpen
      />
    </StaffToolbarErrorBoundary>
  )
}

function applyDisplayedOrder(
  full: StaffToolbarItemId[],
  displayed: StaffToolbarItemId[],
): StaffToolbarItemId[] {
  const shown = new Set(displayed)
  let index = 0
  return full.map((id) => (shown.has(id) ? displayed[index++] : id))
}

/** 관리자·강사 전역 상단 */
export function StaffHeaderToolbar({ user }: { user: User }) {
  const pathname = usePathname()
  const isAdmin = user.role === 'admin'
  const isStaff = isAdmin || user.role === 'instructor'
  const hideHeaderMemo = Boolean(pathname?.startsWith('/dashboard/lesson-status'))
  const catalog = useMemo(() => getStaffToolbarCatalog(user), [user])
  const catalogById = useMemo(
    () => new Map(catalog.map((item) => [item.id, item])),
    [catalog],
  )
  const availableIds = useMemo(() => catalog.map((item) => item.id), [catalog])
  const defaultIds = useMemo(() => getDefaultStaffToolbarOrder(user), [user])
  const [order, setOrder] = useState<StaffToolbarItemId[]>(defaultIds)
  const [editMode, setEditMode] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [dragId, setDragId] = useState<StaffToolbarItemId | null>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0 })

  useEffect(() => {
    setOrder(readStaffToolbarOrder(user.id, availableIds, defaultIds))
  }, [user.id, availableIds, defaultIds])

  useEffect(() => {
    if (!editMode) {
      setAddOpen(false)
      return
    }
    function updatePanelPosition() {
      const rect = anchorRef.current?.getBoundingClientRect()
      if (!rect) return
      const width = addOpen ? 288 : 224
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
      setPanelPos({ top: rect.bottom + 8, left })
    }
    updatePanelPosition()
    window.addEventListener('resize', updatePanelPosition)
    window.addEventListener('scroll', updatePanelPosition, true)
    return () => {
      window.removeEventListener('resize', updatePanelPosition)
      window.removeEventListener('scroll', updatePanelPosition, true)
    }
  }, [editMode, addOpen])

  if (!isStaff) return null

  function persist(next: StaffToolbarItemId[]) {
    const normalized = next.filter((id, index) => availableIds.includes(id) && next.indexOf(id) === index)
    if (normalized.length === 0) return
    setOrder(normalized)
    writeStaffToolbarOrder(user.id, normalized)
  }

  function toolbarItemLabel(id: StaffToolbarItemId) {
    return catalogById.get(id)?.label ?? id
  }

  function renderPageItem(item: StaffToolbarCatalogItem) {
    const Icon = PAGE_ICONS[item.id] ?? LayoutDashboard
    return (
      <Link href={item.href ?? item.id} prefetch={false}>
        <Button type="button" variant="outline" size="sm" className={TRIGGER}>
          <Icon className="mr-1 h-3.5 w-3.5" />
          {item.label}
        </Button>
      </Link>
    )
  }

  function renderItem(id: StaffToolbarItemId) {
    if (id === 'calendar') {
      return (
        <Link href="/dashboard/calendar" prefetch={false}>
          <Button type="button" variant="outline" size="sm" className={TRIGGER}>
            <CalendarDays className="mr-1 h-3.5 w-3.5" />
            캘린더
          </Button>
        </Link>
      )
    }
    if (id === 'lesson-status') {
      return (
        <Link href="/dashboard/lesson-status" prefetch={false}>
          <Button type="button" variant="outline" size="sm" className={TRIGGER}>
            <ListChecks className="mr-1 h-3.5 w-3.5" />
            수업현황
          </Button>
        </Link>
      )
    }
    if (id === 'running-schedule') {
      return (
        <StaffToolbarErrorBoundary fallbackLabel="러닝 스케줄">
          <RunningScheduleToolbarButton triggerClassName={TRIGGER} />
        </StaffToolbarErrorBoundary>
      )
    }
    if (id === 'booking') {
      return (
        <StaffToolbarErrorBoundary fallbackLabel="예약 링크">
          <BookingOfferToolbarButton triggerClassName={TRIGGER} />
        </StaffToolbarErrorBoundary>
      )
    }
    if (id === 'today-share') {
      return <LazyCoachDayShareButton currentUserName={user.full_name} />
    }
    if (id === 'memo') {
      return <LazyMemoBoardButton />
    }
    const page = catalogById.get(id)
    if (page?.kind === 'page') return renderPageItem(page)
    return null
  }

  const selected = new Set(order)
  const visibleOrder = order.filter((id) => {
    if (!availableIds.includes(id)) return false
    if (hideHeaderMemo && id === 'memo' && order.length > 1) return false
    return true
  })
  const canRemove = order.length > 1

  function toggleItem(id: StaffToolbarItemId, enabled: boolean) {
    if (enabled) {
      if (selected.has(id)) return
      persist([...order, id])
      return
    }
    if (!canRemove) return
    persist(order.filter((itemId) => itemId !== id))
  }

  return (
    <div ref={anchorRef} className="relative flex max-w-full shrink-0 items-center gap-1 overflow-x-auto px-0.5 pt-1.5 pb-0.5">
      {visibleOrder.map((id) => (
        <div key={id} className="relative shrink-0">
          <div className={cn(editMode && 'pointer-events-none')}>{renderItem(id)}</div>
          {editMode && canRemove ? (
            <button
              type="button"
              className="absolute -right-1 -top-1 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm hover:text-foreground"
              aria-label={`${toolbarItemLabel(id)} 상단바에서 제거`}
              onClick={() => persist(order.filter((itemId) => itemId !== id))}
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      ))}

      {editMode ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 shrink-0 px-2 text-xs"
          aria-expanded={addOpen}
          onClick={() => setAddOpen((open) => !open)}
        >
          <Plus className="mr-1 h-3.5 w-3.5" />
          추가
        </Button>
      ) : null}

      <Button
        type="button"
        variant={editMode ? 'secondary' : 'ghost'}
        size="icon"
        className="h-7 w-7"
        aria-label={editMode ? '상단바 배치 편집 닫기' : '상단바 배치 편집'}
        aria-expanded={editMode}
        onClick={() => setEditMode((open) => !open)}
      >
        {editMode ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
      </Button>

      {editMode && typeof document !== 'undefined'
        ? createPortal(
            <div
              className={cn(
                'fixed z-[80] rounded-md border border-border bg-popover p-2 text-popover-foreground shadow-md',
                addOpen ? 'w-72' : 'w-56',
              )}
              style={{ top: panelPos.top, left: panelPos.left }}
            >
              {addOpen ? (
                <>
                  <p className="px-1 pb-2 text-xs text-muted-foreground">
                    상단바에 넣을 메뉴를 켜고 끌 수 있습니다.
                  </p>
                  <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                    {catalog.map((item) => {
                      const enabled = selected.has(item.id)
                      return (
                        <label
                          key={item.id}
                          className="flex items-center gap-2 rounded-md border border-border/70 px-2 py-1.5"
                        >
                          <span className="min-w-0 flex-1 truncate text-xs">{item.label}</span>
                          {enabled ? (
                            <span className="text-[10px] text-muted-foreground">추가됨</span>
                          ) : null}
                          <Switch
                            checked={enabled}
                            disabled={enabled && !canRemove}
                            aria-label={`${item.label} 상단바 표시`}
                            onCheckedChange={(checked) => toggleItem(item.id, checked)}
                          />
                        </label>
                      )
                    })}
                  </div>
                </>
              ) : (
                <>
                  <p className="px-1 pb-2 text-xs text-muted-foreground">화살표로 상단바 순서를 바꿉니다.</p>
                  <div className="flex flex-col gap-1">
                    {visibleOrder.map((id, index) => (
                      <div
                        key={id}
                        draggable
                        onDragStart={() => setDragId(id)}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault()
                          if (!dragId || dragId === id) return
                          const from = visibleOrder.indexOf(dragId)
                          const to = visibleOrder.indexOf(id)
                          if (from < 0 || to < 0) return
                          const next = [...visibleOrder]
                          const [moved] = next.splice(from, 1)
                          next.splice(to, 0, moved)
                          persist(applyDisplayedOrder(order, next))
                          setDragId(null)
                        }}
                        onDragEnd={() => setDragId(null)}
                        className={cn(
                          'flex items-center gap-1 rounded-md border border-border/70 px-1 py-0.5',
                          dragId === id && 'opacity-60',
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate px-1 text-xs">{toolbarItemLabel(id)}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          disabled={index === 0}
                          aria-label={`${toolbarItemLabel(id)} 왼쪽으로 이동`}
                          onClick={() =>
                            persist(applyDisplayedOrder(order, moveStaffToolbarItem(visibleOrder, id, -1)))
                          }
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          disabled={index === visibleOrder.length - 1}
                          aria-label={`${toolbarItemLabel(id)} 오른쪽으로 이동`}
                          onClick={() =>
                            persist(applyDisplayedOrder(order, moveStaffToolbarItem(visibleOrder, id, 1)))
                          }
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-2 h-7 w-full text-xs"
                onClick={() => persist([...defaultIds])}
              >
                <RotateCcw className="mr-1 h-3.5 w-3.5" />
                기본값 복원
              </Button>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

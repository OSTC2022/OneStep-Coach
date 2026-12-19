import Link from 'next/link'
import { CalendarDays, ClipboardList, CreditCard, ShoppingBag } from 'lucide-react'

const CELLS = [
  {
    key: 'lessons',
    href: '/dashboard/lesson-status',
    label: '오늘 수업',
    hint: 'KST 기준',
    icon: CalendarDays,
  },
  {
    key: 'sessions',
    href: '/dashboard/sessions?filter=low',
    label: '잔여 수업권 3회 이하',
    hint: '회원 수',
    icon: CreditCard,
  },
  {
    key: 'applications',
    href: '/dashboard/applications',
    label: '미처리 신규 신청',
    hint: 'new',
    icon: ClipboardList,
  },
  {
    key: 'shop',
    href: '/dashboard/shop-admin?tab=orders',
    label: '미확인 굿즈 주문',
    hint: '입금대기',
    icon: ShoppingBag,
  },
] as const

export function DashboardControlTower({
  todayLessons,
  lowSessionMembers,
  newApplications,
  pendingShopOrders,
}: {
  todayLessons: number
  lowSessionMembers: number
  newApplications: number
  pendingShopOrders: number
}) {
  const values = {
    lessons: todayLessons,
    sessions: lowSessionMembers,
    applications: newApplications,
    shop: pendingShopOrders,
  }

  return (
    <section className="rounded-2xl border border-lime-500/25 bg-card p-3 sm:p-4">
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-lime-600 dark:text-lime-300">
            CONTROL TOWER
          </p>
          <h2 className="text-base font-bold sm:text-lg">오늘의 원스텝 컨트롤 타워</h2>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {CELLS.map((cell) => {
          const Icon = cell.icon
          const value = values[cell.key]
          return (
            <Link
              key={cell.key}
              href={cell.href}
              prefetch={false}
              className="rounded-xl border border-border bg-background px-3 py-3 no-underline transition-colors hover:border-lime-500/40 hover:bg-lime-500/5"
            >
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <Icon className="h-3.5 w-3.5" />
                <p className="text-[11px] font-medium leading-tight">{cell.label}</p>
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
              <p className="text-[11px] text-muted-foreground">{cell.hint}</p>
            </Link>
          )
        })}
      </div>
    </section>
  )
}

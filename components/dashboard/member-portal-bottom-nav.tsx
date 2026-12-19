'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  CalendarDays,
  ChartLine,
  ClipboardList,
  Home,
  Scale,
  Trophy,
  UserRound,
  Utensils,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AdultMemberProgram } from '@/lib/adult-member-programs'
import { isYouthAthleticsClassSport } from '@/lib/youth-athletics-class'

const ATHLETE_NAV_ITEMS = [
  {
    href: '/dashboard/my',
    label: '홈',
    icon: Home,
    isActive: (path: string, hash: string) => path === '/dashboard/my',
  },
  {
    href: '/dashboard/my/body#today-record',
    label: '오늘 기록',
    icon: ClipboardList,
    isActive: (path: string, hash: string) =>
      path.startsWith('/dashboard/my/body') && hash === '#today-record',
  },
  {
    href: '/dashboard/my/body#report-top',
    label: '리포트',
    icon: ChartLine,
    isActive: (path: string, hash: string) =>
      path.startsWith('/dashboard/my/body') &&
      (hash === '#report-top' || hash === ''),
  },
  {
    href: '/dashboard/my/sessions',
    label: '수업',
    icon: CalendarDays,
    isActive: (path: string, hash: string) => path.startsWith('/dashboard/my/sessions'),
  },
] as const

const ADULT_RUNNING_NAV_ITEMS = [
  {
    href: '/dashboard/my',
    label: '홈',
    icon: Home,
    isActive: (path: string, _hash: string) =>
      path === '/dashboard/my' ||
      path.startsWith('/dashboard/my/body') ||
      path.startsWith('/dashboard/my/lessons') ||
      path.startsWith('/dashboard/my/condition'),
  },
  {
    href: '/dashboard/running-portal',
    label: '러닝포털',
    icon: Trophy,
    isActive: (path: string, _hash: string) =>
      path === '/dashboard/running-portal' ||
      path.startsWith('/dashboard/my/running-league'),
  },
  {
    href: '/dashboard/my/sessions',
    label: '스케줄',
    icon: CalendarDays,
    isActive: (path: string, _hash: string) => path.startsWith('/dashboard/my/sessions'),
  },
  {
    href: '/dashboard/my/profile',
    label: '마이',
    icon: UserRound,
    isActive: (path: string, _hash: string) =>
      path.startsWith('/dashboard/my/profile') || path === '/dashboard/profile',
  },
] as const

const ADULT_GENERAL_NAV_ITEMS = [
  {
    href: '/dashboard/my',
    label: '홈',
    icon: Home,
    isActive: (path: string, _hash: string) =>
      path === '/dashboard/my' || path.startsWith('/dashboard/my/weight-portal'),
  },
  {
    href: '/dashboard/my/weight-portal#nutrition-record',
    label: '기록',
    icon: Utensils,
    isActive: (path: string, hash: string) =>
      path.startsWith('/dashboard/my/weight-portal') && hash === '#nutrition-record',
  },
  {
    href: '/dashboard/my/weight-portal#weight-chart',
    label: '그래프',
    icon: Scale,
    isActive: (path: string, hash: string) =>
      path.startsWith('/dashboard/my/weight-portal') && hash === '#weight-chart',
  },
  {
    href: '/dashboard/my/sessions',
    label: '수업',
    icon: CalendarDays,
    isActive: (path: string, _hash: string) => path.startsWith('/dashboard/my/sessions'),
  },
] as const

const YOUTH_ATHLETICS_NAV_ITEMS = [
  {
    href: '/dashboard/my',
    label: '홈',
    icon: Home,
    isActive: (path: string, _hash: string) => path === '/dashboard/my',
  },
  {
    href: '/dashboard/my/body#today-record',
    label: '컨디션',
    icon: ClipboardList,
    isActive: (path: string, hash: string) =>
      path.startsWith('/dashboard/my/body') && hash === '#today-record',
  },
  {
    href: '/dashboard/my/body#report-top',
    label: '리포트',
    icon: ChartLine,
    isActive: (path: string, hash: string) =>
      path.startsWith('/dashboard/my/body') &&
      (hash === '#report-top' || hash === ''),
  },
  {
    href: '/dashboard/my/sessions',
    label: '수업',
    icon: CalendarDays,
    isActive: (path: string, _hash: string) => path.startsWith('/dashboard/my/sessions'),
  },
] as const

interface MemberPortalBottomNavProps {
  role?: string | null
  adultProgram?: AdultMemberProgram | null
  memberSport?: string | null
}

export function MemberPortalBottomNav({
  role,
  adultProgram = null,
  memberSport = null,
}: MemberPortalBottomNavProps) {
  const pathname = usePathname()
  const [hash, setHash] = useState('')
  const isAdultMember = role === 'adult_member'
  const youthClass = isYouthAthleticsClassSport(memberSport)

  const navItems = useMemo(() => {
    if (youthClass) return YOUTH_ATHLETICS_NAV_ITEMS
    if (!isAdultMember) return ATHLETE_NAV_ITEMS
    if (adultProgram === 'general') return ADULT_GENERAL_NAV_ITEMS
    return ADULT_RUNNING_NAV_ITEMS
  }, [adultProgram, isAdultMember, youthClass])

  useEffect(() => {
    function syncHash() {
      setHash(window.location.hash)
    }
    syncHash()
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [pathname])

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-safe backdrop-blur md:hidden">
      <div className="mx-auto grid max-w-[1120px] grid-cols-4 px-2">
        {navItems.map((item) => {
          const active = item.isActive(pathname, hash)
          const Icon = item.icon
          return (
            <Link
              key={item.label}
              href={item.href}
              prefetch={false}
              scroll={false}
              className={cn(
                'flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium transition-colors',
                active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className={cn('h-5 w-5', active && 'text-primary')} />
              <span>{item.label}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

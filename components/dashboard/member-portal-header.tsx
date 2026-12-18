'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LogOut, User as UserIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { NotificationBell } from '@/components/dashboard/notification-bell'
import { MemberCenterContactHeaderButton } from '@/components/dashboard/member-center-contact-header-button'
import { UserAvatar } from '@/components/dashboard/user-avatar'
import { InstallAppButton } from '@/components/pwa/install-app-button'
import { ShareWebsiteButton } from '@/components/pwa/share-website-button'
import { ExportWebsiteButton } from '@/components/pwa/export-website-button'
import {
  DEFAULT_ADULT_RUNNING_PORTAL_LEAGUE_LABEL,
  DEFAULT_ADULT_RUNNING_PORTAL_TITLE,
} from '@/lib/running-league/adult-running-portal-defaults'
import {
  YOUTH_ATHLETICS_PORTAL_LEAGUE_LABEL,
  YOUTH_ATHLETICS_PORTAL_TITLE,
  isYouthAthleticsClassSport,
} from '@/lib/youth-athletics-class'
import type { User } from '@/lib/types'
import type { AdultMemberProgram } from '@/lib/adult-member-programs'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

function portalTitle(
  pathname: string,
  hash: string,
  role?: string | null,
  sport?: string | null,
): string {
  const youthClass = isYouthAthleticsClassSport(sport)
  const isAdult = role === 'adult_member'
  if (pathname.startsWith('/dashboard/my/running-league')) return '러닝 챌린지'
  if (pathname === '/dashboard/running-portal') return '러닝포털'
  if (pathname.startsWith('/dashboard/my/profile') || pathname === '/dashboard/profile') {
    return '마이'
  }
  if (pathname.startsWith('/dashboard/my/body')) {
    if (youthClass) return hash === '#today-record' ? '컨디션' : '리포트'
    return hash === '#today-record' ? (isAdult ? '컨디션' : '오늘 기록') : isAdult ? '컨디션' : '리포트'
  }
  if (pathname.startsWith('/dashboard/my/sessions')) return '스케줄'
  if (youthClass) return YOUTH_ATHLETICS_PORTAL_TITLE
  return isAdult ? DEFAULT_ADULT_RUNNING_PORTAL_TITLE : '내 선수 리포트'
}

function portalBrandLabel(role?: string | null, sport?: string | null): string {
  if (isYouthAthleticsClassSport(sport)) return YOUTH_ATHLETICS_PORTAL_LEAGUE_LABEL
  return role === 'adult_member' ? DEFAULT_ADULT_RUNNING_PORTAL_LEAGUE_LABEL : 'OneStep Athlete'
}

interface MemberPortalHeaderProps {
  user: User
  memberSport?: string | null
  adultProgram?: AdultMemberProgram | null
}

const ADULT_RUNNING_DESKTOP_LINKS = [
  { href: '/dashboard/my', label: '홈' },
  { href: '/dashboard/running-portal', label: '러닝포털' },
  { href: '/dashboard/my/sessions', label: '스케줄' },
  { href: '/dashboard/my/profile', label: '마이' },
] as const

export function MemberPortalHeader({
  user,
  memberSport = null,
  adultProgram = null,
}: MemberPortalHeaderProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [hash, setHash] = useState('')

  useEffect(() => {
    function syncHash() {
      setHash(window.location.hash)
    }
    syncHash()
    window.addEventListener('hashchange', syncHash)
    return () => window.removeEventListener('hashchange', syncHash)
  }, [pathname])

  const title = portalTitle(pathname, hash, user.role, memberSport)
  const brandLabel = portalBrandLabel(user.role, memberSport)
  const showAdultRunningDesktopNav =
    user.role === 'adult_member' &&
    adultProgram !== 'general' &&
    !isYouthAthleticsClassSport(memberSport)

  async function handleSignOut() {
    const supabase = createClient()
    await supabase.auth.signOut({ scope: 'local' })
    toast.success('로그아웃 되었습니다.')
    router.push('/auth/login')
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 pt-safe backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-14 max-w-[1120px] items-center gap-1.5 px-3 sm:gap-2 sm:px-6 lg:px-8">
        <Link href="/dashboard/my" className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-bold text-foreground">{brandLabel}</p>
            <p className="truncate text-[11px] text-muted-foreground">{title}</p>
          </div>
        </Link>

        {showAdultRunningDesktopNav ? (
          <nav className="ml-3 hidden items-center gap-1 md:flex" aria-label="회원 메뉴">
            {ADULT_RUNNING_DESKTOP_LINKS.map((item) => {
              const active =
                item.href === '/dashboard/my'
                  ? pathname === '/dashboard/my'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'rounded-md px-2.5 py-1.5 text-xs font-medium',
                    active
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
        ) : null}

        <div className="flex-1" />

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <NotificationBell userId={user.id} />
          <ShareWebsiteButton />
          <ExportWebsiteButton />
          <InstallAppButton showLabel className="shrink-0 h-8 px-2.5 text-xs sm:text-sm" />
          <MemberCenterContactHeaderButton />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="relative h-9 w-9 rounded-full p-0"
                aria-label="프로필 메뉴"
              >
                <UserAvatar user={user} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56" align="end">
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">
                    {user.full_name || '사용자'}
                  </p>
                  <p className="text-xs leading-none text-muted-foreground">
                    {user.email}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/my/profile">
                  <UserIcon className="mr-2 h-4 w-4" />
                  <span>프로필 수정</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => void handleSignOut()}
                className="text-destructive focus:text-destructive"
              >
                <LogOut className="mr-2 h-4 w-4" />
                <span>로그아웃</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}

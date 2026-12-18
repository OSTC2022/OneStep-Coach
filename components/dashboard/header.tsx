'use client'

import { Suspense } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LogOut, User as UserIcon } from 'lucide-react'
import { toast } from 'sonner'
import type { User } from '@/lib/types'
import { StaffHeaderToolbar } from '@/components/dashboard/staff-header-toolbar'
import { StaffToolbarErrorBoundary } from '@/components/dashboard/staff-toolbar-error-boundary'
import { NotificationBell } from '@/components/dashboard/notification-bell'
import { MemberBackupHeaderMenu } from '@/components/dashboard/member-backup-header-menu'
import { GarminHeaderButton } from '@/components/dashboard/garmin-connect-button'
import { UserAvatar } from '@/components/dashboard/user-avatar'
import { InstallAppButton } from '@/components/pwa/install-app-button'
import { ShareWebsiteButton } from '@/components/pwa/share-website-button'
import { MemberCenterContactHeaderButton } from '@/components/dashboard/member-center-contact-header-button'

interface DashboardHeaderProps {
  user: User | null
}

export function DashboardHeader({ user }: DashboardHeaderProps) {
  const router = useRouter()

  async function handleSignOut() {
    const supabase = createClient()
    await supabase.auth.signOut({ scope: 'local' })
    toast.success('로그아웃 되었습니다.')
    router.push('/auth/login')
    router.refresh()
  }

  return (
    <>
      <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-background px-4 sm:gap-3 md:bg-background/95 md:backdrop-blur md:supports-[backdrop-filter]:bg-background/60 md:gap-4">
        <SidebarTrigger className="-ml-1 shrink-0" />

        {/* 메뉴 도구 + 알림·공유·엑셀 보내기·설치·문의를 한 줄로 묶어 모바일에서 함께 좌우 스크롤 */}
        <div className="flex min-w-0 flex-1 touch-pan-x items-center gap-2 overflow-x-auto overscroll-x-contain py-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {user ? (
            <StaffToolbarErrorBoundary fallbackLabel="메뉴 도구">
              <StaffHeaderToolbar user={user} />
            </StaffToolbarErrorBoundary>
          ) : null}

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {user ? <NotificationBell userId={user.id} /> : null}

            <ShareWebsiteButton />

            {user?.role === 'admin' ? <MemberBackupHeaderMenu /> : null}
            <InstallAppButton showLabel className="shrink-0" />
            {user ? (
              <Suspense fallback={null}>
                <GarminHeaderButton />
              </Suspense>
            ) : null}
            <MemberCenterContactHeaderButton />
          </div>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="relative h-9 w-9 rounded-full p-0">
              <UserAvatar user={user ?? {}} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56" align="end" forceMount>
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium leading-none">
                  {user?.full_name || '사용자'}
                </p>
                <p className="text-xs leading-none text-muted-foreground">
                  {user?.email}
                </p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard/profile">
                <UserIcon className="mr-2 h-4 w-4" />
                <span>프로필 수정</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleSignOut}
              className="text-destructive focus:text-destructive"
            >
              <LogOut className="mr-2 h-4 w-4" />
              <span>로그아웃</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
    </>
  )
}

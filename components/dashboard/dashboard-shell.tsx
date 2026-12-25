'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { DashboardSidebar } from '@/components/dashboard/sidebar'
import { AdminQuickAccessProvider } from '@/components/dashboard/admin-quick-access'
import { DashboardHeader } from '@/components/dashboard/header'
import { MemberPortalHeader } from '@/components/dashboard/member-portal-header'
import { MemberPortalBottomNav } from '@/components/dashboard/member-portal-bottom-nav'
import { MemberPortalScrollHandler } from '@/components/dashboard/member-portal-scroll-handler'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import {
  isMemberPortalPath,
  isMemberPortalRole,
} from '@/lib/member-portal-routes'
import type { User } from '@/lib/types'
import { VisualViewportOffsetHandler } from '@/components/visual-viewport-offset-handler'
import type { AdultMemberProgram } from '@/lib/adult-member-programs'

interface DashboardShellProps {
  user: User
  children: ReactNode
  adultProgram?: AdultMemberProgram | null
  memberSport?: string | null
}

export function DashboardShell({
  user,
  children,
  adultProgram = null,
  memberSport = null,
}: DashboardShellProps) {
  const pathname = usePathname()
  const memberPortal =
    isMemberPortalRole(user.role) && isMemberPortalPath(pathname)

  if (memberPortal) {
    return (
      <div className="flex min-h-svh flex-col bg-background">
        <VisualViewportOffsetHandler />
        <MemberPortalScrollHandler />
        <MemberPortalHeader
          user={user}
          memberSport={memberSport}
          adultProgram={adultProgram}
        />
        <main
          id="member-portal-main"
          className="flex-1 overflow-auto pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-6"
        >
          {children}
        </main>
        <MemberPortalBottomNav
          role={user.role}
          adultProgram={adultProgram}
          memberSport={memberSport}
        />
      </div>
    )
  }

  return (
    <SidebarProvider className="flex min-h-svh w-full min-w-0 overflow-x-clip">
      <VisualViewportOffsetHandler />
      <AdminQuickAccessProvider enabled={user.role === 'admin'}>
        <DashboardSidebar user={user} />
        <SidebarInset className="flex h-svh max-h-svh min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
          <DashboardHeader user={user} />
          <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-x-clip overflow-y-auto overscroll-y-auto bg-background p-4 [-webkit-overflow-scrolling:touch] md:p-6">
            {children}
          </div>
        </SidebarInset>
      </AdminQuickAccessProvider>
    </SidebarProvider>
  )
}

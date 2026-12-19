import { redirect } from 'next/navigation'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import {
  getAdminControlTowerCounts,
  getDashboardStats,
  getInstructorDashboardStats,
  getRecentActivity,
} from '@/lib/actions/dashboard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Users, AlertTriangle } from 'lucide-react'
import { profileRoleToAppRole } from '@/lib/roles'
import { getCenterSettings } from '@/lib/actions/center-settings'
import { getInstructorForCurrentUser } from '@/lib/actions/instructors'
import { StaffSnsCard } from '@/components/instructors/staff-sns-card'
import { DashboardQuickLinks } from '@/components/dashboard/dashboard-quick-links'
import { DashboardRecentPayments } from './dashboard-recent-payments'
import { countNewPublicApplications } from '@/lib/actions/public-applications'
import { countPendingShopOrders } from '@/lib/actions/shop-admin'
import { DashboardControlTower } from '@/components/dashboard/dashboard-control-tower'
import Link from 'next/link'

export default async function DashboardPage() {
  const profile = await getDashboardProfile()
  if (!profile) redirect('/auth/login')

  if (profile.role === 'member' || profile.role === 'guardian' || profile.role === 'adult_member') {
    redirect('/dashboard/my')
  }

  const appRole = profileRoleToAppRole(profile.role)
  const isAdmin = appRole === 'admin'

  const [stats, recentActivity, centerSettings, linkedInstructor, newApplicationCount, controlTower, pendingShopOrders] =
    await Promise.all([
      isAdmin ? getDashboardStats() : getInstructorDashboardStats(),
      isAdmin ? getRecentActivity(6) : Promise.resolve([]),
      getCenterSettings(),
      isAdmin ? Promise.resolve(null) : getInstructorForCurrentUser(),
      isAdmin ? countNewPublicApplications() : Promise.resolve(0),
      isAdmin
        ? getAdminControlTowerCounts()
        : Promise.resolve({ todayLessons: 0, lowSessionMembers: 0 }),
      isAdmin ? countPendingShopOrders() : Promise.resolve(0),
    ])

  const quickLinkRole = isAdmin ? 'admin' : 'instructor'

  return (
    <div className="space-y-6">
      {isAdmin ? (
        <DashboardControlTower
          todayLessons={controlTower.todayLessons}
          lowSessionMembers={controlTower.lowSessionMembers}
          newApplications={newApplicationCount}
          pendingShopOrders={pendingShopOrders}
        />
      ) : null}

      <div>
        <h1 className="text-2xl font-bold">대시보드</h1>
        <p className="text-muted-foreground">OneStep Coach 센터 관리</p>
      </div>

      {isAdmin ? (
        <Link
          href="/dashboard/applications"
          prefetch={false}
          className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3"
        >
          <div>
            <p className="text-sm font-semibold">신청/상담 관리</p>
            <p className="text-xs text-muted-foreground">공개 신청 페이지로 들어온 요청을 확인합니다.</p>
          </div>
          {newApplicationCount > 0 ? (
            <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
              신규 {newApplicationCount}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">바로가기</span>
          )}
        </Link>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              오늘 수업
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{isAdmin ? controlTower.todayLessons : stats.todayLessons}</p>
          </CardContent>
        </Card>

        {isAdmin && 'totalMembers' in stats ? (
          <>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <Users className="h-4 w-4" />
                  활성 회원
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{stats.activeMembers}</p>
                <p className="text-xs text-muted-foreground">
                  전체 {stats.totalMembers}명
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                  <AlertTriangle className="h-4 w-4" />
                  주의
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm">
                  만료 임박 <strong>{stats.expiringPackages}</strong>건
                </p>
                <Link href="/dashboard/sessions?filter=low" prefetch={false} className="text-sm text-muted-foreground hover:text-foreground">
                  잔여 3회 이하 <strong>{stats.lowSessionMembers}</strong>건
                </Link>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>

      <DashboardQuickLinks
        role={quickLinkRole}
        trailing={
          isAdmin ? <DashboardRecentPayments payments={recentActivity} /> : null
        }
      />

      {!isAdmin ? (
        <StaffSnsCard
          role="instructor"
          instructor={linkedInstructor}
          centerSettings={centerSettings}
        />
      ) : null}
    </div>
  )
}

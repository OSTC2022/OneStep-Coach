import { Suspense } from 'react'
import { getMyGarminConnectionStatus } from '@/lib/actions/garmin'
import { getMyStravaConnectionStatus } from '@/lib/actions/strava'
import { GarminConnectCard } from '@/components/dashboard/garmin-connect-button'
import { StravaConnectCard } from '@/components/dashboard/strava-connect-button'

/** 러닝 포털·프로필: 가민과 Strava 연동을 나란히 둡니다. */
export async function WatchConnectSection({ className }: { className?: string }) {
  const [garmin, strava] = await Promise.all([
    getMyGarminConnectionStatus(),
    getMyStravaConnectionStatus(),
  ])

  return (
    <div className={className ?? 'grid gap-2 lg:grid-cols-2'}>
      <Suspense fallback={null}>
        <GarminConnectCard initial={garmin} />
      </Suspense>
      <Suspense fallback={null}>
        <StravaConnectCard initial={strava} />
      </Suspense>
    </div>
  )
}

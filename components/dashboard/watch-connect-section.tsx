import { Suspense } from 'react'
import { getMyGarminConnectionStatus } from '@/lib/actions/garmin'
import { GarminConnectCard } from '@/components/dashboard/garmin-connect-button'

/** 러닝 포털·프로필: 가민 연동 카드 */
export async function WatchConnectSection({ className }: { className?: string }) {
  const garmin = await getMyGarminConnectionStatus()

  return (
    <div className={className}>
      <Suspense fallback={null}>
        <GarminConnectCard initial={garmin} />
      </Suspense>
    </div>
  )
}

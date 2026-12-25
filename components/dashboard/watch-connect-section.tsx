import { Suspense } from 'react'
import { getMyGarminConnectionStatus } from '@/lib/actions/garmin'
import { GarminConnectCard } from '@/components/dashboard/garmin-connect-button'
import { WatchPartnerCards } from '@/components/dashboard/watch-partner-cards'
import { getWatchPartnerAvailability } from '@/lib/watch-partners'
import { cn } from '@/lib/utils'

/** 러닝 포털·프로필: 가민 연동 카드 + 코로스·순토(파트너 승인 대기) 안내 카드 */
export async function WatchConnectSection({ className }: { className?: string }) {
  const garmin = await getMyGarminConnectionStatus()
  const partners = getWatchPartnerAvailability()

  return (
    <div className={cn('space-y-2', className)}>
      <Suspense fallback={null}>
        <GarminConnectCard initial={garmin} />
      </Suspense>
      <WatchPartnerCards initial={partners} />
    </div>
  )
}

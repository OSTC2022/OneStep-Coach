import { Suspense } from 'react'
import { getMyGarminConnectionStatus } from '@/lib/actions/garmin'
import { GarminConnectCard } from '@/components/dashboard/garmin-connect-button'

/** 서버에서 연동 상태를 읽고 클라이언트 카드로 전달 */
export async function GarminConnectSection({ className }: { className?: string }) {
  const status = await getMyGarminConnectionStatus()
  return (
    <Suspense fallback={null}>
      <GarminConnectCard initial={status} className={className} />
    </Suspense>
  )
}

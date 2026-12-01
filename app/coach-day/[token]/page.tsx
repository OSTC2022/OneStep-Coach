import { PublicCoachDayView } from '@/components/coach-day/public-coach-day-view'
import { getPublicCoachDayShare } from '@/lib/actions/coach-day-shares'

export const metadata = {
  title: '강사 수업 | ONE STEP',
  robots: { index: false, follow: false },
}

export default async function PublicCoachDayPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const share = await getPublicCoachDayShare(token)

  if (!share) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">링크를 찾을 수 없습니다</h1>
        <p className="mt-2 text-sm text-zinc-600">
          주소가 잘못되었거나 삭제된 공유 링크입니다. 센터에 문의해 주세요.
        </p>
      </div>
    )
  }

  return <PublicCoachDayView share={share} />
}

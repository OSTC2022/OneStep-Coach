import { PublicBookingForm } from '@/components/booking/public-booking-form'
import { getPublicBookingOffer } from '@/lib/actions/booking-offers'

export const metadata = {
  title: '수업 예약 | ONE STEP',
  robots: { index: false, follow: false },
}

export default async function PublicBookingPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const offer = await getPublicBookingOffer(token)

  if (!offer) {
    return (
      <div className="rounded-xl border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">링크를 찾을 수 없습니다</h1>
        <p className="mt-2 text-sm text-zinc-600">
          주소가 잘못되었거나 삭제된 예약 링크입니다. 센터에 문의해 주세요.
        </p>
      </div>
    )
  }

  return <PublicBookingForm offer={offer} />
}

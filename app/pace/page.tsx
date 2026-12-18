import type { Metadata } from 'next'
import { PaceCalculator } from '@/components/pace/pace-calculator'
import { CENTER_INFO } from '@/lib/brand-site/content'
import { getBrandKakaoChannelHomeUrl } from '@/lib/brand-site/kakao-inquiry'

const TITLE = '원스텝 러닝 페이스 계산기 | 전 국가대표 이교직 코치'
const DESCRIPTION =
  'Jack Daniels VDOT 공식으로 5K·10K·하프·풀코스 예상 기록과 Easy·Marathon·Threshold·Interval·Repetition 훈련 페이스를 계산합니다.'

export const metadata: Metadata = {
  title: {
    absolute: TITLE,
  },
  description: DESCRIPTION,
  alternates: {
    canonical: '/pace',
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/pace',
    type: 'website',
    locale: 'ko_KR',
    siteName: '원스텝',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
}

export default async function PacePage({
  searchParams,
}: {
  searchParams: Promise<{ dist?: string; sec?: string }>
}) {
  const params = await searchParams
  const consultHref =
    getBrandKakaoChannelHomeUrl() ||
    (CENTER_INFO.kakao ? `https://pf.kakao.com/${CENTER_INFO.kakao}` : '/#contact')

  return (
    <PaceCalculator
      initialDist={params.dist}
      initialSec={params.sec}
      consultHref={consultHref}
      phone={CENTER_INFO.phone}
    />
  )
}

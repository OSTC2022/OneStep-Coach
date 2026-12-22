import type { Metadata } from 'next'
import { BrandHomePage } from '@/components/brand-site/brand-home-page'
import { resolveHomeDestination } from '@/lib/home-destination'

export const metadata: Metadata = {
  title: {
    absolute: 'ONE STEP TRAINING CENTER | 오산 육상·러닝 전문 트레이닝',
  },
  description:
    '잘 뛰기 위해, 오늘도 한 걸음씩. 국가대표 출신 코칭과 체계적인 육상·러닝 트레이닝, ONE STEP COACH 디지털 기록 시스템.',
  keywords: [
    '원스텝 트레이닝 센터',
    '오산 육상',
    '오산 러닝',
    '마라톤 코칭',
    'OneStep',
    '오산 육상 센터',
    '오산 러닝 클래스',
    '오산 유소년 육상',
    '오산 체력 트레이닝',
    '오산 여성 운동',
    '동탄 러닝 클래스',
    '마라톤 전문 트레이닝',
    'ONE STEP',
    '원스텝',
  ],
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'ONE STEP TRAINING CENTER',
    description: 'BUILT TO RUN. TRAINED TO GROW. 오산 육상·러닝 전문 트레이닝 센터',
    url: '/',
    siteName: '원스텝 트레이닝 센터',
    locale: 'ko_KR',
    type: 'website',
    images: [
      {
        url: '/og/onestep-share.jpg?v=3',
        width: 1200,
        height: 630,
        alt: 'ONE STEP TRAINING CENTER',
      },
    ],
  },
}

export default async function Home() {
  const dashboardHref = await resolveHomeDestination()
  return <BrandHomePage signedIn={Boolean(dashboardHref)} />
}

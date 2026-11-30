import type { Metadata } from 'next'
import { BrandHomePage } from '@/components/brand-site/brand-home-page'
import { HomeLauncher } from '@/components/brand/home-launcher'
import { resolveHomeDestination } from '@/lib/home-destination'

export const metadata: Metadata = {
  title: {
    absolute: 'ONE STEP TRAINING CENTER | 오산 육상·러닝 전문 트레이닝',
  },
  description:
    '잘 뛰기 위해, 오늘도 한 걸음씩. 국가대표 출신 코칭과 체계적인 육상·러닝 트레이닝, ONE STEP COACH 디지털 기록 시스템.',
  keywords: [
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
    type: 'website',
  },
}

export default async function Home() {
  const redirectTo = await resolveHomeDestination()

  // 로그인 회원·PWA: 기존처럼 스플래시 후 대시보드
  if (redirectTo) {
    return <HomeLauncher redirectTo={redirectTo} />
  }

  // 비로그인: 공식 브랜드 홈
  return <BrandHomePage />
}

import type { Metadata } from 'next'
import { BrandHomePage } from '@/components/brand-site/brand-home-page'

export const metadata: Metadata = {
  title: {
    absolute: 'ONE STEP TRAINING CENTER | 공식 홈페이지',
  },
  description:
    '잘 뛰기 위해, 오늘도 한 걸음씩. ONE STEP 공식 브랜드 홈페이지 — 프로그램, 시설, 체험 수업 안내.',
  alternates: {
    canonical: '/home',
  },
  openGraph: {
    title: 'ONE STEP TRAINING CENTER',
    description: 'BUILT TO RUN. TRAINED TO GROW.',
    url: '/home',
    type: 'website',
  },
}

/** 로그인 회원도 공식 홈을 볼 수 있는 전용 경로 */
export default function BrandHomeRoute() {
  return <BrandHomePage />
}

import type { Metadata } from 'next'
import { ApplyPageClient } from '@/components/apply/apply-page-client'
import { parseApplicationProgram } from '@/lib/public-applications'

const TITLE = '수강 및 체험 신청 | 원스텝 트레이닝 센터'
const DESCRIPTION =
  '전 국가대표 이교직 코치의 마라톤 대비반, 1:1 체험 레슨, 성인 러닝·유소년 상담을 신청합니다.'

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/apply' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/apply',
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

export default async function ApplyPage({
  searchParams,
}: {
  searchParams: Promise<{ program?: string; record?: string }>
}) {
  const params = await searchParams
  return (
    <ApplyPageClient
      initialProgram={parseApplicationProgram(params.program)}
      initialRecord={params.record?.trim() ?? ''}
    />
  )
}

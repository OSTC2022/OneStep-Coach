import type { Metadata } from 'next'
import { GuidesHub } from '@/components/guides/guides-hub'
import { GUIDES, GUIDE_CATEGORIES, toGuideCardData } from '@/lib/guides'

const SITE_URL = 'https://onesteptc.com'
const SITE_NAME = '원스텝 트레이닝 센터'
const OG_IMAGE = '/og/onestep-share.jpg?v=3'

const TITLE = '트레이닝 가이드·칼럼 | 원스텝 트레이닝 센터'
const DESCRIPTION =
  '오산 원스텝 트레이닝 센터 코치진이 정리한 트레이닝 가이드. 유소년 축구·야구·육상 피지컬, 러너 보강운동, 하프·풀코스 VDOT 페이스와 주간 훈련, 센터 수업·상담 안내를 무료로 읽어 보세요.'

export const metadata: Metadata = {
  title: {
    absolute: TITLE,
  },
  description: DESCRIPTION,
  keywords: [
    '원스텝 트레이닝 가이드',
    '오산 유소년 피지컬',
    '오산 육상',
    '러닝 보강운동',
    '하프 마라톤 훈련',
    'VDOT 페이스',
    '원스텝 트레이닝 센터',
  ],
  alternates: {
    canonical: '/guides',
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/guides',
    siteName: SITE_NAME,
    locale: 'ko_KR',
    type: 'website',
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'ONE STEP TRAINING CENTER',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: [OG_IMAGE],
  },
}

export default function GuidesPage() {
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${SITE_URL}/guides#collection`,
        name: TITLE,
        description: DESCRIPTION,
        url: `${SITE_URL}/guides`,
        inLanguage: 'ko-KR',
        isPartOf: { '@id': `${SITE_URL}/#website` },
        publisher: { '@id': `${SITE_URL}/#organization` },
      },
      {
        '@type': 'ItemList',
        '@id': `${SITE_URL}/guides#list`,
        name: '원스텝 트레이닝 가이드 목록',
        numberOfItems: GUIDES.length,
        itemListElement: GUIDES.map((guide, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: `${SITE_URL}/guides/${guide.slug}`,
          name: guide.title,
        })),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${SITE_URL}/guides#breadcrumb`,
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: SITE_NAME,
            item: `${SITE_URL}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: '트레이닝 가이드',
            item: `${SITE_URL}/guides`,
          },
        ],
      },
    ],
  }

  return (
    <>
      <GuidesHub
        guides={GUIDES.map(toGuideCardData)}
        categories={GUIDE_CATEGORIES}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(collectionJsonLd).replace(/</g, '\\u003c'),
        }}
      />
    </>
  )
}

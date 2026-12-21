import type { Metadata } from 'next'
import { GearPageView } from '@/components/gear/gear-page'
import { GEAR_ITEMS } from '@/lib/gear-items'

const TITLE = '코치 추천 러닝 필수템 | 원스텝 트레이닝 센터'
const DESCRIPTION =
  '원스텝 트레이닝 센터 이교직 코치가 현장에서 직접 쓰고 권하는 러닝 장비. 러닝 전용 양말, 에너지젤, 민자형 EVA 폼롤러, 러닝 벨트·암밴드, 입문~데일리 러닝화, 겨울 러닝 장갑·귀도리.'

export const metadata: Metadata = {
  title: {
    absolute: TITLE,
  },
  description: DESCRIPTION,
  keywords: [
    '러닝 장비 추천',
    '러닝 양말',
    '러닝 에너지젤',
    'EVA 폼롤러',
    '러닝 벨트',
    '데일리 러닝화',
    '원스텝 트레이닝 센터',
    '이교직 코치',
  ],
  alternates: {
    canonical: '/gear',
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/gear',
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

export default function GearRoute() {
  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: TITLE,
    description: DESCRIPTION,
    url: 'https://onesteptc.com/gear',
    numberOfItems: GEAR_ITEMS.length,
    itemListElement: GEAR_ITEMS.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.categoryKo,
      description: item.headline,
    })),
  }

  return (
    <>
      <GearPageView />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }}
      />
    </>
  )
}
